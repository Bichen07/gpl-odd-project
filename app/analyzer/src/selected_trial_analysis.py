"""Build the evidence envelope for one selected replay trial."""

MARKER_LABELS = {"contact", "interaction", "motion", "contributor"}


def build_selected_trial_analysis(assessment, actors, motion_sha256):
    """Attach replay coverage and markers to the existing Analyzer facts."""
    coverage = {
        actor: {"start_s": samples[0][0], "end_s": samples[-1][0],
                "sample_count": len(samples)}
        for actor, samples in sorted(actors.items()) if samples
    }
    markers = []
    for fact in assessment["facts"]:
        time_s = fact.get("time_s")
        if fact["kind"] not in MARKER_LABELS or time_s is None:
            continue
        if not fact["actors"] or not all(
            actor in coverage and coverage[actor]["start_s"] <= time_s <= coverage[actor]["end_s"]
            for actor in fact["actors"]
        ):
            continue
        markers.append({
            "id": f"m-{fact['id']}", "fact_id": fact["id"],
            "time_s": time_s, "label": fact["label"],
        })
    contacts = [row for row in assessment["baseline"] if row["status"] == "verified"]
    return {
        "schema_version": "selected-trial-analysis/v1",
        "trial_id": assessment["trial"],
        "clock": {"unit": "s", "origin": "selected_replay", "motion_sha256": motion_sha256},
        "actor_coverage": coverage,
        "contact_status": "verified" if contacts else "unavailable",
        "verified_contacts": [
            {"fact_id": contact["evidence_id"], "sampled_time_s": contact["sampled_time_s"]}
            for contact in contacts
        ],
        "markers": sorted(markers, key=lambda marker: (marker["time_s"], marker["id"])),
        "facts": assessment["facts"],
        "missing": assessment["missing"],
    }
