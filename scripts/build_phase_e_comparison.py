#!/usr/bin/env python3
"""Build the reviewed Case Study 2/3 comparison from local archives."""

import argparse
import csv
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import yaml

REPO = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(REPO / "app/analyzer/src"), str(REPO / "app/llm_pipeline/python")]

from llm_pipeline.paths import read_clustering_snapshot, run_artifact_path, run_source_path
from scenario_comparison.archetypes import archetype
from scenario_comparison.canonical_features import TrialFeature
from scenario_comparison.manifest import build_manifest, load_archive, sha256_bytes
from scenario_comparison.summary import comparison_summary

RUNS = {
    8: ("3_cluster_s=0.8032", "6_cluster_s=0.5947", "6_cluster_s=0.6113"),
    9: ("4_cluster_s=0.7482",),
}


def dump_json(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n", encoding="utf8")


def build(output):
    if output.exists():
        raise FileExistsError(f"Choose a new output directory: {output}")
    members = []
    for batch, labels in RUNS.items():
        archive = load_archive(REPO, batch)
        for label in labels:
            run = REPO / "results" / f"batch{batch}" / label
            snapshot = read_clustering_snapshot(run)
            manifest, rows = build_manifest(REPO, run, batch, archive, run_source_path(run, "manifest.json"),
                                            run_artifact_path(run, "odd_all_trials"),
                                            run_artifact_path(run, "odd_boundary_export"))
            if snapshot is not None:
                path = run_source_path(run, "clustering", "selectedClusteringResult.json")
                manifest["sources"]["clustering_snapshot"] = {
                    "path": path.relative_to(REPO).as_posix(), "sha256": sha256_bytes(path.read_bytes()),
                }
            members.append((manifest, rows))
    summary = comparison_summary(members)
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".phase-e-", dir=output.parent) as staging:
        stage = Path(staging) / "output"
        stage.mkdir()
        (stage / "scenario_archetype.yaml").write_text(yaml.safe_dump(archetype(), sort_keys=False), encoding="utf8")
        for manifest, _ in members:
            directory = stage / "members" / f"batch{manifest['batch_id']}" / manifest["run"]
            directory.mkdir(parents=True)
            dump_json(directory / "scenario_manifest.json", manifest)
        with (stage / "cross_scenario_features.csv").open("w", newline="", encoding="utf8") as file:
            writer = csv.writer(file)
            writer.writerow([
                "batch_id", "ego_name", "cohort_sha256", *TrialFeature._fields,
                "oncoming_speed_status", "oncoming_start_delay_status", "collision_status",
            ])
            seen = set()
            for manifest, rows in members:
                cohort = manifest["cohort_sha256"]
                if cohort in seen:
                    continue
                seen.add(cohort)
                writer.writerows((
                    manifest["batch_id"], manifest["ego_name"], cohort, *row,
                    manifest["field_provenance"]["OncomingSpeed"]["status"],
                    manifest["field_provenance"]["OncomingStartDelay"]["status"],
                    manifest["field_provenance"]["collision"]["status"],
                ) for row in rows)
        dump_json(stage / "cross_scenario_summary.json", summary)
        dump_json(stage / "comparison_index.json", {
            "schema_version": "scenario-comparison-index/v1",
            "artifacts": {path.relative_to(stage).as_posix(): sha256_bytes(path.read_bytes())
                          for path in sorted(stage.rglob("*")) if path.is_file()},
        })
        stage.rename(output)
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="New local comparison directory")
    args = parser.parse_args()
    summary = build(args.output.resolve())
    print(json.dumps({"output": str(args.output), "unique_cohorts": summary["unique_cohorts"],
                      "pair_decisions": [pair["reasons"] for pair in summary["pairs"]]}, indent=2))
