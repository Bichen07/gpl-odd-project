"""Pairwise support decisions without a shared native boundary."""

from itertools import combinations

from .canonical_features import finite_number


FEATURES = {
    "oncoming_speed_mps": "no_common_speed_support",
    "oncoming_start_delay_s": "no_common_delay_support",
}


def compatibility_reasons(left, right):
    fields = ("archetype_id", "actor_count", "actor_roles", "native_parameter_units", "collision_kpi")
    for member in (left, right):
        if any(not member.get(field) for field in fields):
            return ["missing_comparison_metadata"]
        coverage = member.get("sampled_coverage", {})
        for feature in FEATURES:
            bounds = coverage.get(feature)
            if (not isinstance(bounds, (list, tuple)) or len(bounds) != 2
                    or not all(map(finite_number, bounds)) or bounds[0] > bounds[1]):
                return ["missing_or_invalid_coverage"]
        if member.get("population", {}).get("missing_verified_rows") != 0:
            return ["incomplete_verified_population"]

    checks = {
        "archetype_id": "archetype_mismatch",
        "actor_count": "actor_count_mismatch",
        "actor_roles": "actor_role_mismatch",
        "collision_kpi": "collision_kpi_mismatch",
    }
    reasons = [reason for field, reason in checks.items() if left[field] != right[field]]
    first, second = left["native_parameter_units"], right["native_parameter_units"]
    if first.keys() != second.keys():
        reasons.append("native_dimensions_mismatch")
    elif first != second:
        reasons.append("native_units_mismatch")
    return reasons


def comparison_summary(members):
    pairs = []
    for (left, _), (right, _) in combinations(members, 2):
        labels = [f"batch{member['batch_id']}/{member['run']}" for member in (left, right)]
        overlap = {}
        reasons = compatibility_reasons(left, right)
        if not reasons and left["cohort_sha256"] == right["cohort_sha256"]:
            reasons.append("duplicate_cohort")
        if not reasons:
            for feature, reason in FEATURES.items():
                first, second = left["sampled_coverage"][feature], right["sampled_coverage"][feature]
                start, end = max(first[0], second[0]), min(first[1], second[1])
                overlap[feature] = [start, end] if start < end else None
                if overlap[feature] is None:
                    reasons.append(reason)
        pairs.append({
            "members": labels,
            "status": "not_comparable" if reasons else "overlapping_ranges_only",
            "reasons": reasons,
            "common_sampled_ranges": overlap,
        })
    return {
        "schema_version": "cross-scenario-summary/v1",
        "scope": "exploratory_native_boundary",
        "members": [manifest for manifest, _ in members],
        "unique_cohorts": len({manifest["cohort_sha256"] for manifest, _ in members}),
        "pairs": pairs,
        "limitations": [
            "Native kNN boundaries remain scoped to their individual runs.",
            "Range overlap alone establishes neither comparable sampling density nor a matched evaluation population.",
            "Collision outcomes describe these archived trials.",
        ],
    }
