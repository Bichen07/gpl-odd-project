import hashlib
import json
from zipfile import ZipFile

import pytest

from archived_trial_motion import load_actors
from trial_assessment import assess


def test_archived_motion_extracts_one_trial_and_requires_matching_archive(tmp_path):
    archive = tmp_path / "motion.zip"
    with ZipFile(archive, "w") as out:
        out.writestr("rawTrajectories.json", json.dumps({
            "old": {"large_record": "x" * (1024 * 1024 + 100)},
            "selected": {"time": [0, .1], "trajectory": {"Ego": [
                None, {"x": 1, "y": 2, "yaw": .3},
            ]}},
        }))
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    assert load_actors(archive, digest, "selected") == {"Ego": [[.1, 1, 2, .3]]}
    assert load_actors(archive, digest, "missing") == {}
    with pytest.raises(ValueError, match="fingerprint mismatch"):
        load_actors(archive, "0" * 64, "selected")


def track(x, y=0, heading=0, speed=0):
    return [[i / 10, x + speed * i / 10, y, heading] for i in range(41)]


def event(actor, partner, t):
    return dict(actor=actor, verb="collision", label=f"Collision with {partner}", time_s=t, source="archive")


def test_contacts_deduplicate_preserve_participants_and_block_disagreement():
    data = assess("test", {"Ego": track(0), "Other": track(12), "Parked": track(30)},
                  [event("Ego", "Other", 2), event("Other", "Ego", 2), event("Other", "Third", 3)])
    assert data["counts"]["indexed_contacts"] == 2
    assert [row["status"] for row in data["baseline"]] == ["not_reproduced", "unverified"]
    assert any(row["actors"] == ["Parked"] and row["kind"] == "actor_status" for row in data["facts"])


def test_baseline_requires_verified_footprints():
    actors = {"Ego": track(0, speed=5), "Other": track(14)}
    annotations = [event("Ego", "Other", 1.9)]
    fields = {"length": 4.5, "width": 1.8}
    absent = assess("test", actors, annotations)
    assert absent["baseline"][0]["status"] == "unverified"
    result = assess("test", actors, annotations, verified_footprints={"Ego": fields, "Other": fields})
    baseline = result["baseline"][0]
    assert baseline["status"] == "verified"
    assert baseline["sampled_time_s"] == pytest.approx(1.9)
    assert set(baseline) == {"evidence_id", "status", "sampled_time_s"}


def test_crossing_and_rear_approach_have_distinct_observable_labels():
    for other, expected in [(track(20), "Longitudinal"), (track(14, 0, 1.57), "Crossing")]:
        facts = assess("test", {"Ego": track(0, speed=4), "Other": other})["facts"]
        assert any(row["kind"] == "contributor" and row["label"].startswith(expected) for row in facts)
        assert not any(row["kind"] == "contact" for row in facts)


def test_export_failure_with_no_motion_does_not_invent_contact():
    result = assess("test", {}, outcome=False)
    assert result["counts"]["covered_pairs"] == 0
    assert result["counts"]["indexed_contacts"] == 0
    assert result["facts"][0]["label"] == "Trial outcome: fail"


def test_explanation_splits_lateral_closure_between_actors():
    times = [i / 10 for i in range(31)]
    actors = {
        "Ego": [[t, 2*t, 0.1*t, 0] for t in times],
        "Other": [[t, 3+t, 4-t, 0] for t in times],
    }
    result = assess("demo", actors, [event("Ego", "Other", 3)])
    explanation, = result["contact_explanations"]
    assert explanation["start_s"] == .5
    assert explanation["dominant_lateral_actor"] == "Other"
    assert explanation["lateral_contributors"] == [
        {"actor": "Other", "closure_m": 2.5}, {"actor": "Ego", "closure_m": .25},
    ]
    assert explanation["lateral_start_m"] - explanation["lateral_end_m"] == 2.75
    assert explanation["motion_evidence_id"] in {row["id"] for row in result["facts"]}
    actors["Other"] = actors["Other"][::5]
    assert not assess("demo", actors, [event("Ego", "Other", 3)])["contact_explanations"]


def test_crossing_axis_withholds_toward_away_attribution():
    times = [i / 10 for i in range(31)]
    actors = {
        "Ego": [[t, t, 0, 0] for t in times],
        "Other": [[t, 2, 1-t, 1.57] for t in times],
    }
    explanation, = assess("demo", actors, [event("Ego", "Other", 3)])["contact_explanations"]
    assert explanation["dominant_lateral_actor"] is None
    assert not explanation["lateral_contributors"]


def test_hypothetical_response_respects_perception_and_never_overrides_baseline():
    actors = {"Ego": track(0, speed=5), "Other": track(14)}
    context = {"source": "fixture", "sha256": "fixture", "samples": [
        {"time_s": 1.5, "target": "Other", "clearance_m": .4},
        {"time_s": 1.5, "target": "Parking", "clearance_m": .1},
    ]}
    config = dict(perception="perfect", range_m=2, fov_deg=120, delay_s=.1, brake_mps2=5)
    def run(settings):
        return assess("test", actors, [event("Ego", "Other", 1.9)], assumptions=settings, medoid_context=context)

    result = run(config)
    estimate = result["response_estimates"][0]["estimates"][0]
    assert estimate["actor"] == "Ego"
    assert estimate["stopping_distance_m"] == 2.5
    assert estimate["sampled_overlap"] is None
    assert [row["label"] for row in result["facts"] if row["kind"] == "archived_geometry"] == [
        "Archived vehicle boundary clearance 0.40 m",
    ]
    assert run({**config, "brake_mps2": 10})["response_estimates"][0]["estimates"][0]["stopping_distance_m"] == 1.25
    selected = run({**config, "perception": "reference"})["response_estimates"][0]["estimates"][0]
    assert selected["trigger_s"] is None
    slower = run(config)
    faster = run({**config, "brake_mps2": 8.2})
    assert slower["response_estimates"][0]["estimates"][0]["stopping_distance_m"] != faster["response_estimates"][0]["estimates"][0]["stopping_distance_m"]
    assert [row["time_s"] for row in slower["facts"] if row["kind"] == "motion"] == [
        row["time_s"] for row in faster["facts"] if row["kind"] == "motion"]


def test_unreproduced_baseline_and_near_miss_withhold_avoidance():
    fields = {"length": 4.5, "width": 1.8}
    far = {"Ego": track(0, speed=1), "Other": track(40)}
    annotations = [event("Ego", "Other", 2),
                   dict(actor="Ego", verb="decelerating", label="Ego decelerating", time_s=1.0, source="archive")]
    missed = assess("test", far, annotations, verified_footprints={"Ego": fields, "Other": fields})
    assert missed["baseline"][0]["status"] == "not_reproduced"
    assert any(row["kind"] == "motion" and row["time_s"] == 1 for row in missed["facts"])
    near = assess("8026", {"Ego": track(0), "CuttingIn": track(8)},
                  [dict(actor="CuttingIn", verb="conflict", label="Near miss", time_s=1, source="archive")])
    assert near["counts"]["indexed_contacts"] == 0
    assert near["baseline"] == []


def test_lateral_counterfactual_separates_measured_motion_from_modeled_contact():
    times = [i / 10 for i in range(31)]
    ego = [[t, 0, .1*t, 0] for t in times]
    other = [[t, 0, 5 - t, 0] for t in times]
    # At 3 s the lateral gap is 1.7 m, inside the 2 m combined half widths.
    actors = {"Ego": ego, "Other": other}
    annotation = [event("Ego", "Other", 2.8)]
    footprint = {"width": 2.0, "length": 4.5}
    result = assess("test", actors, annotation, verified_footprints={"Ego": footprint, "Other": footprint})
    approach, = result["contact_explanations"]
    assert approach["dominant_lateral_actor"] == "Other"
    path_test = approach["lateral_counterfactual"]
    assert path_test["end_s"] == 2.8
    assert all(row["sampled_contact_s"] is None for row in path_test["alternatives"])
    assert path_test["single_actor"] is None
    assert any(row["label"] == "Holding either actor's lateral path removes the sampled contact"
               for row in result["facts"])
    assert "lateral_counterfactual" not in assess("test", actors, annotation)["contact_explanations"][0]
