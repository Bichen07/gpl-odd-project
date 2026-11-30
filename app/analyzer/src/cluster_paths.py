"""Cluster pack path contract: raw / processed / output.

Writers always use the nested layout. Readers resolve nested first, then
legacy flat filenames under ``cluster_dir`` so older packs still open.
"""

from __future__ import annotations

from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
from typing import Iterator, Literal, Optional, TextIO, Union
from uuid import uuid4

Kind = Literal["raw", "processed", "output"]
_MEDOID_PACK = re.compile(r"trial([0-9]+(?:_[0-9]+)*)_medoid")
MEDOID_ANALYSIS_FILENAME = re.compile(r"trial[0-9]+(?:_[0-9]+)*_medoid_analysis\.yaml")


def medoid_analysis_filename(trial_id: Union[str, int]) -> str:
    trial = str(trial_id)
    if not re.fullmatch(r"[0-9]+(?:_[0-9]+)*", trial):
        raise ValueError(f"Invalid medoid trial ID: {trial}")
    return f"trial{trial}_medoid_analysis.yaml"

def trial_pack_dir(cluster_dir: Union[str, Path], trial_id: Union[str, int], *, medoid: bool = False) -> Path:
    trial = str(trial_id)
    if not re.fullmatch(r"[0-9]+(?:_[0-9]+)*", trial):
        raise ValueError(f"Invalid trial ID: {trial}")
    return Path(cluster_dir) / f"trial{trial}{'_medoid' if medoid else ''}"


def medoid_pack_dir(cluster_dir: Union[str, Path]) -> Path:
    """Resolve the active medoid pack and keep legacy archives readable."""
    root = Path(cluster_dir)
    match = re.fullmatch(r"cluster([0-9]+)", root.name)
    if not match or not root.is_dir():
        return root
    packs = [p for p in root.iterdir() if re.fullmatch(r"trial[0-9]+(?:_[0-9]+)*_medoid", p.name) and p.is_dir()]
    if not packs:
        return root
    try:
        manifest = json.loads((root.parent / "manifest.json").read_text(encoding="utf-8"))
        row = next(c for c in manifest["clusters"] if str(c["label"]) == match[1])
        expected = trial_pack_dir(root, row["trial_id"], medoid=True)
        if expected in packs:
            return expected
        return root
    except (OSError, ValueError, KeyError, TypeError, StopIteration):
        if len(packs) == 1:
            return packs[0]
        raise ValueError(f"Ambiguous medoid packs under {root}")


@contextmanager
def atomic_text_output(target: Path) -> Iterator[TextIO]:
    """Publish a completed artifact without exposing an incomplete document."""
    target = Path(target)
    pending = target.with_name(f".{target.name}.{uuid4().hex}.tmp")
    stream = pending.open("x", encoding="utf-8")
    try:
        with stream:
            yield stream
        os.replace(pending, target)
    finally:
        pending.unlink(missing_ok=True)


def run_source_dir(run_dir: Union[str, Path], *, for_write: bool = False) -> Path:
    """Resolve core artifacts at the run root, with legacy ``source/`` fallback."""
    root = Path(run_dir)
    nested = root / "source"
    if for_write:
        root.mkdir(parents=True, exist_ok=True)
        return root
    if nested.is_dir() and not (root / "manifest.json").is_file():
        return nested
    return root


def run_source_path(
    run_dir: Union[str, Path],
    *parts: str,
    for_write: bool = False,
) -> Path:
    """Resolve a core artifact at the run root or in legacy ``source/``."""
    root = Path(run_dir)
    direct = root / Path(*parts)
    if for_write:
        direct.parent.mkdir(parents=True, exist_ok=True)
        return direct
    legacy = root / "source" / Path(*parts)
    if direct.exists():
        return direct
    if legacy.exists():
        return legacy
    return direct


# Logical artifact name → (kind, relative filename under that kind dir)
_ARTIFACTS: dict[str, tuple[Kind, str]] = {
    "trajectory.csv": ("raw", "trajectory.csv"),
    "cluster.json": ("raw", "cluster.json"),
    "action.yaml": ("processed", "action.yaml"),
    "action_annotations.yaml": ("processed", "action_annotations.yaml"),
    "visibility.yaml": ("processed", "visibility.yaml"),
    "capability.yaml": ("processed", "capability.yaml"),
    "description.txt": ("processed", "description.txt"),
    "context.md": ("processed", "context.md"),
    "context_medoid.md": ("processed", "context_medoid.md"),
    "context_cluster.md": ("processed", "context_cluster.md"),
    "cluster_aggregate.json": ("processed", "cluster_aggregate.json"),
    "map_overview.jpg": ("processed", "map_overview.jpg"),
    "meta.yaml": ("processed", "meta.yaml"),
    "clip_time.json": ("processed", "clip_time.json"),
    "medoid_trial.yaml": ("output", "medoid_trial.yaml"),
    "medoid_analysis.yaml": ("output", "medoid_analysis.yaml"),
    "cluster_summary.yaml": ("output", "cluster_summary.yaml"),
}


def raw_dir(cluster_dir: Union[str, Path]) -> Path:
    return medoid_pack_dir(cluster_dir) / "raw"


def processed_dir(cluster_dir: Union[str, Path]) -> Path:
    return medoid_pack_dir(cluster_dir) / "processed"


def output_dir(cluster_dir: Union[str, Path]) -> Path:
    return medoid_pack_dir(cluster_dir) / "output"


def clear_pack_keep_output(pack_dir: Union[str, Path]) -> int:
    """Delete everything under *pack_dir* except ``output/`` (LLM cards).

    Dataset rebuilds rematerialize ``raw/``, ``processed/``, ``process/``,
    ``synced_bev/``, side trials, and ``pair.json`` — they must not wipe
    ``output/contrast.yaml`` / medoid YAMLs. Returns number of preserved files
    under ``output/`` (0 if none / missing).
    """
    import shutil

    root = Path(pack_dir)
    if not root.is_dir():
        root.mkdir(parents=True, exist_ok=True)
        (root / "output").mkdir(parents=True, exist_ok=True)
        return 0

    out = root / "output"
    preserved = 0
    if out.is_dir():
        preserved = sum(1 for p in out.rglob("*") if p.is_file())
    else:
        out.mkdir(parents=True, exist_ok=True)

    for child in list(root.iterdir()):
        if child.name == "output":
            continue
        if child.is_dir():
            shutil.rmtree(child, ignore_errors=True)
        else:
            try:
                child.unlink()
            except OSError:
                pass
    return preserved


def remove_pack_keep_output_archive(
    pack_dir: Union[str, Path],
    archive_root: Union[str, Path],
) -> bool:
    """Remove a stale pack but archive its ``output/`` if it has LLM files.

    Used when a pair falls outside the match caliper: deterministic sides go
    away, but prior ``contrast.yaml`` remains under
    ``archive_root/<pack_name>/``. Returns True if anything was archived.
    """
    import shutil

    root = Path(pack_dir)
    if not root.is_dir():
        return False
    out = root / "output"
    files = [p for p in out.rglob("*") if p.is_file()] if out.is_dir() else []
    archived = False
    if files:
        dest = Path(archive_root) / root.name
        dest.mkdir(parents=True, exist_ok=True)
        dest_out = dest / "output"
        if dest_out.exists():
            shutil.rmtree(dest_out, ignore_errors=True)
        shutil.copytree(out, dest_out)
        archived = True
    shutil.rmtree(root, ignore_errors=True)
    return archived


def highlight_trials_dir(cluster_dir: Union[str, Path]) -> Path:
    """Parent for outlier / trajectory-projection / IC-boundary trial packs."""
    return Path(cluster_dir) / "highlight_trials"


def snapshots_dir(cluster_dir: Union[str, Path]) -> Path:
    """Write target for BEV snapshots (always nested)."""
    return processed_dir(cluster_dir) / "snapshots"


def ensure_layout(cluster_dir: Union[str, Path]) -> None:
    """Create raw / processed / output (and snapshots) directories."""
    root = Path(cluster_dir)
    for d in (raw_dir(root), processed_dir(root), output_dir(root), snapshots_dir(root)):
        d.mkdir(parents=True, exist_ok=True)


def ensure_thin_parameter_space_side_layout(cluster_dir: Union[str, Path]) -> None:
    """Parameter-space pair side dirs: raw/ + processed/ only (no output/, no snapshots/).

    Synced dual-panel BEVs and the unified pair context live at the pack root
    (``parameter_space_pairs/cA-cB/{synced_bev,process,output}/``), not under each trial.
    """
    root = Path(cluster_dir)
    for d in (raw_dir(root), processed_dir(root)):
        d.mkdir(parents=True, exist_ok=True)


# Aux trial pack folder names under highlight_trials/
_HIGHLIGHT_KINDS = ("outlier_trials", "boundary_c", "param_boundary_c")


def highlight_subdir(
    cluster_dir: Union[str, Path],
    kind: str,
    *,
    target_cluster: Optional[Union[str, int]] = None,
) -> Path:
    """Write path for an aux highlight folder (always under highlight_trials/).

    Examples::

      highlight_subdir(c, "outlier_trials")
      → clusterN/highlight_trials/outlier_trials
      highlight_subdir(c, "boundary_c", target_cluster=1)
      → clusterN/highlight_trials/boundary_c1
      highlight_subdir(c, "param_boundary_c", target_cluster=2)
      → clusterN/highlight_trials/param_boundary_c2
    """
    root = Path(cluster_dir)
    if kind == "outlier_trials":
        name = "outlier_trials"
    elif kind in ("boundary_c", "param_boundary_c"):
        if target_cluster is None:
            raise ValueError(f"{kind} requires target_cluster")
        name = f"{kind}{target_cluster}"
    else:
        raise ValueError(f"Unknown highlight kind: {kind!r}")
    p = highlight_trials_dir(root) / name
    p.mkdir(parents=True, exist_ok=True)
    return p


def resolve_highlight_subdir(
    cluster_dir: Union[str, Path],
    folder_name: str,
    *,
    must_exist: bool = False,
) -> Optional[Path]:
    """Resolve ``outlier_trials`` / ``boundary_cM`` / ``param_boundary_cM``.

    Prefers ``highlight_trials/<name>``, then legacy ``cluster_dir/<name>``.
    """
    root = Path(cluster_dir)
    nested = highlight_trials_dir(root) / folder_name
    legacy = root / folder_name
    if nested.is_dir():
        return nested
    if legacy.is_dir():
        return legacy
    if must_exist:
        return None
    return nested


def migrate_highlight_trials(cluster_dir: Union[str, Path]) -> list[str]:
    """Move legacy flat aux folders into ``highlight_trials/``. Returns move notes."""
    import shutil
    import re

    root = Path(cluster_dir)
    ht = highlight_trials_dir(root)
    moved: list[str] = []
    pattern = re.compile(r"^(outlier_trials|boundary_c\d+|param_boundary_c\d+)$")
    for child in list(root.iterdir()) if root.is_dir() else []:
        if not child.is_dir() or not pattern.match(child.name):
            continue
        dest = ht / child.name
        if dest.resolve() == child.resolve():
            continue
        if dest.exists():
            continue  # already migrated / nested present
        ht.mkdir(parents=True, exist_ok=True)
        shutil.move(str(child), str(dest))
        moved.append(f"{child.name} -> highlight_trials/{child.name}")
    return moved


def write_path(cluster_dir: Union[str, Path], artifact: str, *, trial_id: Optional[str] = None) -> Path:
    """Return nested write path for a known artifact name (creates parent dirs)."""
    root = Path(cluster_dir)
    if artifact == "snapshots" or artifact == "snapshots/":
        p = snapshots_dir(root)
        p.mkdir(parents=True, exist_ok=True)
        return p
    if artifact not in _ARTIFACTS:
        raise KeyError(f"Unknown cluster artifact: {artifact!r}")
    kind, name = _ARTIFACTS[artifact]
    base = {"raw": raw_dir, "processed": processed_dir, "output": output_dir}[kind](root)
    if artifact == "medoid_trial.yaml":
        pack = _MEDOID_PACK.fullmatch(base.parent.name)
        if pack:
            if trial_id is not None and trial_id != pack[1]:
                raise ValueError("Medoid output does not match the trial pack")
            trial_id = pack[1]
        name = medoid_analysis_filename(trial_id or "")
    base.mkdir(parents=True, exist_ok=True)
    return base / name


def resolve_path(
    cluster_dir: Union[str, Path],
    artifact: str,
    *,
    must_exist: bool = False,
) -> Optional[Path]:
    """Resolve artifact: nested layout first, then legacy flat ``cluster_dir/name``.

    Returns ``None`` if ``must_exist`` and neither path exists.
    If ``must_exist`` is False, returns the preferred nested write path even if
    missing (callers that only read should pass ``must_exist=True``).
    """
    root = medoid_pack_dir(cluster_dir)
    if artifact == "medoid_trial.yaml":
        pack = _MEDOID_PACK.fullmatch(root.name)
        if pack:
            canonical = root / "output" / medoid_analysis_filename(pack[1])
            if canonical.is_file():
                return canonical
        else:
            # Archived pre-pack outputs retain their original cluster directory.
            matches = [p for p in (root / "output").glob("trial*_medoid_analysis.yaml")
                       if MEDOID_ANALYSIS_FILENAME.fullmatch(p.name) and p.is_file()]
            if len(matches) == 1:
                return matches[0]
    if artifact in ("snapshots", "snapshots/"):
        nested = snapshots_dir(root)
        legacy = root / "snapshots"
        if nested.is_dir():
            return nested
        if legacy.is_dir():
            return legacy
        return nested if not must_exist else None

    if artifact not in _ARTIFACTS:
        # Allow arbitrary relative names: try processed/, then flat.
        nested = processed_dir(root) / artifact
        flat = root / artifact
        if nested.is_file() or nested.is_dir():
            return nested
        if flat.is_file() or flat.is_dir():
            return flat
        return nested if not must_exist else None

    kind, name = _ARTIFACTS[artifact]
    nested = {"raw": raw_dir, "processed": processed_dir, "output": output_dir}[kind](
        root
    ) / name
    flat = root / name
    if nested.is_file() or nested.is_dir():
        return nested
    if flat.is_file() or flat.is_dir():
        return flat
    if must_exist:
        return None
    if artifact == "medoid_trial.yaml" and pack:
        return canonical
    return nested


def migrate_flat_to_nested(cluster_dir: Union[str, Path]) -> list[str]:
    """Move known flat artifacts into nested dirs. Returns list of moves ``src->dst``."""
    import shutil

    root = Path(cluster_dir)
    ensure_layout(root)
    moved: list[str] = []
    for artifact, (kind, name) in _ARTIFACTS.items():
        flat = root / name
        if not flat.is_file():
            continue
        if artifact == "medoid_trial.yaml" and not _MEDOID_PACK.fullmatch(medoid_pack_dir(root).name):
            dest = output_dir(root) / name
        else:
            dest = write_path(root, artifact)
        if flat.resolve() == dest.resolve():
            continue
        if dest.is_file():
            continue  # nested already present
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(flat), str(dest))
        moved.append(f"{flat.name} -> {kind}/{name}")

    flat_snaps = root / "snapshots"
    nested_snaps = snapshots_dir(root)
    if flat_snaps.is_dir() and flat_snaps.resolve() != nested_snaps.resolve():
        nested_snaps.mkdir(parents=True, exist_ok=True)
        for child in flat_snaps.iterdir():
            target = nested_snaps / child.name
            if not target.exists():
                shutil.move(str(child), str(target))
                moved.append(f"snapshots/{child.name} -> processed/snapshots/{child.name}")
        try:
            flat_snaps.rmdir()
        except OSError:
            pass
    return moved
