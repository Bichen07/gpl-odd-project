#!/usr/bin/env python3
"""Move indexed medoid and per-trial results into clusterN/trial<ID>[_medoid]."""
from __future__ import annotations

import argparse
import filecmp
import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app/analyzer/src"))
from cluster_paths import _ARTIFACTS, trial_pack_dir


def migrate_run(run: Path, apply: bool) -> tuple[int, int]:
    manifest = json.loads((run / "manifest.json").read_text())
    medoids = {f"cluster{row['label']}": str(row["trial_id"]) for row in manifest["clusters"]}
    clusters = [root for root in run.iterdir()
                if root.is_dir() and re.fullmatch(r"cluster[0-9]+|noise", root.name)]
    file_count = 0
    pack_count = 0
    for root in sorted(clusters):
        trial = medoids.get(root.name)
        medoid = trial_pack_dir(root, trial, medoid=True) if trial else None
        moves = []
        if medoid:
            for kind in ("raw", "processed", "output"):
                source = root / kind
                if source.is_dir():
                    moves.extend((p, medoid / kind / p.relative_to(source))
                                 for p in source.rglob("*") if p.is_file())
            for name, (kind, _) in _ARTIFACTS.items():
                if (root / name).is_file():
                    moves.append((root / name, medoid / kind / name))
            for name in ("cluster_interpretation.yaml", "interpretation_meta.json",
                         "cluster_summary_meta.json", "medoid_trial_meta.json"):
                if (root / name).is_file():
                    moves.append((root / name, medoid / "output" / name))
            if (root / "trajectory_overlay.png").is_file():
                moves.append((root / "trajectory_overlay.png", medoid / "processed/trajectory_overlay.png"))
            source = root / "snapshots"
            if source.is_dir():
                moves.extend((p, medoid / "processed/snapshots" / p.relative_to(source))
                             for p in source.rglob("*") if p.is_file())
        destinations = {medoid} if moves else set()
        for source in sorted(root.glob("trial_*")):
            match = re.fullmatch(r"trial_([0-9]+)", source.name)
            if not source.is_dir() or not match:
                continue
            target = trial_pack_dir(root, match[1], medoid=match[1] == trial)
            destinations.add(target)
            moves.extend((p, target / p.relative_to(source)) for p in source.rglob("*") if p.is_file())

        # Before moving a byte, resolve duplicate destinations. Archive genuinely
        # different bytes in the trial pack so the indexed primary is unchanged.
        originals = {}
        plan = []
        for src, dest in moves:
            if src.resolve() != src or dest.resolve() != dest:
                raise ValueError(f"Unexpected symlink: {src} → {dest}")
            primary = originals.get(dest, dest)
            if primary.exists():
                if filecmp.cmp(src, primary, shallow=False):
                    plan.append((src, None))
                    continue
                pack = next(parent for parent in dest.parents if parent.parent == root)
                dest = pack / "processed/archive_variants" / src.relative_to(root)
                if dest.exists():
                    if not filecmp.cmp(src, dest, shallow=False):
                        raise ValueError(f"Archive variant already exists: {dest}")
                    plan.append((src, None))
                    continue
                print(f"  Preserve variant {src.relative_to(run)} → {dest.relative_to(run)}")
            originals[dest] = src
            plan.append((src, dest))
        file_count += len(plan)
        pack_count += len(destinations)
        if not apply:
            continue
        for pack in destinations:
            for kind in ("raw", "processed", "output"):
                (pack / kind).mkdir(parents=True, exist_ok=True)
        for src, dest in plan:
            if dest is None:
                # An identical copy already occupies the canonical path.
                src.unlink()
            else:
                dest.parent.mkdir(parents=True, exist_ok=True)
                src.rename(dest)
        old_dirs = [root / kind for kind in ("raw", "processed", "output", "snapshots")]
        old_dirs.extend(p for p in root.glob("trial_*") if re.fullmatch(r"trial_[0-9]+", p.name))
        for folder in old_dirs:
            if folder.is_dir():
                for child in sorted((p for p in folder.rglob("*") if p.is_dir()),
                                    key=lambda p: len(p.parts), reverse=True):
                    if not any(child.iterdir()):
                        child.rmdir()
                if not any(folder.iterdir()):
                    folder.rmdir()
    return pack_count, file_count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, default=Path("results"))
    parser.add_argument("--apply", action="store_true", help="Move files. Default is a dry run.")
    args = parser.parse_args()
    total_packs = total_files = 0
    manifests = sorted(args.results.resolve().glob("batch*/*/manifest.json"))
    manifests += sorted(args.results.resolve().glob("batch*/*/source/manifest.json"))
    for manifest in manifests:
        packs, files = migrate_run(manifest.parent, args.apply)
        total_packs += packs
        total_files += files
        if packs:
            print(f"{manifest.parent.relative_to(args.results.resolve())}: {packs} packs, {files} files")
    print(f"{'Applied' if args.apply else 'Planned'}: {total_packs} packs, {total_files} files")


if __name__ == "__main__":
    main()
