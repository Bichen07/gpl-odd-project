from __future__ import annotations

from hashlib import sha256
import json

import pytest

from run_identity import RunDestinationError, lock_run_destination, run_destination, verify_run_destination


CLUSTERING = {"scores": {"silhouetteScore": 0.803211}, "data": {"8026": {"label": "0"}}, "trialOrder": [8026]}
MEDOID = {"cluster_label": "0", "batch_id": 8, "trial_id": "8026", "trial_index": 151, "size": 3}


def test_variant_stays_isolated_on_rebuild(tmp_path):
    name = "3_cluster_s=0.8032"
    assert run_destination(tmp_path, "batch8", name) == tmp_path / "batch8" / name
    variant = run_destination(tmp_path, "batch8", name, variant="alternative")
    assert variant == tmp_path / "variants" / "batch8" / "alternative" / name
    assert run_destination(tmp_path, "batch8", name, reference=variant) == variant
    with pytest.raises(RunDestinationError, match="different batch"):
        run_destination(tmp_path, "batch9", name, reference=variant)
    with pytest.raises(RunDestinationError, match="simple name"):
        run_destination(tmp_path, "batch8", name, variant="../escape")


def verify(run_dir, *, clustering=CLUSTERING, medoids=None, batch_id=8):
    verify_run_destination(
        run_dir, batch_id=batch_id, clustering=clustering,
        medoids=medoids if medoids is not None else [MEDOID],
    )


def test_rebuild_matches_existing_legacy_snapshot_and_medoid(tmp_path):
    run = tmp_path / "3_cluster_s=0.8032"
    verify(run)
    legacy = run / "source"
    snapshot = legacy / "clustering" / "selectedClusteringResult.json"
    snapshot.parent.mkdir(parents=True)
    snapshot.write_text(json.dumps(CLUSTERING), encoding="utf-8")
    indexed = {key: value for key, value in MEDOID.items() if key != "cluster_label"}
    (legacy / "manifest.json").write_text(json.dumps({"batch_id": "8", "clusters": [{"label": "0", **indexed}]}))
    verify(run)

    different = {**CLUSTERING, "scores": {"silhouetteScore": 0.803219}}
    assert f"{CLUSTERING['scores']['silhouetteScore']:.4f}" == f"{different['scores']['silhouetteScore']:.4f}"
    with pytest.raises(RunDestinationError, match="clustering snapshot"):
        verify(run, clustering=different)
    with pytest.raises(RunDestinationError, match="trajectory mapping"):
        verify(run, medoids=[{**MEDOID, "trial_index": 152}])
    with pytest.raises(RunDestinationError, match="different batch"):
        verify(run, batch_id=9)
    assert json.loads(snapshot.read_text()) == CLUSTERING


def test_refuses_unindexed_outputs_and_preserves_separate_destination(tmp_path):
    run = tmp_path / "batch8" / "3_cluster_s=0.8032"
    old_output = run / "cluster0" / "output" / "medoid_trial.yaml"
    old_output.parent.mkdir(parents=True)
    old_output.write_text("existing")
    with pytest.raises(RunDestinationError, match="outputs without a readable identity"):
        verify(run)
    snapshot = run / "clustering" / "selectedClusteringResult.json"
    snapshot.parent.mkdir()
    snapshot.write_text(json.dumps(CLUSTERING))
    with pytest.raises(RunDestinationError, match="outputs without a medoid manifest"):
        verify(run)
    verify(tmp_path / "variants" / "batch8" / "alternative" / run.name)
    assert old_output.read_text() == "existing"


def test_releases_destination_lock_after_success_and_failure(tmp_path):
    run = tmp_path / "3_cluster_s=0.8032"
    with pytest.raises(RuntimeError):
        with lock_run_destination(run):
            with pytest.raises(RunDestinationError, match="Another build"):
                with lock_run_destination(run):
                    pytest.fail("concurrent writer acquired the destination")
            raise RuntimeError("build failed")
    with lock_run_destination(run):
        verify(run)


def test_published_snapshot_fingerprint_blocks_modified_bytes(tmp_path):
    snapshot = tmp_path / "clustering" / "selectedClusteringResult.json"
    snapshot.parent.mkdir()
    snapshot.write_text(json.dumps(CLUSTERING))
    indexed = {key: value for key, value in MEDOID.items() if key != "cluster_label"}
    (tmp_path / "manifest.json").write_text(json.dumps({
        "batch_id": 8,
        "clusters": [{"label": "0", **indexed}],
        "clustering_snapshot": {
            "path": snapshot.relative_to(tmp_path).as_posix(),
            "sha256": sha256(snapshot.read_bytes()).hexdigest(),
        },
    }))
    verify(tmp_path)
    snapshot.write_text(json.dumps(CLUSTERING, indent=2))
    with pytest.raises(RunDestinationError, match="fingerprint"):
        verify(tmp_path)
