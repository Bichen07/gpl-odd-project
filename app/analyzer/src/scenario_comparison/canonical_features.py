"""Validate the approved archive-to-export join and materialize canonical rows."""

import math
from typing import NamedTuple

from .archetypes import KPI, NATIVE_UNITS


class TrialFeature(NamedTuple):
    trial_id: str
    oncoming_speed_mps: float
    oncoming_start_delay_s: float
    collision: bool


def finite_number(value):
    return type(value) in (int, float) and math.isfinite(value)


def archive_features(trials):
    features = {}
    for trial_id, trial in trials.items():
        if str(trial["id"]) != trial_id:
            raise ValueError(f"Archive trial ID mismatch: {trial_id}")
        declarations = trial["batch"]["scenario"]["parameters"]
        if len(declarations) != len(NATIVE_UNITS) or {p["name"]: p["unit"] for p in declarations} != NATIVE_UNITS:
            raise ValueError(f"Native parameter names or units mismatch: {trial_id}")
        names_by_id = {str(p["id"]): p["name"] for p in declarations}
        parameters = trial["parameters"]
        values = {names_by_id.get(str(p["parameterId"])): p["value"] for p in parameters}
        if len(parameters) != len(NATIVE_UNITS) or values.keys() != NATIVE_UNITS.keys() or not all(map(finite_number, values.values())):
            raise ValueError(f"Missing or invalid archive parameters: {trial_id}")
        metrics = [m for m in trial["testObjectives"]["criticalityMetrics"]
                   if m["keyPerformanceIndicator"]["name"] == KPI["name"]]
        if len(metrics) != 1 or any(metrics[0]["keyPerformanceIndicator"].get(k) != v for k, v in KPI.items()):
            raise ValueError(f"Collision KPI identity mismatch: {trial_id}")
        metric = metrics[0]
        if type(metric.get("passed")) is not bool or type(metric.get("value")) not in (int, bool) or metric["value"] != int(not metric["passed"]):
            raise ValueError(f"Missing or inconsistent collision outcome: {trial_id}")
        features[trial_id] = TrialFeature(trial_id, values["OncomingSpeed"], values["OncomingStartDelay"], bool(metric["value"]))
    if not features:
        raise ValueError("The source archive has no trials.")
    return features


def verify_export(document, source_features):
    trials = document["trials"]
    if document["n_trials"] != len(trials) or len(trials) != len(source_features):
        raise ValueError("Export population size differs from the archive.")
    seen = set()
    for row in trials:
        trial_id = str(row["trial_id"])
        source = source_features.get(trial_id)
        if source is None or trial_id in seen:
            raise ValueError(f"Unmatched or duplicate exported trial ID: {trial_id}")
        values = row["parameters"]
        if (values.keys() != NATIVE_UNITS.keys() or not all(map(finite_number, values.values())) or
                values["OncomingSpeed"] != source.oncoming_speed_mps or
                values["OncomingStartDelay"] != source.oncoming_start_delay_s or row.get("passed") is not (not source.collision)):
            raise ValueError(f"Export values or collision outcome differ from the archive: {trial_id}")
        seen.add(trial_id)
    return [source_features[trial_id] for trial_id in sorted(seen)]
