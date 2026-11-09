"""Source provenance for the approved Case Study 2/3 archive cohorts."""

import hashlib
from io import BytesIO
import json
from pathlib import Path
from xml.etree import ElementTree
import zipfile

from .archetypes import ACTOR_ROLES, ARCHETYPE_ID, ARCHIVES, KPI, NATIVE_UNITS, XODR_SHA256, XOSC_SHA256
from .canonical_features import archive_features, verify_export


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def canonical_hash(value):
    return sha256_bytes(json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode())


def checked_bytes(path, digest):
    data = path.read_bytes()
    if sha256_bytes(data) != digest:
        raise ValueError(f"Source fingerprint mismatch: {path.name}")
    return data


def load_archive(repo, batch_id):
    if batch_id not in ARCHIVES:
        raise ValueError(f"Batch {batch_id} is outside the approved archetype.")
    case, archive_digest = ARCHIVES[batch_id]
    root = repo / "data" / "paper_casestudies" / f"case{case}"
    template = root / "scenario3.xosc"
    map_file = root / "hct_6-1.xodr"
    archive = root / f"casestudy{case}.zip"
    scenario = ElementTree.fromstring(checked_bytes(template, XOSC_SHA256))
    checked_bytes(map_file, XODR_SHA256)
    names = [entity.get("name") for entity in scenario.findall("./Entities/ScenarioObject")]
    if sorted(names) != sorted(ACTOR_ROLES):
        raise ValueError("Unexpected actor declarations for the archived scenario template.")
    archive_bytes = checked_bytes(archive, archive_digest)
    with zipfile.ZipFile(BytesIO(archive_bytes)) as zipped:
        entries = [entry for entry in zipped.infolist() if entry.filename.endswith(".json")]
        if len(entries) != 1 or entries[0].file_size > 128 * 1024 * 1024:
            raise ValueError("Unexpected approved archive contents.")
        with zipped.open(entries[0]) as file:
            trials = archive_features(json.load(file)["ITRI"]["trials"])
    return trials, {
        "case_study": case,
        "archive": {"path": archive.relative_to(repo).as_posix(), "sha256": archive_digest},
        "scenario_template": {"path": template.relative_to(repo).as_posix(), "sha256": XOSC_SHA256},
        "archived_map": {"path": map_file.relative_to(repo).as_posix(), "sha256": XODR_SHA256,
                         "status": "archived_pairing",
                         "template_runtime_reference": scenario.find("./RoadNetwork/LogicFile").get("filepath")},
    }


def field_provenance(sources):
    archive_source = sources["archive"]
    export_source = sources["native_all_trials"]
    return {
        "actor_roles": {"status": "configured", "source_path": sources["scenario_template"]["path"],
                        "source_sha256": sources["scenario_template"]["sha256"]},
        "OncomingSpeed": {"status": "recorded", "unit": NATIVE_UNITS["OncomingSpeed"],
                           "source_path": archive_source["path"], "source_sha256": archive_source["sha256"]},
        "OncomingStartDelay": {"status": "recorded", "unit": NATIVE_UNITS["OncomingStartDelay"],
                                "source_path": archive_source["path"], "source_sha256": archive_source["sha256"]},
        "collision": {"status": "recorded", "unit": KPI["unit"],
                      "source_path": archive_source["path"], "source_sha256": archive_source["sha256"],
                      "rationale": "Archived KPI outcome was joined and matched to the native all-trials export."},
        "population": {"status": "recorded", "source_path": export_source["path"],
                       "source_sha256": export_source["sha256"]},
        "sampled_coverage": {"status": "derived", "method": "min_max_of_verified_trial_rows",
                              "source_path": export_source["path"], "source_sha256": export_source["sha256"]},
    }


def build_manifest(repo: Path, run: Path, batch_id: int, archive, run_manifest: Path, export: Path, boundary: Path):
    source_features, sources = archive
    paths = {"analyzer_manifest": run_manifest, "native_all_trials": export, "native_boundary": boundary}
    documents = {}
    for name, file in paths.items():
        if not file.resolve().is_relative_to(run.resolve()):
            raise ValueError("Run artifact escapes its run directory.")
        raw = file.read_bytes()
        documents[name] = json.loads(raw)
        sources = {**sources, name: {"path": file.relative_to(repo).as_posix(), "sha256": sha256_bytes(raw)}}
    for name, document in documents.items():
        if (document.get("batch_id") != batch_id or document.get("ego_name", "ITRI") != "ITRI" or
                (name != "analyzer_manifest" and document.get("folder") != run.name)):
            raise ValueError(f"Run identity mismatch: {name}")
    native = documents["native_boundary"]
    if not isinstance(native.get("kpi"), dict) or any(native["kpi"].get(key) != value for key, value in KPI.items()):
        raise ValueError("Native boundary KPI differs from the approved archive KPI.")
    rows = verify_export(documents["native_all_trials"], source_features)
    return {
        "schema_version": "scenario-manifest/v1",
        "batch_id": batch_id, "ego_name": "ITRI", "run": run.name,
        "run_id": documents["analyzer_manifest"].get("run_id"),
        "archetype_id": ARCHETYPE_ID,
        "actor_roles": ACTOR_ROLES,
        "actor_count": len(ACTOR_ROLES),
        "native_parameter_units": NATIVE_UNITS,
        "collision_kpi": KPI,
        "field_provenance": field_provenance(sources),
        "cohort_sha256": canonical_hash([batch_id, "ITRI", rows]),
        "sources": sources,
        "topology": {"status": "unavailable"},
        "runtime_map": {"status": "unavailable"},
        "simulator_and_vehicle_configuration": {"status": "unavailable"},
        "native_boundary": {"scope": "exploratory_native_boundary", "kNN": native.get("kNN"), "metric": native.get("distance_note")},
        "population": {"n_trials": len(rows), "n_collision": sum(row.collision for row in rows), "missing_verified_rows": 0,
                      "status": "recorded", "collision_count_status": "derived"},
        "sampled_coverage": {
            "oncoming_speed_mps": [min(r.oncoming_speed_mps for r in rows), max(r.oncoming_speed_mps for r in rows)],
            "oncoming_start_delay_s": [min(r.oncoming_start_delay_s for r in rows), max(r.oncoming_start_delay_s for r in rows)],
        },
    }, rows
