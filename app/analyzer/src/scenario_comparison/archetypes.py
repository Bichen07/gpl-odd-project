"""Reviewed archive identities for the first Phase E comparison."""

ARCHETYPE_ID = "case-study-2-3-cut-in/v1"
XOSC_SHA256 = "d684b0916d0ebff9cf480d6b85769d764d866c5e4cd7f2a4c42dd14e1c0ef502"
XODR_SHA256 = "4bbabd369b5c595c3e9fa82048fbd26cd7b2bd159d2857701582584b9a68de93"
ACTOR_ROLES = {"Ego": "ego", "Idling": "idling", "CuttingIn": "cutting_in"}

# Paths select candidates. Exact fingerprints and full trial joins establish identity.
ARCHIVES = {
    8: (3, "bdd797072ddad6e81439cae15a5da519622c162acecbe45fd77dc85a15a24ad8"),
    9: (2, "4be3288ae3ead91b110d994e606d6bc84158d9ca3f1f7a624ee6febb0a5b0565"),
}

NATIVE_UNITS = {"OncomingSpeed": "m/s", "OncomingStartDelay": "seconds"}
KPI = {"id": 1, "name": "collision", "unit": "boolean", "rule": "lessThan"}


def archetype():
    return {
        "schema_version": "scenario-archetype/v1",
        "id": ARCHETYPE_ID,
        "description": "Cut-in scenario template archived for Case Studies 2 and 3.",
        "scenario_template_sha256": XOSC_SHA256,
        "archived_map_sha256": XODR_SHA256,
        "actor_roles": ACTOR_ROLES,
        "actor_count": len(ACTOR_ROLES),
        "native_parameters": NATIVE_UNITS,
        "collision_kpi": KPI,
        "scope": "exploratory_native_boundary",
        "comparison_rules": [
            "Require the verified archive identity, native units and collision KPI.",
            "Deduplicate identical trial populations across alternative clusterings.",
            "Report disjoint speed or delay support explicitly. Keep native boundaries separate.",
        ],
    }
