import copy

import pytest

from scenario_comparison.archetypes import ACTOR_ROLES, ARCHETYPE_ID, KPI, NATIVE_UNITS
from scenario_comparison.canonical_features import archive_features, verify_export
from scenario_comparison.manifest import field_provenance
from scenario_comparison.summary import comparison_summary


@pytest.fixture
def archive():
    return {"42": {
        "id": 42,
        "batch": {"scenario": {"parameters": [
            {"id": "speed", "name": "OncomingSpeed", "unit": "m/s"},
            {"id": "delay", "name": "OncomingStartDelay", "unit": "seconds"},
        ]}},
        "parameters": [{"parameterId": "speed", "value": 3.5}, {"parameterId": "delay", "value": 4}],
        "testObjectives": {"criticalityMetrics": [{"keyPerformanceIndicator": KPI, "passed": False, "value": 1}]},
    }}


def test_archive_export_join_preserves_values_and_requires_same_identity(archive):
    source = archive_features(archive)
    export = {"n_trials": 1, "trials": [{
        "trial_id": "42", "parameters": {"OncomingSpeed": 3.5, "OncomingStartDelay": 4}, "passed": False,
    }]}
    assert verify_export(export, source)[0].collision is True
    changed = copy.deepcopy(export)
    changed["trials"][0]["parameters"]["OncomingSpeed"] = 3.51
    with pytest.raises(ValueError, match="differ from the archive"):
        verify_export(changed, source)
    changed = copy.deepcopy(export)
    changed["trials"][0]["passed"] = 0
    with pytest.raises(ValueError, match="differ from the archive"):
        verify_export(changed, source)
    changed = copy.deepcopy(export)
    changed["trials"][0]["trial_id"] = "43"
    with pytest.raises(ValueError, match="Unmatched"):
        verify_export(changed, source)


def test_invalid_units_or_missing_collision_outcome_are_rejected(archive):
    changed = copy.deepcopy(archive)
    changed["42"]["batch"]["scenario"]["parameters"][1]["unit"] = "m"
    with pytest.raises(ValueError, match="names or units"):
        archive_features(changed)
    changed = copy.deepcopy(archive)
    changed["42"]["testObjectives"]["criticalityMetrics"][0]["passed"] = None
    with pytest.raises(ValueError, match="collision outcome"):
        archive_features(changed)


def member(batch, run, cohort, speed):
    return ({
        "batch_id": batch, "run": run, "cohort_sha256": cohort,
        "archetype_id": ARCHETYPE_ID, "actor_count": len(ACTOR_ROLES), "actor_roles": ACTOR_ROLES,
        "native_parameter_units": NATIVE_UNITS, "collision_kpi": KPI,
        "population": {"missing_verified_rows": 0},
        "sampled_coverage": {"oncoming_speed_mps": speed, "oncoming_start_delay_s": [3, 5]},
    }, [])


def test_scope_reasons_distinguish_duplicate_disjoint_and_range_overlap():
    result = comparison_summary([
        member(8, "one", "same", [2, 4]), member(8, "two", "same", [2, 4]),
        member(9, "three", "different", [7, 14]), member(10, "fixture", "third", [3, 5]),
    ])
    assert result["unique_cohorts"] == 3
    duplicate, disjoint, overlapping, *_ = result["pairs"]
    assert duplicate["reasons"] == ["duplicate_cohort"]
    assert disjoint["reasons"] == ["no_common_speed_support"]
    assert disjoint["common_sampled_ranges"]["oncoming_speed_mps"] is None
    assert overlapping["status"] == "overlapping_ranges_only"
    assert overlapping["common_sampled_ranges"]["oncoming_speed_mps"] == [3, 4]


@pytest.mark.parametrize(("changed", "reason"), [
    ({"archetype_id": "held-out-template/v1"}, "archetype_mismatch"),
    ({"actor_count": 4}, "actor_count_mismatch"),
    ({"actor_roles": {**ACTOR_ROLES, "CuttingIn": "yielding"}}, "actor_role_mismatch"),
    ({"native_parameter_units": {**NATIVE_UNITS, "SecondActorSpeed": "m/s"}}, "native_dimensions_mismatch"),
    ({"native_parameter_units": {**NATIVE_UNITS, "OncomingStartDelay": "m"}}, "native_units_mismatch"),
    ({"collision_kpi": {**KPI, "rule": "greaterThan"}}, "collision_kpi_mismatch"),
    ({"collision_kpi": None}, "missing_comparison_metadata"),
    ({"sampled_coverage": {}}, "missing_or_invalid_coverage"),
    ({"population": {"missing_verified_rows": 1}}, "incomplete_verified_population"),
])
def test_incompatible_members_never_report_shared_ranges(changed, reason):
    left = member(8, "one", "left", [2, 4])
    right = member(9, "two", "right", [3, 5])
    right[0].update(changed)
    pair, = comparison_summary([left, right])["pairs"]
    assert pair["status"] == "not_comparable"
    assert reason in pair["reasons"]
    assert pair["common_sampled_ranges"] == {}


def test_field_provenance_marks_recorded_and_derived_values_with_source_hashes():
    provenance = field_provenance({
        "archive": {"path": "archive.zip", "sha256": "a" * 64},
        "scenario_template": {"path": "scenario.xosc", "sha256": "b" * 64},
        "native_all_trials": {"path": "all_trials.json", "sha256": "c" * 64},
    })
    assert provenance["OncomingSpeed"]["status"] == "recorded"
    assert provenance["collision"]["status"] == "recorded"
    assert provenance["sampled_coverage"]["status"] == "derived"
    assert provenance["actor_roles"]["status"] == "configured"
    assert all(len(value["source_sha256"]) == 64 for value in provenance.values())
