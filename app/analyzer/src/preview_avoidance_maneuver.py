"""Replay one requested maneuver against the existing generator's traffic evidence."""

import hashlib
import json
import math
import sys

import avoidability_cache
import generate_avoidability as replay


def number(spec, key, low, high):
    value = spec.get(key)
    if type(value) not in (int, float) or not low <= value <= high:
        raise replay.Unsupported(f"{key} must be between {low:g} and {high:g}.")
    return float(value)


def speed_alternative(item):
    label = str(item.get("label") or "")
    identity = str(item.get("id") or "")
    if identity in {"left", "right", "stop"} or identity.startswith("program-") or label.lower().startswith("shift"):
        return False
    offset = (item.get("parameters") or {}).get("leftOffsetTargetM")
    return not isinstance(offset, (int, float)) or offset == 0


def try_maneuver(request):
    spec = request.get("maneuver")
    labels = {"brake": "Brake", "accelerate": "Accelerate"}
    action = spec.get("action") if isinstance(spec, dict) else None
    if not isinstance(action, str) or action not in labels:
        raise replay.Unsupported("Choose brake or accelerate. This check stays on the recorded route.")
    requested = number(spec, "startTime", 0, 60)
    rate = number(spec, "rate", 0.2, 5 if action == "brake" else 2)
    target = number(spec, "targetSpeed", 0.1, 15) if action == "accelerate" else 0

    # Use the same archive, input fingerprint and automatic traffic continuation.
    prepared = replay.generate(request)
    fingerprint = next(prepared)
    base = None
    if replay.CACHE.is_file():
        # Let the existing loader interpret cache versions and payloads.
        saved = avoidability_cache.run(dict(request, mode="load")).get("replay")
        if saved and saved.get("evidenceFingerprint") == fingerprint:
            base = saved
    if base is None:
        base = next(prepared)
    original = base["original"]["Ego"]
    traffic = base["traffic"]
    times = [frame[0] for frame in next(iter(traffic.values()))]
    index = next((i for i, frame in enumerate(original) if frame[0] >= requested), None)
    if index is None or original[index][0] >= base["impactTime"]:
        raise replay.Unsupported("Choose a start time with a recorded sample before the original impact.")
    start = original[index]
    earliest = float(base.get("scriptedTrafficEarliest") or 0)
    if start[0] < earliest:
        raise replay.Unsupported(
            f"The other vehicles' script commits at {earliest:.2f} s, when Ego reaches the storyboard trigger. "
            "Choose a start at or after that time. An earlier change would make their recorded motion the wrong traffic."
        )
    if action == "accelerate" and target <= start[4]:
        raise replay.Unsupported(f"Target speed must exceed Ego’s {start[4]:.2f} m/s speed at the start.")
    if action == "brake" and start[4] <= 0:
        raise replay.Unsupported("Ego is already stopped at the selected start time.")
    arc = replay.cumulative_distance(original)
    station = arc[index]
    profile = []
    for i in range(index + 1, len(times)):
        time = times[i]
        elapsed = time - start[0]
        acc = -rate if action == "brake" else rate
        ramp = min(elapsed, (target - start[4]) / acc)
        speed = max(0, start[4] + acc * ramp)
        station = arc[index] + (speed + start[4]) * ramp / 2 + speed * (elapsed - ramp)
        if station > arc[-1]:
            raise replay.Unsupported("The recording ends before this speed change can be evaluated on the recorded route.")
        profile.append((time, station, speed))
    if not profile:
        raise replay.Unsupported("The recorded route ends before this maneuver can be evaluated.")

    trial = original[:index + 1]
    for time, station, speed in profile:
        x, y, yaw = replay.sample(original, arc, station)[1:4]
        trial.append((time, x, y, yaw, speed, *start[5:]))

    bounds = [(min(frame[i] for frame in trial) - 5, max(frame[i] for frame in trial) + 5) for i in (1, 2)]
    road = []
    for item in json.loads(replay.ROAD.read_bytes())["driving_area"]:
        polygon = [(p["x"], p["y"]) for p in item["points"]]
        if all(max(p[i] for p in polygon) >= low and min(p[i] for p in polygon) <= high
               for i, (low, high) in enumerate(bounds)):
            road.append(polygon)
    complete = len(trial) == len(times)
    traffic = {name: track[:len(trial)] for name, track in traffic.items()}
    times = times[:len(trial)]
    tracks = dict(traffic, Ego=trial)
    clearance, on_road = replay.evaluate_clearance(
        {name: track[index:] for name, track in tracks.items()}, times[index:], start[0], road)
    contact = next(((frame[0], actor) for i, frame in enumerate(trial) for actor, track in traffic.items()
                    if replay.separation(frame, track[i]) <= 0), None)
    prefix_clear = all(replay.recorded_interval_clear(trial[i], track[i], trial[i+1], track[i+1])
                       for track in traffic.values() for i in range(index))
    if contact:
        finding = f"Modeled contact with {contact[1]} at {contact[0]:.2f} s."
    elif not on_road:
        finding = "Ego’s footprint left the mapped drivable area in the sampled road check."
    elif not prefix_clear:
        finding = "Clearance could not be established before the behavior change."
    elif min(clearance.values()) < replay.CLEARANCE:
        finding = f"The clearance check could not establish the {replay.CLEARANCE:.2f} m minimum margin."
    else:
        finding = None

    earlier = next(i for i, time in enumerate(times) if time >= times[-1] - 1)
    opening_gap = all(
        replay.stationary(track) or
        (replay.behind(trial[-1], track[-1]) and trial[-1][4] > track[-1][4]
         and replay.separation(trial[-1], track[-1]) >= 5
         and replay.separation(trial[-1], track[-1]) > replay.separation(trial[earlier], track[earlier]) + 0.5)
        for track in traffic.values()
    )
    resolved = (not finding and complete
                and (bool(base["donors"]) or all(map(replay.stationary, traffic.values())))
                and (replay.encounter_cleared(trial, traffic) or (trial[-1][4] > 0 and opening_gap)))
    detail = (f"brakes at {rate:.2f} m/s²" if action == "brake"
              else f"accelerates at {rate:.2f} m/s² toward {target:.2f} m/s")
    shown = [item for item in base.get("alternatives") or [] if speed_alternative(item)]
    if not replay.separated(trial, [item["ego"] for item in shown if item.get("ego")]):
        raise replay.Unsupported("This speed change stays within 0.5 m of a trajectory already shown.")
    key = "manual-" + hashlib.sha256(json.dumps([action, start[0], rate, target]).encode()).hexdigest()[:12]
    alternative = {
        "id": key, "label": f"{labels[action]} · {start[0]:.2f} s", "intervention": start[0],
        "ego": trial, "resolved": resolved, "clearanceFromIntervention": True,
        "evaluationEnd": times[-1],
        "limitation": None if complete else "The recording ends before the full evaluation horizon.",
        "clearanceLowerBounds": {actor: math.floor(value * 100) / 100 for actor, value in clearance.items()},
        "summary": f"Ego {detail} from the {start[0]:.2f} s recorded sample along its recorded route.",
        "reason": "The maneuver changes Ego’s speed on the recorded centerline and uses the original traffic evidence.",
        "finding": finding,
    }
    polygons = {tuple(map(tuple, polygon)): polygon for polygon in base["road"] + road}
    base["road"] = list(polygons.values())
    base["alternatives"] = [*shown, alternative]
    return {"status": "ok", "replay": base, "manualId": key,
            "csv": replay.csv_for(dict(base, traffic=traffic), key)}


if __name__ == "__main__":
    try:
        print(json.dumps(try_maneuver(json.load(sys.stdin)), separators=(",", ":"), allow_nan=False))
    except replay.Unsupported as error:
        print(json.dumps({"status": "unavailable", "message": str(error)}))
