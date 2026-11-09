"""Protect an Analyzer result directory from an incompatible dataset rebuild."""
from __future__ import annotations

from contextlib import contextmanager
import fcntl
from hashlib import sha256
import json
from pathlib import Path
import re

from cluster_paths import run_source_path


class RunDestinationError(ValueError):
    pass


def run_destination(results_dir: Path, batch_label: str, run_name: str, *, variant=None, reference=None):
    variants_root = results_dir / "variants"
    if variant is None and reference is not None:
        try:
            parts = reference.resolve().relative_to(variants_root.resolve()).parts
        except ValueError:
            pass
        else:
            if len(parts) != 3 or parts[0] != batch_label:
                raise RunDestinationError("Reference variant belongs to a different batch or has an invalid path.")
            variant = parts[1]
    if variant is None:
        return results_dir / batch_label / run_name
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}", variant):
        raise RunDestinationError("--output-variant must be a simple name of up to 64 characters.")
    return variants_root / batch_label / variant / run_name


@contextmanager
def lock_run_destination(run_dir: Path):
    """Serialize full dataset builds targeting the same output on this host."""
    lock_dir = run_dir.parent / ".run-locks"
    lock_dir.mkdir(parents=True, exist_ok=True)
    with (lock_dir / f"{run_dir.name}.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise RunDestinationError(f"Another build is writing {run_dir}.") from exc
        yield


def _medoid_identity(medoids, label_key):
    fields = (label_key, "batch_id", "trial_id", "trial_index")
    return sorted(
        (*map(str, (row[key] for key in fields)), str(row.get("size", 1)))
        for row in medoids
    )


def verify_run_destination(run_dir: Path, *, batch_id, clustering, medoids):
    """Allow a rebuild only when existing metadata identifies the same run inputs."""
    if run_dir.is_symlink():
        raise RunDestinationError(f"{run_dir} is a symbolic link.")
    if not run_dir.exists() or (run_dir.is_dir() and not any(run_dir.iterdir())):
        return

    snapshot = run_source_path(run_dir, "clustering", "selectedClusteringResult.json")
    manifest = run_source_path(run_dir, "manifest.json")
    if not snapshot.is_file() and not manifest.is_file():
        raise RunDestinationError(f"{run_dir} has outputs without a readable identity.")

    try:
        snapshot_bytes = None
        if snapshot.exists() or clustering is not None:
            if snapshot.is_file():
                snapshot_bytes = snapshot.read_bytes()
            if snapshot_bytes is None or json.loads(snapshot_bytes) != clustering:
                raise RunDestinationError(f"{run_dir} has a different or missing clustering snapshot.")
        if manifest.exists():
            previous = json.loads(manifest.read_text(encoding="utf-8"))
            index = previous.get("clustering_snapshot")
            if index is not None and (
                snapshot_bytes is None or index.get("path") != snapshot.relative_to(run_dir).as_posix()
                or index.get("sha256") != sha256(snapshot_bytes).hexdigest()
            ):
                raise RunDestinationError(f"{run_dir} has an invalid clustering snapshot fingerprint.")
            old_batch = previous.get("batch_id")
            if old_batch is not None and str(old_batch) != str(batch_id):
                raise RunDestinationError(f"{run_dir} belongs to a different batch.")
            if _medoid_identity(previous["clusters"], "label") != _medoid_identity(medoids, "cluster_label"):
                raise RunDestinationError(f"{run_dir} has a different medoid selection or trajectory mapping.")
        elif any(path.is_file() for path in run_dir.glob("**/output/**/*")):
            raise RunDestinationError(f"{run_dir} has prior model outputs without a medoid manifest.")
    except RunDestinationError:
        raise
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        raise RunDestinationError(f"Could not verify the existing run identity at {run_dir}.") from exc
