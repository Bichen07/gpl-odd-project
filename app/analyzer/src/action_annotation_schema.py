"""Validation contract for evidence-first Replayer annotations.

Annotations are derived from ``action.yaml``. They are not LLM captions and may
only describe the structured event that produced them.
"""
from __future__ import annotations

import re
from typing import Any, Dict

SCHEMA_VERSION = "action-annotations/v1"
ALLOWED_STATUSES = {"recorded", "derived", "configured", "assumed", "unavailable"}
ALLOWED_VERBS = {
    "accelerating",
    "decelerating",
    "changing_lane_left",
    "changing_lane_right",
    "turning_left",
    "turning_right",
    "stopped",
    "collision",
    "conflict",
}
_PROHIBITED = re.compile(r"\b(at\s+fault|liable|liability|responsible|certified|safe|detected)\b", re.I)


def validate_action_annotations(document: Dict[str, Any]) -> Dict[str, Any]:
    if document.get("schema_version") != SCHEMA_VERSION:
        raise ValueError("unsupported action annotation schema")
    if not str(document.get("trial_id") or ""):
        raise ValueError("trial_id is required")
    annotations = document.get("annotations")
    if not isinstance(annotations, list):
        raise ValueError("annotations must be a list")
    seen = set()
    for item in annotations:
        if not isinstance(item, dict):
            raise ValueError("annotation must be an object")
        identifier = str(item.get("id") or "")
        if not identifier or identifier in seen:
            raise ValueError("annotation id must be unique")
        seen.add(identifier)
        actor = item.get("actor") or {}
        if not str(actor.get("name") or "") or actor.get("track_id") is None:
            raise ValueError("annotation actor requires name and track_id")
        if item.get("verb") not in ALLOWED_VERBS:
            raise ValueError("unsupported annotation verb")
        start, end = item.get("start_time"), item.get("end_time")
        if not isinstance(start, (int, float)) or not isinstance(end, (int, float)) or end < start:
            raise ValueError("annotation requires ordered numeric time bounds")
        short_label = str(item.get("short_label") or "")
        if not short_label or _PROHIBITED.search(short_label):
            raise ValueError("annotation label is empty or contains a prohibited claim")
        evidence = item.get("evidence") or {}
        if evidence.get("status") not in ALLOWED_STATUSES:
            raise ValueError("annotation evidence has unsupported status")
        if not str(evidence.get("source") or "") or not str(evidence.get("method") or ""):
            raise ValueError("annotation evidence requires source and method")
        for measurement in item.get("measurements") or []:
            if not isinstance(measurement, dict) or not str(measurement.get("key") or ""):
                raise ValueError("invalid annotation measurement")
            if not isinstance(measurement.get("value"), (int, float)):
                raise ValueError("annotation measurement must be numeric")
            if not str(measurement.get("unit") or ""):
                raise ValueError("annotation measurement requires unit")
            if measurement.get("status") not in ALLOWED_STATUSES:
                raise ValueError("annotation measurement has unsupported status")
    return document
