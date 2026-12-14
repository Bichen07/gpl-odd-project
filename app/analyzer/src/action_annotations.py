"""Create deterministic Replayer annotations from the structured action artifact."""
from __future__ import annotations

from hashlib import sha256
from pathlib import Path
from typing import Any, Dict, List

import yaml

from action_annotation_schema import SCHEMA_VERSION, validate_action_annotations
from cluster_paths import atomic_text_output, resolve_path, trial_pack_dir


def index_run_annotations(run_dir: Path, manifest: Dict[str, Any]) -> None:
    """Index the generated medoid artifact with its run-relative path and hash."""
    for cluster in manifest.get("clusters", []):
        cluster.pop("action_annotations", None)
        label = str(cluster.get("label"))
        if not label.isascii() or not label.isdecimal():
            continue
        try:
            cluster_root = run_dir / f"cluster{label}"
            canonical = trial_pack_dir(cluster_root, cluster.get("trial_id"), medoid=True)
            artifact = resolve_path(canonical if canonical.is_dir() else cluster_root, "action_annotations.yaml", must_exist=True)
            if artifact is None:
                continue
            relative = artifact.relative_to(run_dir)
            if artifact.resolve() != run_dir.resolve() / relative:
                continue
            data = artifact.read_bytes()
            document = yaml.safe_load(data)
            if not isinstance(document, dict):
                continue
            validate_action_annotations(document)
            if str(document["trial_id"]) != str(cluster.get("trial_id")):
                continue
        except (OSError, TypeError, ValueError, yaml.YAMLError):
            continue
        cluster["action_annotations"] = {
            "path": relative.as_posix(),
            "sha256": sha256(data).hexdigest(),
        }


_ACTION_MAP = {
    "ACCELERATE": ("accelerating", "Accelerating"),
    "DECELERATE": ("decelerating", "Decelerating"),
    "LANE_CHANGE_LEFT": ("changing_lane_left", "Changing lane left"),
    "LANE_CHANGE_RIGHT": ("changing_lane_right", "Changing lane right"),
    "TURN_LEFT": ("turning_left", "Turning left"),
    "TURN_RIGHT": ("turning_right", "Turning right"),
    "STOPPED": ("stopped", "Stopped"),
    "COLLISION": ("collision", "Collision"),
}


def _measurement(key: str, value: Any, unit: str) -> Dict[str, Any] | None:
    if not isinstance(value, (int, float)):
        return None
    return {"key": key, "value": round(float(value), 4), "unit": unit, "status": "derived"}


def build_action_annotations(action_data: Dict[str, Any], *, trial_id: str) -> Dict[str, Any]:
    """Convert labelled events to actor/time-bound, evidence-linked annotations."""
    annotations: List[Dict[str, Any]] = []
    for agent in action_data.get("agents") or []:
        actor = {
            "track_id": agent.get("track_id"),
            "name": str(agent.get("name") or "unknown"),
            "role": str(agent.get("role") or "unknown"),
        }
        for index, action in enumerate(agent.get("actions") or []):
            action_name = str(action.get("action") or "")
            mapped = _ACTION_MAP.get(action_name)
            if mapped is None:
                continue
            verb, label = mapped
            attributes = action.get("attributes") or {}
            measurements: List[Dict[str, Any]] = []
            if verb in {"accelerating", "decelerating"}:
                for key, unit in (("start_speed", "m/s"), ("target_speed", "m/s"), ("acceleration", "m/s²")):
                    value = _measurement(key, attributes.get(key), unit)
                    if value:
                        measurements.append(value)
            elif verb == "collision":
                other = attributes.get("with_name")
                if other:
                    label = "Collision with {}".format(other)
                for key, unit in (("ego_speed_mps", "m/s"), ("vehicle_speed_mps", "m/s"), ("min_clearance_m", "m")):
                    value = _measurement(key, attributes.get(key), unit)
                    if value:
                        measurements.append(value)
            elif verb.startswith("turning"):
                value = _measurement("heading_change_deg", attributes.get("heading_change_deg"), "deg")
                if value:
                    measurements.append(value)
            annotations.append({
                "id": "{}:{}:{}".format(actor["track_id"], action_name.lower(), index),
                "actor": actor,
                "verb": verb,
                "short_label": label,
                "start_time": round(float(action.get("start_time", 0.0)), 3),
                "end_time": round(float(action.get("end_time", action.get("start_time", 0.0))), 3),
                "evidence": {
                    "status": "derived",
                    "source": "processed/action.yaml",
                    "method": "rule_based_action_labeller",
                    "action": action_name,
                },
                "measurements": measurements,
            })
    actors = {agent.get("track_id"): agent for agent in action_data.get("agents") or []}
    for index, event in enumerate(action_data.get("interactions") or []):
        verb = {"NEAR_MISS": "Near miss", "DANGEROUS_CUT_IN": "Cut-in conflict"}.get(event.get("type"))
        actor = actors.get(event.get("with_track_id"))
        if not verb or not actor or not isinstance(event.get("key_time"), (int, float)):
            continue
        time = event["key_time"]
        annotations.append({
            "id": f"interaction:{index}",
            "actor": {"track_id": actor["track_id"], "name": actor["name"], "role": actor.get("role", "unknown")},
            "verb": "conflict", "short_label": verb,
            "start_time": time, "end_time": time,
            "evidence": {"status": "derived", "source": "processed/action.yaml",
                         "method": "rule_based_interaction_labeller", "action": event["type"]},
            "measurements": [item for key, unit in (("min_distance_m", "m"), ("min_ttc_s", "s"))
                             if (item := _measurement(key, event.get(key), unit)) is not None],
        })
    document = {"schema_version": SCHEMA_VERSION, "trial_id": str(trial_id), "annotations": annotations}
    return validate_action_annotations(document)


def save_action_annotations(document: Dict[str, Any], path: Any) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    with atomic_text_output(target) as output:
        yaml.safe_dump(validate_action_annotations(document), output, sort_keys=False)


if __name__ == "__main__":
    import json
    import sys

    request = json.load(sys.stdin)
    print(json.dumps(build_action_annotations(request["action"], trial_id=request["trial"])))
