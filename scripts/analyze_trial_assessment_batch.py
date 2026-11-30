#!/usr/bin/env python3
"""Batch triage using the same geometry and evidence rules as Replayer."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys
import zipfile
from collections import Counter

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app/analyzer/src"))
from trial_assessment import assess
from cluster_paths import trial_pack_dir


def annotations(run):
    manifest = json.loads((run / "manifest.json").read_text())
    result = {}
    for cluster in manifest.get("clusters", []):
        entry = cluster.get("action_annotations")
        if not entry:
            continue
        parent = run / f"cluster{int(cluster['label'])}"
        canonical = trial_pack_dir(parent, cluster["trial_id"], medoid=True) / "processed/action_annotations.yaml"
        legacy = parent / "processed/action_annotations.yaml"
        if entry["path"] not in {str(p.relative_to(run)) for p in (canonical, legacy)}:
            raise ValueError("Unexpected annotation index")
        destination = canonical if canonical.is_file() or entry["path"] == str(canonical.relative_to(run)) else legacy
        expected = str(destination.relative_to(run))
        if destination.resolve() != destination:
            raise ValueError("Unexpected annotation path")
        content = destination.read_bytes()
        if hashlib.sha256(content).hexdigest() != entry["sha256"]:
            raise ValueError("Annotation fingerprint mismatch")
        document = yaml.safe_load(content)
        trial = str(cluster["trial_id"])
        if document["schema_version"] != "action-annotations/v1" or str(document["trial_id"]) != trial:
            raise ValueError("Annotation identity mismatch")
        result[trial] = [
            dict(actor=row["actor"]["name"], verb=row["verb"], label=row["short_label"],
                 time_s=row["start_time"], source=expected)
            for row in document["annotations"] if row.get("evidence", {}).get("status") == "derived"
        ]
    return manifest, result


def motion_tracks(record):
    times = record.get("time") or []
    tracks = {}
    for name, poses in (record.get("trajectory") or {}).items():
        samples = []
        for t, pose in zip(times, poses):
            if pose is None:
                continue
            numbers = [t, pose.get("x"), pose.get("y"), pose.get("yaw")]
            if all(isinstance(n, (float, int)) and not isinstance(n, bool) and math.isfinite(n) for n in numbers):
                if not samples or t > samples[-1][0]:
                    samples.append(numbers)
        tracks[name] = samples
    return tracks


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", required=True, type=Path)
    parser.add_argument("--all-trials", required=True, type=Path)
    parser.add_argument("--motion", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    run = args.run.resolve()
    manifest, evidence = annotations(run)
    cohort = json.loads(args.all_trials.read_text())
    if (str(manifest["batch_id"]) != str(cohort["batch_id"]) or run.name != cohort["folder"]
            or len(cohort["trials"]) != cohort["n_trials"]):
        raise ValueError("Cohort does not match the run")
    ids = [str(row["trial_id"]) for row in cohort["trials"]]
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate trial ID")
    with zipfile.ZipFile(args.motion) as archive:
        # The current export stores all motion in a single JSON object.
        motion = json.loads(archive.read("rawTrajectories.json"))
    coverage = Counter({key: 0 for key in (
        "trials", "motion_entries", "usable_motion", "indexed_contact", "indexed_interaction",
        "sampled_overlap", "insufficient_motion", "outcome_available",
    )})
    approach_coverage = Counter()
    with args.output.open("x") as output:
        for row in cohort["trials"]:
            trial = str(row["trial_id"])
            record = motion.get(trial)
            assessment = assess(trial, motion_tracks(record or {}), evidence.get(trial), row.get("passed"),
                                detailed=False)
            counts = assessment["counts"]
            approach_coverage.update(assessment["approach_types"])
            coverage.update({"trials": 1, "motion_entries": record is not None,
                "usable_motion": counts["covered_pairs"] > 0, "indexed_contact": counts["indexed_contacts"] > 0,
                "indexed_interaction": counts["indexed_interactions"] > 0,
                "sampled_overlap": counts["sampled_overlap_pairs"] > 0,
                "insufficient_motion": counts["covered_pairs"] == 0, "outcome_available": "passed" in row})
            output.write(json.dumps({"schema_version": "trial-triage/v1", "run": manifest["run_id"],
                "trial": trial, "outcome": row.get("passed"), "counts": counts,
                "approach_types": assessment["approach_types"]}) + "\n")
        print(json.dumps({**coverage, "approach_trials": dict(approach_coverage)}, indent=2))


if __name__ == "__main__":
    main()
