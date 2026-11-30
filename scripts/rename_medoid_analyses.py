#!/usr/bin/env python3
"""Rename existing medoid analysis YAML files in place. Defaults to a dry run."""
from __future__ import annotations

import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app/analyzer/src"))
from cluster_paths import medoid_analysis_filename


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, default=Path("results"))
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    moves = []
    for old in sorted(args.results.resolve().rglob("medoid_trial.yaml")):
        if old.resolve() != old or not old.is_file():
            raise ValueError(f"Unexpected medoid analysis path: {old}")
        content = old.read_bytes()
        doc = yaml.safe_load(content)
        trial_id = str(doc["trial_id"])
        pack_name = old.parent.parent.name if old.parent.name == "output" else old.parent.name
        pack = re.fullmatch(r"trial([0-9]+(?:_[0-9]+)*)_medoid", pack_name)
        if pack and trial_id != pack[1]:
            cluster = (old.parent.parent if old.parent.name == "output" else old.parent).parent
            manifest = json.loads((cluster.parent / "manifest.json").read_text())
            row = next((r for r in manifest["clusters"] if f"cluster{r['label']}" == cluster.name), None)
            if not row or str(row["trial_id"]) != pack[1] or trial_id != f"trial_{row['trial_index']}":
                raise ValueError(f"Trial ID does not match the medoid pack: {old}")
            print(f"{old.name} uses legacy recording ID {trial_id}; manifest maps to trial {pack[1]}")
            trial_id = pack[1]
        filename = medoid_analysis_filename(trial_id)
        new = old.with_name(filename)
        if new.exists() or new.is_symlink():
            raise FileExistsError(new)
        moves.append((old, new, sha256(content).hexdigest()))

    for old, new, digest in moves:
        print(f"{old.relative_to(args.results.resolve())} → {new.name}")
        if args.apply:
            old.rename(new)
            if sha256(new.read_bytes()).hexdigest() != digest:
                raise ValueError(f"Content changed after rename: {new}")
    print(f"{'Renamed' if args.apply else 'Planned'}: {len(moves)} files")


if __name__ == "__main__":
    main()
