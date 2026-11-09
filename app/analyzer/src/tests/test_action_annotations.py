from __future__ import annotations

from hashlib import sha256

import pytest

from action_annotation_schema import validate_action_annotations
from action_annotations import build_action_annotations, index_run_annotations, save_action_annotations
from cluster_paths import atomic_text_output


def test_index_only_matching_valid_annotation_files(tmp_path):
    relative = "cluster0/processed/action_annotations.yaml"
    target = tmp_path / relative
    cluster = {"label": "0", "trial_id": "42"}
    manifest = {"clusters": [cluster]}
    save_action_annotations(build_action_annotations({}, trial_id="42"), target)
    index_run_annotations(tmp_path, manifest)
    assert cluster["action_annotations"] == {
        "path": relative, "sha256": sha256(target.read_bytes()).hexdigest(),
    }
    save_action_annotations(build_action_annotations({}, trial_id="43"), target)
    index_run_annotations(tmp_path, manifest)
    assert "action_annotations" not in cluster
    target.write_text("null", encoding="utf-8")
    index_run_annotations(tmp_path, manifest)
    assert "action_annotations" not in cluster


def test_atomic_output_preserves_previous_file_on_failure(tmp_path):
    target = tmp_path / "manifest.json"
    target.write_text("previous", encoding="utf-8")
    with pytest.raises(RuntimeError):
        with atomic_text_output(target) as output:
            output.write("partial")
            assert target.read_text(encoding="utf-8") == "previous"
            raise RuntimeError("serialization failed")
    assert target.read_text(encoding="utf-8") == "previous"
    assert list(tmp_path.iterdir()) == [target]


def test_conflict_marker_links_to_known_actor_and_has_units():
    document = build_action_annotations({
        "agents": [{"track_id": 3, "name": "CuttingIn"}],
        "interactions": [
            {"type": "NEAR_MISS", "with_track_id": 3, "key_time": 9.7, "min_ttc_s": 2.25},
            {"type": "NEAR_MISS", "with_track_id": 99, "key_time": 9.7},
        ],
    }, trial_id="8")
    [marker] = document["annotations"]
    assert marker["actor"]["track_id"] == 3
    assert marker["start_time"] == marker["end_time"] == 9.7
    assert marker["measurements"] == [{"key": "min_ttc_s", "value": 2.25, "unit": "s", "status": "derived"}]


def _action_data():
    return {
        "agents": [
            {
                "track_id": 0,
                "name": "Ego",
                "role": "ego",
                "actions": [
                    {"action": "ACCELERATE", "start_time": 1.0, "end_time": 2.0,
                     "attributes": {"start_speed": 2.0, "target_speed": 3.0, "acceleration": 1.0}},
                    {"action": "COLLISION", "start_time": 4.0, "end_time": 4.0,
                     "attributes": {"with_name": "CuttingIn", "ego_speed_mps": 2.5,
                                    "vehicle_speed_mps": 3.0, "min_clearance_m": 0.0}},
                ],
            }
        ]
    }


def test_builds_actor_time_evidence_annotations():
    document = build_action_annotations(_action_data(), trial_id="42")
    assert document["schema_version"] == "action-annotations/v1"
    assert [item["short_label"] for item in document["annotations"]] == [
        "Accelerating", "Collision with CuttingIn"
    ]
    collision = document["annotations"][1]
    assert collision["actor"]["name"] == "Ego"
    assert collision["start_time"] == collision["end_time"] == 4.0
    assert collision["evidence"]["status"] == "derived"
    assert collision["measurements"][0]["unit"] == "m/s"


def test_rejects_unsupported_claims_and_unitless_measurements():
    document = build_action_annotations(_action_data(), trial_id="42")
    document["annotations"][0]["short_label"] = "Ego is responsible"
    with pytest.raises(ValueError, match="prohibited"):
        validate_action_annotations(document)

    document = build_action_annotations(_action_data(), trial_id="42")
    document["annotations"][0]["measurements"][0].pop("unit")
    with pytest.raises(ValueError, match="unit"):
        validate_action_annotations(document)
