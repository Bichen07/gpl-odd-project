import hashlib
import json

import pytest

from llm_pipeline.paths import read_clustering_snapshot
from llm_pipeline.odd_export import export_run_dir, load_selected_clustering_result, parse_run_dir
from llm_pipeline.split_analysis import _assignments_from_run


def test_indexed_clustering_snapshot_rejects_changed_or_missing_bytes(tmp_path):
    relative = "source/clustering/selectedClusteringResult.json"
    snapshot = tmp_path / relative
    snapshot.parent.mkdir(parents=True)
    doc = {"data": {"8026": {"label": 0}}}
    data = json.dumps(doc).encode()
    snapshot.write_bytes(data)
    assert read_clustering_snapshot(tmp_path) == doc
    assert load_selected_clustering_result(tmp_path) == doc
    assert _assignments_from_run(tmp_path) == doc["data"]
    (tmp_path / "source/manifest.json").write_text(json.dumps({
        "clustering_snapshot": {"path": relative, "sha256": hashlib.sha256(data).hexdigest()},
    }))
    assert read_clustering_snapshot(tmp_path) == doc
    snapshot.write_bytes(data + b"\n")
    with pytest.raises(ValueError, match="fingerprint"):
        read_clustering_snapshot(tmp_path)
    for reader in (load_selected_clustering_result, _assignments_from_run):
        with pytest.raises(ValueError, match="fingerprint"):
            reader(tmp_path)
    snapshot.unlink()
    with pytest.raises(ValueError, match="missing"):
        read_clustering_snapshot(tmp_path)


def test_boundary_export_refuses_ego_mismatch_before_loading_inputs(tmp_path):
    run = tmp_path / "batch7_ITRILatest" / "3_cluster_s=0.7395"
    run.mkdir(parents=True)
    assert parse_run_dir(run) == (7, 3, run.name)
    with pytest.raises(ValueError, match="does not match the run Ego"):
        export_run_dir(run, ego_name="ITRI")
    (run / "manifest.json").write_text(json.dumps({"batch_id": 7, "ego_name": "ITRI"}))
    with pytest.raises(ValueError, match="manifest does not match"):
        export_run_dir(run)
    assert not (run / "odd").exists()
