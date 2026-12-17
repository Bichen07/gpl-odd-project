"""Run the shared medoid interpretation for one verified trial pack."""
import contextlib
import hashlib
import json
import re
import shutil
import subprocess
from math import isfinite
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import yaml

from .cluster_interpreter import ClusterInterpreter
from .cluster_aggregates import apply_collision_detail, extract_conflict_pack
from .liability_rule_sources import read_full_rules
from .split_analysis import (
    _load_template, ensure_named_vehicle_agent_interaction, interpret_single_trial, prepare_single_trial_pack,
)


def report_stage(stage):
    print(f"assessment-stage:{stage}", file=sys.stderr, flush=True)


_CONTACT = re.compile(
    r"collid|collision|contact|impact|side[- ]?swip|rear[- ]?end|strikes?|hits?|\bmeets\b",
    re.IGNORECASE,
)


def _ego_note(row):
    for entry in row.get("agent_notes") or []:
        if isinstance(entry, dict) and entry.get("agent") == "Ego" and isinstance(entry.get("note"), str):
            text = " ".join(entry["note"].split()).strip()
            if text:
                return text
    return ""


def _fill_timeline_from_notes(timeline):
    """Require Ego's note. Do not store a shared description or vehicle lists."""
    for row in timeline:
        notes = row.get("agent_notes") if isinstance(row, dict) else None
        if not isinstance(notes, list) or not _ego_note(row):
            return False
        row.pop("description", None)
        row.pop("actor", None)
        row.pop("related_agents", None)
    return True


def _digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _input_hashes(directory):
    index = directory / "processed/input_manifest.json"
    return {p.relative_to(directory).as_posix(): _digest(p)
            for kind in ("raw", "processed") for p in sorted((directory / kind).rglob("*"))
            if p.is_file() and p != index and "liability_inputs" not in p.relative_to(directory).parts}


def _context_source(directory, trial):
    named = directory / "processed" / f"context_trial{trial}.md"
    if named.is_file() and named.read_text(encoding="utf-8").strip():
        return named
    medoid = directory / "processed" / "context_medoid.md"
    if medoid.is_file() and medoid.read_text(encoding="utf-8").strip():
        return medoid
    return None


def _has_bev(directory):
    snapshots = directory / "processed" / "snapshots"
    if not snapshots.is_dir():
        return False
    return any(snapshots.glob("*.jpg")) or any(snapshots.glob("*.png"))


def _pack_ready(directory, trial):
    required = ("raw/trajectory.csv", "raw/cluster.json", "processed/action.yaml",
                "processed/action_annotations.yaml", "processed/description.txt", "processed/map_overview.jpg")
    return (directory.is_dir() and _has_bev(directory) and _context_source(directory, trial) is not None
            and all((directory / name).is_file() for name in required))


def _candidate_dirs(request):
    found = []
    for key in ("reuse_directory", "trial_directory"):
        raw = request.get(key)
        if not raw:
            continue
        path = Path(raw)
        if not path.is_absolute():
            path = Path.cwd() / path
        try:
            path = path.resolve()
        except OSError:
            continue
        if path not in found:
            found.append(path)
    return found


def _reuse_ready(old, directory, trial):
    if not _pack_ready(old, trial):
        return False
    artifacts = _input_hashes(old)
    if not artifacts:
        return False
    for relative in artifacts:
        target = directory / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(old / relative, target)
    named = directory / "processed" / f"context_trial{trial}.md"
    if not named.is_file() or not named.read_text(encoding="utf-8").strip():
        source = _context_source(old, trial)
        named.parent.mkdir(parents=True, exist_ok=True)
        named.write_text(source.read_text(encoding="utf-8"), encoding="utf-8")
    if not _pack_ready(directory, trial):
        return False
    report_stage("reuse")
    return True


def _repo_relative(path):
    resolved = Path(path).resolve()
    try:
        return resolved.relative_to(Path.cwd().resolve()).as_posix()
    except ValueError:
        return resolved.as_posix()


def _prepare_inputs(request, directory):
    from csv_roadid_loader import _csv_path
    from dataset_builder import XodrParser, process_trial_to_dir
    from repo_paths import RESULTS_DIR
    from tier2_renderer import resolve_tier2_paths

    trial = request["trial"]
    recording = request["recording"]
    batch, index = recording["batch"], recording["index"]
    if _digest(Path(_csv_path(batch, index))) != recording["sha256"]:
        raise ValueError("The verified recording changed")
    dataset = recording["dataset"]
    xodr, tracks, _ = resolve_tier2_paths(dataset)
    map_annotations = RESULTS_DIR / "map" / f"{xodr.stem}.yaml"
    collided = request.get("contact") is not None
    trial_cluster = {"label": request.get("cluster_label"), "run": request.get("run")}
    sources = {"schema_version": "selected-trial-inputs/v2", "trial_id": trial, "recording": recording,
               "xodr_sha256": _digest(xodr), "map_tracks_sha256": _digest(tracks),
               "map_annotations_sha256": _digest(map_annotations) if map_annotations.is_file() else None,
               "collided": collided, "cluster": trial_cluster}
    if request.get("reuse_directory"):
        old = Path(request["reuse_directory"])
        try:
            manifest = json.loads((old / "processed/input_manifest.json").read_text(encoding="utf-8"))
            if all(manifest.get(key) == value for key, value in sources.items()):
                artifacts = _input_hashes(old)
                if artifacts and artifacts == manifest.get("files"):
                    for relative in [*artifacts, "processed/input_manifest.json"]:
                        target = directory / relative
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(old / relative, target)
                    report_stage("reuse")
                    return old.resolve()
        except (OSError, ValueError, TypeError):
            pass
    for old in _candidate_dirs(request):
        try:
            if _reuse_ready(old, directory, trial):
                return old
        except OSError:
            continue
    report_stage("prepare")
    if not process_trial_to_dir(batch, index, trial, directory, xodr, XodrParser(str(xodr)),
                                dataset_name=dataset, collided=collided,
                                write_trial_context=True,
                                trial_cluster=trial_cluster,
                                progress=report_stage):
        raise ValueError("Could not build the selected trial pack")
    manifest = {**sources, "files": _input_hashes(directory)}
    (directory / "processed/input_manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return None


def analyze(request, directory):
    trial = request["trial"]
    model = request["model"]
    contact = request.get("contact")
    try:
        reused_from = _prepare_inputs(request, directory)
    except (OSError, ValueError):
        return {"blocked": "Could not build the selected trial pack. Check the recording and OpenDRIVE map assets."}

    context_path = directory / "processed" / f"context_trial{trial}.md"
    context = context_path.read_text(encoding="utf-8") if context_path.is_file() else ""
    pair = " and ".join(request.get("contact_actors") or [])
    required_inputs = ["raw/trajectory.csv", "raw/cluster.json", "processed/action.yaml",
                       "processed/action_annotations.yaml", "processed/description.txt", "processed/map_overview.jpg"]
    if not context.strip() or any(not (directory / file).is_file() for file in required_inputs):
        return {"blocked": "The selected trial's required analysis context could not be generated."}
    outcome = (
        f"Verified contact: {pair} at {contact:.3f} s. "
        f"{request.get('contact_description', '')}"
        if contact is not None else
        f"Contact is unverified. Last replay sample: {request['end_s']:.3f} s."
    )
    # The Dashboard has already matched recording poses against replay timestamps.
    prompt, frames = prepare_single_trial_pack(
        directory, trial, clip_start=0, max_llm_snapshots=0,
        replay_evidence=request["context"] + "\n" + outcome,
    )
    if not frames:
        return {"blocked": "The selected trial's BEV could not be generated."}
    try:
        with TemporaryDirectory(prefix="nlia-diagrams-") as scratch:
            evidence = request["liability_evidence"]
            sources, rule_images = read_full_rules(Path(scratch))
            prompt = prompt.replace("Author only the keys in the fence below.",
                                    "Use the keys below and append the required liability_analysis mapping.")
            prompt = prompt.replace("Return ONE YAML fence with **interpretation fields only**.",
                                    "Return one YAML fence with the original interpretation fields followed by liability_analysis.")
            prompt += "\n\n" + _load_template("combined_liability_section.txt")
            action_data = yaml.safe_load((directory / "processed/action.yaml").read_text(encoding="utf-8"))
            prompt += "\n<Rule and replay data>\n" + json.dumps(
                {**evidence, "expected_contact_status": "verified" if contact is not None else
                 "no_contact" if evidence.get("recordedCollision") is False else "unknown",
                 "actions": action_data, "originals": sources}, ensure_ascii=False, allow_nan=False,
            ) + "\n</Rule and replay data>"
            report_stage("liability")
            interpreter = ClusterInterpreter(model=model, api_key=request["api_key"], max_retries=0)
            _, tokens, parsed = interpret_single_trial(interpreter, prompt, frames, rule_images)
    except (OSError, ValueError, subprocess.SubprocessError):
        return {"blocked": "The pinned NLIA rule text or diagrams could not be loaded."}
    timeline = parsed.get("decision_timeline") if isinstance(parsed, dict) else None
    if isinstance(timeline, list) and not _fill_timeline_from_notes(timeline):
        return {"blocked": "The single-trial analysis left an event without Ego's note."}
    if not isinstance(timeline, list) or not 1 <= len(timeline) <= 15 or any(
        not isinstance(row, dict) or type(row.get("timestamp")) not in (int, float)
        or not isfinite(row["timestamp"]) or not _ego_note(row)
        for row in timeline
    ):
        count = len(timeline) if isinstance(timeline, list) else 0
        return {"blocked": f"The single-trial analysis returned an invalid timeline ({count} events; expected 1–15)."}
    timestamps = [row["timestamp"] for row in timeline]
    if (timestamps[0] < request["start_s"] - .001 or abs(timestamps[-1] - request["end_s"]) > .050001
        or (len(timestamps) > 1 and timestamps[-2] >= request["end_s"] - .01)
        or any(right - left < .01 for left, right in zip(timestamps, timestamps[1:]))):
        return {"blocked": "The single-trial analysis timeline does not match the replay clock."}
    if contact is not None and not _CONTACT.search(_ego_note(timeline[-1])):
        return {"blocked": "The contact event does not name the contact."}
    liability = parsed.get("liability_analysis")
    conflict_metrics = extract_conflict_pack(directory)
    conflict_metrics.update(trial_dir=request.get("trial_directory"), trial_id=trial,
                            collided=request["liability_evidence"].get("recordedCollision"),
                            clip_start_esmini_s=0.0, time_origin="payload_observation_clip")
    if contact is not None and not conflict_metrics.get("impact"):
        contact_actors = request.get("contact_actors") or []
        conflict_metrics["impact"] = {
            "t": contact,
            "vehicle": next((actor for actor in contact_actors if actor != "Ego"), None),
            "detail": request.get("contact_description") or outcome,
        }
    interpretation = {key: parsed[key] for key in (
        "agent_interactions", "decision_timeline", "collision_detail", "motive_summary", "open_questions",
    ) if key in parsed}
    interpretation = ensure_named_vehicle_agent_interaction(interpretation, conflict_metrics)
    interpretation = apply_collision_detail(interpretation, conflict_metrics)
    core = {key: interpretation[key] for key in (
        "agent_interactions", "decision_timeline", "collision_detail", "motive_summary", "open_questions",
    ) if key in interpretation}
    core.setdefault("open_questions", [])
    collision = request["liability_evidence"].get("recordedCollision")
    core.update(conflict_metrics=conflict_metrics, trial_id=trial,
                outcome="collision" if collision is True else "safe" if collision is False else "unknown",
                clip_start_esmini_s=0.0, time_origin="payload_observation_clip")
    if tokens:
        core["llm_meta"] = {"token_usage": tokens}
    return {"interpretation": interpretation, "liability": liability, "reused_inputs": reused_from is not None,
            "reused_directory": _repo_relative(reused_from) if reused_from else None,
            "trial_yaml": yaml.safe_dump(core, sort_keys=False),
            "conflict_metrics": conflict_metrics,
            "rule_pdf_sha256": sources["pdf_sha256"],
            "rule_page_count": sources["page_count"],
            "input_tokens": tokens.get("Prompt"), "output_tokens": tokens.get("Completion"), "bev_frames": len(frames)}



if __name__ == "__main__":
    request = json.load(sys.stdin)
    with contextlib.redirect_stdout(sys.stderr):
        if request.get("pack_directory"):
            result = analyze(request, Path(request["pack_directory"]))
        else:
            with TemporaryDirectory(prefix="selected-trial-pack-") as directory:
                result = analyze(request, Path(directory))
    print(json.dumps(result, allow_nan=False, default=str))
