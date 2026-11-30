#!/usr/bin/env python3
"""Backfill Phase-B annotation artifacts for existing cluster medoids.

This publishes ``processed/action_annotations.yaml`` beside existing
``action.yaml`` files and updates their manifest index. It does not call
Payload, run a simulator, or overwrite action/capability/visibility artifacts.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

import yaml

ROOT = Path(__file__).resolve().parents[1]
ANALYZER = ROOT / "app" / "analyzer" / "src"
if str(ANALYZER) not in sys.path:
    sys.path.insert(0, str(ANALYZER))

from action_annotations import build_action_annotations, index_run_annotations, save_action_annotations
from cluster_paths import atomic_text_output, resolve_path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--batch-id", required=True, type=int)
    parser.add_argument("--results-root", default=str(ROOT / "results"))
    args = parser.parse_args()

    batch_root = Path(args.results_root) / f"batch{args.batch_id}"
    if not batch_root.is_dir():
        raise SystemExit(f"results batch not found: {batch_root}")
    written = 0
    for manifest_path in sorted(batch_root.glob("*/manifest.json")):
        run_dir = manifest_path.parent
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            print(f"skip unreadable manifest {manifest_path}: {exc}")
            continue
        trial_by_label = {
            str(item.get("label")): str(item.get("trial_id"))
            for item in manifest.get("clusters", [])
            if item.get("label") is not None and item.get("trial_id") is not None
        }
        for cluster_dir in sorted(run_dir.glob("cluster[0-9]*")):
            if not cluster_dir.is_dir():
                continue
            label = cluster_dir.name.removeprefix("cluster")
            trial_id = trial_by_label.get(label)
            action_path = resolve_path(cluster_dir, "action.yaml", must_exist=True)
            if trial_id is None or action_path is None:
                continue
            try:
                action = yaml.safe_load(action_path.read_text(encoding="utf-8")) or {}
                document = build_action_annotations(action, trial_id=trial_id)
                output = action_path.with_name("action_annotations.yaml")
                save_action_annotations(document, output)
                written += 1
                print(f"wrote {output.relative_to(batch_root)} ({len(document['annotations'])} annotations)")
            except (OSError, ValueError, yaml.YAMLError) as exc:
                print(f"skip {action_path}: {exc}")
        index_run_annotations(run_dir, manifest)
        with atomic_text_output(manifest_path) as output:
            output.write(json.dumps(manifest, indent=2) + "\n")
    print(f"Phase-B annotations written: {written}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
