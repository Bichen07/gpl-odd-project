"""Deterministic, sampled comparison for archived collision cases."""
import csv
import hashlib
import io
import json
import math
import sys
from pathlib import Path

import conditional_analysis
from conditional_analysis import _overlap

METHOD = "constant-velocity-conflict-sampled-braking/v1"
DIMENSIONS = {"length": 4.5, "width": 1.8}
LIMITATIONS = [
    "Target availability is assumed. Historical detection and occlusion are unavailable.",
    "The reference sensor checks each frame independently and does not carry a track forward outside the envelope.",
    "Vehicle reference points and 4.5 × 1.8 m footprints are assumed box centers and sizes.",
    "Ego follows fixed-heading constant deceleration after response. Target follows archived motion.",
    "At 0 m/s² the model holds speed and heading. This can diverge from archived Ego motion.",
    "Overlap is tested only at sampled times through the original contact.",
    "Outcomes support conditional engineering investigation. Legal liability remains undetermined.",
]


def read_tracks(trajectory, ego_id, target_id):
    tracks = {actor: {} for actor in (ego_id, target_id)}
    for row in csv.DictReader(io.StringIO(trajectory)):
        actor = row.get("trackId") or row.get("track_id") or row.get("name")
        if actor not in tracks:
            continue
        timestamp, x, y, heading, speed = [float(row[key]) for key in ("time", "x", "y", "heading", "velocity")]
        if not all(map(math.isfinite, (timestamp, x, y, heading, speed))) or speed < 0 or timestamp in tracks[actor]:
            raise ValueError("Invalid or duplicate trajectory sample")
        tracks[actor][timestamp] = dict(x=x, y=y, heading=heading, velocity=speed, **DIMENSIONS)
    return tracks[ego_id], tracks[target_id]


def move(pose, distance):
    return {**pose, "x": pose["x"] + distance * math.cos(pose["heading"]),
            "y": pose["y"] + distance * math.sin(pose["heading"])}


def available(ego, target, settings):
    if settings["perception"] == "perfect":
        return True
    dx, dy = target["x"] - ego["x"], target["y"] - ego["y"]
    bearing = (math.degrees(math.atan2(dy, dx) - ego["heading"]) + 180) % 360 - 180
    return math.hypot(dx, dy) <= settings["range_m"] and abs(bearing) <= settings["fov_deg"] / 2


def predicts_conflict(ego, target):
    return any(_overlap(move(ego, ego["velocity"] * i / 10),
                        move(target, target["velocity"] * i / 10)) for i in range(21))


def evaluate(times, ego, target, collision, settings):
    result = dict(settings=settings, status="unavailable", first_available_s=None,
                  left_censored=False, conflict_trigger_s=None, requested_response_s=None,
                  modeled_response_s=None, sampled_overlap=None, first_sampled_overlap_s=None,
                  last_common_sample_s=times[-1] if times else None)
    if (len(times) < 2 or collision - times[-1] > 0.11 or
            any(b - a > 0.250000001 for a, b in zip(times, times[1:]))):
        return {**result, "reason": "Insufficient synchronized trajectory coverage."}
    eligible = [t for t in times if available(ego[t], target[t], settings)]
    if not eligible:
        return {**result, "reason": "Target never entered the assumed sensor envelope."}
    result["first_available_s"] = eligible[0]
    result["left_censored"] = eligible[0] == times[0] and settings["perception"] == "reference"
    trigger = next((t for t in eligible if predicts_conflict(ego[t], target[t])), None)
    result["conflict_trigger_s"] = trigger
    if trigger is None:
        return {**result, "reason": "The conflict rule did not trigger."}
    requested = round(trigger + settings["delay_s"], 9)
    result["requested_response_s"] = requested
    start = next((t for t in times if t >= requested), None)
    if start is None or start >= collision:
        return {**result, "reason": "No synchronized response sample before original contact."}
    result["modeled_response_s"] = start
    initial = ego[start]
    deceleration = settings["brake_mps2"]
    for t in times:
        pose = ego[t]
        if t >= start:
            elapsed = t - start
            moving = min(elapsed, initial["velocity"] / deceleration) if deceleration else elapsed
            pose = move(initial, initial["velocity"] * moving - 0.5 * deceleration * moving**2)
        if _overlap(pose, target[t]):
            result["first_sampled_overlap_s"] = t
            break
    result["sampled_overlap"] = result["first_sampled_overlap_s"] is not None
    result["status"] = "conditional"
    return result


def compare_tracks(ego, target, collision, configurations):
    times = sorted(ego.keys() & target.keys())
    horizon = collision if collision is not None else (times[-1] if times else 0)
    times = [t for t in times if t <= horizon]
    sides = [evaluate(times, ego, target, horizon, settings) for settings in configurations]
    first, second = configurations
    keys = ("perception", "fov_deg", "range_m", "delay_s", "brake_mps2")
    changed = [key for key in keys if first[key] != second[key] and
               (key not in ("fov_deg", "range_m") or "reference" in (first["perception"], second["perception"]))]
    return {
        "schema_version": "collision-comparison/v1", "method": METHOD,
        "method_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "overlap_algorithm_sha256": hashlib.sha256(Path(conditional_analysis.__file__).read_bytes()).hexdigest(),
        "collision_time_s": collision, "evaluation_end_s": horizon, "prediction_horizon_s": 2, "prediction_step_s": 0.1,
        "historical_detection": "unavailable", "occlusion": "unavailable",
        "vehicle_dimensions_m": {**DIMENSIONS, "status": "assumed"},
        "limitations": LIMITATIONS, "configurations": sides, "changed_inputs": changed,
    }


def compare(trajectory, collision, actors, configurations):
    if not math.isfinite(collision) or collision < 0:
        raise ValueError("Invalid original collision time")
    return compare_tracks(*read_tracks(trajectory, *actors), collision, configurations)


def compare_replay(replay, configurations):
    """Use only displayed replay poses, deriving speed from a preceding sample."""
    def track(rows):
        poses = {}
        for (previous_t, px, py, _), (t, x, y, yaw) in zip(rows, rows[1:]):
            delta = t - previous_t
            if delta < 0.001 or delta > 0.250000001:
                continue
            poses[t] = dict(x=x, y=y, heading=yaw, velocity=math.hypot(x - px, y - py) / delta, **DIMENSIONS)
        return poses

    ego, target = map(track, replay["samples"])
    # Include the first synchronized frame in the archived-motion overlap check.
    # It remains excluded from prediction because there is no preceding speed sample.
    def geometry(rows):
        return {t: dict(x=x, y=y, heading=yaw, **DIMENSIONS) for t, x, y, yaw in rows}

    known_ego, known_target = map(geometry, replay["samples"])
    common = sorted(known_ego.keys() & known_target.keys())
    contact = next((t for t in common
                    if _overlap(known_ego[t], known_target[t])), None)
    result = compare_tracks(ego, target, contact, configurations)
    result["replay_overlap_coverage"] = ("sampled" if len(common) >= 3 and
        all(b - a <= 0.250000001 for a, b in zip(common, common[1:])) else "incomplete")
    result["method"] = METHOD + "+replayer-poses/v1"
    result["limitations"] = [
        "The source is the selected Replayer pose samples. Speed is derived from the preceding pose.",
        "The archived-motion overlap check uses assumed footprints and sampled poses.",
        *LIMITATIONS,
    ]
    return result


if __name__ == "__main__":
    request = json.load(sys.stdin)
    result = compare_replay(**request) if "replay" in request else compare(**request)
    print(json.dumps(result, allow_nan=False))
