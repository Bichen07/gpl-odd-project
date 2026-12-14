"""Turn a phase list or a drawn path into one checked Ego trajectory."""

import csv
import hashlib
import json
import math
import sys

import avoidability_cache
import generate_avoidability as replay
import lane_centers


def _maneuver_label(program, start, existing):
    """Use the model's 2–5 word title. A repeated title keeps the start time."""
    if program.get("drawn"):
        return "Drawn path"
    raw = program.get("name") if isinstance(program.get("name"), str) else ""
    words = [word for word in raw.replace(",", " ").split() if word][:5]
    if len(words) < 2:
        actions = []
        for phase in program.get("phases") or []:
            if not isinstance(phase, dict):
                continue
            action = phase.get("action")
            if action == "lane_change":
                actions.append("turn")
                actions.append(str(phase.get("side") or "lane"))
            elif action in {"brake", "hold", "accelerate"}:
                actions.append(action)
        words = actions[:5] or ["Described", "maneuver"]
    small = {"and", "then", "at", "to", "the"}
    units = {"s", "m"}
    label = " ".join(
        word if word.lower() in units or (index and word.lower() in small) else word[:1].upper() + word[1:]
        for index, word in enumerate(words)
    )
    if label in existing:
        label = f"{label} {start:.1f}s"
    return label


def _number(value, low, high, label):
    if type(value) not in (int, float) or not low <= value <= high:
        raise replay.Unsupported(f"{label} must be between {low:g} and {high:g}.")
    return float(value)


def _clamp(value, low, high, default):
    """Pull a model number into the range the integrator accepts."""
    if type(value) not in (int, float) or isinstance(value, bool) or not math.isfinite(value):
        value = default
    return float(min(high, max(low, value)))


def normalize_phases(raw, start_time):
    if not isinstance(raw, list) or not 1 <= len(raw) <= 6:
        raise replay.Unsupported("Use one to six phases: brake, hold, accelerate, or change lane.")
    phases = []
    for item in raw:
        if not isinstance(item, dict):
            raise replay.Unsupported("Each phase needs an action.")
        action = item.get("action")
        if action not in {"brake", "hold", "accelerate", "cruise", "lane_change"}:
            raise replay.Unsupported("Each phase must brake, hold, accelerate, cruise, or change lane.")
        phase = {"action": action}
        if item.get("time") is not None:
            phase["time"] = _clamp(item.get("time"), 0, 60, start_time if not phases else 0)
        if action == "brake":
            phase["rate"] = _clamp(item.get("rate", 2), 0.2, 4, 2)
        elif action == "accelerate":
            phase["rate"] = _clamp(item.get("rate", 0.75), 0.2, 2, 0.75)
            phase["target"] = _clamp(item.get("targetSpeed", 4), 0.1, 15, 4)
        elif action == "lane_change":
            side = item.get("side")
            if side not in {"left", "right"}:
                raise replay.Unsupported("A lane change needs side left or right.")
            phase["side"] = side
            phase["distance"] = _number(item.get("distance", 12), 4, 40, "lane-change distance")
        phases.append(phase)
    if "time" not in phases[0]:
        phases[0]["time"] = _number(start_time, 0, 60, "start time")
    times = [phase["time"] for phase in phases if "time" in phase]
    if times != sorted(times):
        raise replay.Unsupported("Phase times have to move forward.")
    return phases


def _begin_lane(phase, station, offset, lane_shift):
    return station, offset, offset + lane_shift(station, phase["side"]), phase["distance"]


def phase_profile(times, start_index, speed, station, phases, lane_shift):
    """Integrate speed and lateral offset. lane_shift(station, side) returns meters to the vehicle's left."""
    offset = 0.0
    index = 0
    blend = None
    crept = False
    rows = []
    for frame in range(start_index + 1, len(times)):
        time = times[frame]
        dt = time - times[frame - 1]
        while (index + 1 < len(phases) and phases[index + 1].get("time") is not None
               and time >= phases[index + 1]["time"]):
            index += 1
            blend = _begin_lane(phases[index], station, offset, lane_shift) if phases[index]["action"] == "lane_change" else None
        phase = phases[index]
        if phase["action"] == "accelerate" and not phase.get("checked"):
            if phase["target"] <= speed:
                phase["action"] = "cruise"
            phase["checked"] = True
        if phase["action"] == "brake":
            speed = max(0, speed - phase["rate"] * dt)
        elif phase["action"] == "hold":
            speed = 0
        elif phase["action"] == "accelerate":
            speed = min(phase["target"], speed + phase["rate"] * dt)
        elif phase["action"] == "cruise":
            pass
        elif phase["action"] == "lane_change" and speed < 1:
            crept = crept or speed < 0.2
            speed = min(1.0, speed + dt)
        station += speed * dt
        if phase["action"] == "lane_change":
            if blend is None:
                blend = _begin_lane(phase, station, offset, lane_shift)
            start_s, start_off, target, distance = blend
            q = min(1.0, max(0.0, (station - start_s) / distance))
            smooth = q**3 * (10 - 15 * q + 6 * q * q)
            offset = start_off + (target - start_off) * smooth
            done = q >= 1
        elif phase["action"] == "brake":
            done = speed <= 0.05
        elif phase["action"] in {"hold", "cruise"}:
            done = index + 1 < len(phases) and "time" not in phases[index + 1]
        else:
            done = speed >= phase["target"] - 0.05
        if done and index + 1 < len(phases) and "time" not in phases[index + 1]:
            index += 1
            blend = _begin_lane(phases[index], station, offset, lane_shift) if phases[index]["action"] == "lane_change" else None
        rows.append((time, station, speed, offset))
    return rows, crept


def drawn_profile(times, start_index, speed, points):
    if len(points) < 2 or len(points) > 80:
        raise replay.Unsupported("Draw a path with 2 to 80 points.")
    if any(type(value) not in (int, float) or not math.isfinite(value) for point in points for value in point):
        raise replay.Unsupported("The drawn path has a point this map cannot use.")
    arc = [0.0]
    for start, end in zip(points, points[1:]):
        arc.append(arc[-1] + math.hypot(end[0] - start[0], end[1] - start[1]))
    if arc[-1] < 0.5:
        raise replay.Unsupported("Draw a path at least half a meter long.")
    moving = speed if speed >= 0.2 else 1.0
    station = 0.0
    rows = []
    for frame in range(start_index + 1, len(times)):
        station = min(arc[-1], station + moving * (times[frame] - times[frame - 1]))
        if station >= arc[-1]:
            moving = 0.0
        segment = max(1, next(i for i, value in enumerate(arc) if value >= station))
        span = arc[segment] - arc[segment - 1]
        q = 0 if span == 0 else (station - arc[segment - 1]) / span
        start, end = points[segment - 1], points[segment]
        rows.append((times[frame], start[0] + (end[0] - start[0]) * q, start[1] + (end[1] - start[1]) * q,
                     math.atan2(end[1] - start[1], end[0] - start[0]), moving))
    return rows, speed < 0.2


def _lane_rows(path):
    rows = []
    with open(path, newline="") as source:
        source.readline()
        source.readline()
        for row in csv.reader(source, skipinitialspace=True):
            if len(row) > 13 and row[2] == "Ego":
                rows.append((float(row[0]), int(float(row[9])), int(float(row[10])), float(row[6]), float(row[13])))
    return rows


def _pose(original, arc, route, station, offset):
    if route is not None and station > arc[-1]:
        x, y, yaw = replay.continued_pose(original[-1], route, station - arc[-1])
    else:
        x, y, yaw = replay.sample(original, arc, min(arc[-1], max(0, station)))[1:4]
    return x - math.sin(yaw) * offset, y + math.cos(yaw) * offset, yaw


def _finish(base, request, original, traffic, times, index, trial, summary):
    start = original[index]
    bounds = [(min(frame[i] for frame in trial) - 5, max(frame[i] for frame in trial) + 5) for i in (1, 2)]
    road = []
    for item in json.loads(replay.ROAD.read_bytes())["driving_area"]:
        polygon = [(point["x"], point["y"]) for point in item["points"]]
        if all(max(point[axis] for point in polygon) >= low and min(point[axis] for point in polygon) <= high
               for axis, (low, high) in enumerate(bounds)):
            road.append(polygon)
    traffic = {name: track[:len(trial)] for name, track in traffic.items()}
    times = times[:len(trial)]
    clearance, on_road = replay.evaluate_clearance(
        {name: track[index:] for name, track in dict(traffic, Ego=trial).items()}, times[index:], start[0], road)
    contact = next(((frame[0], actor) for i, frame in enumerate(trial) for actor, track in traffic.items()
                    if replay.separation(frame, track[i]) <= 0), None)
    prefix_clear = all(replay.recorded_interval_clear(trial[i], track[i], trial[i + 1], track[i + 1])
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
    key = "program-" + hashlib.sha256(json.dumps(request.get("program"), separators=(",", ":")).encode()).hexdigest()[:12]
    alternative = {
        "id": key, "label": _maneuver_label(
            request["program"], start[0], [item.get("label") for item in base.get("alternatives") or []]),
        "intervention": start[0], "ego": trial, "resolved": finding is None and len(trial) == len(base["traffic"][next(iter(base["traffic"]))]),
        "clearanceFromIntervention": True, "evaluationEnd": times[-1],
        "clearanceLowerBounds": {actor: math.floor(value * 100) / 100 for actor, value in clearance.items()},
        "summary": summary, "finding": finding,
        "reason": ("Python followed the drawn path from Ego’s position at the start time and checked clearance."
                   if request["program"].get("drawn") else
                   "Python integrated the phases along the recorded route and checked clearance. The model did not write coordinates."),
        "requestText": (request["program"].get("description") or "").strip(),
    }
    polygons = {tuple(map(tuple, polygon)): polygon for polygon in base["road"] + road}
    base["road"] = list(polygons.values())
    base["alternatives"] = [*base["alternatives"], alternative]
    base["generated"] = True
    avoidability_cache.store_replay(request, base)
    return {"status": "ok", "replay": base, "manualId": key, "csv": replay.csv_for(dict(base, traffic=traffic), key)}


def _prepare(request):
    prepared = replay.generate(request)
    fingerprint = next(prepared)
    saved = avoidability_cache.run(dict(request, mode="load")).get("replay") if replay.CACHE.is_file() else None
    described = [item for item in (saved or {}).get("alternatives") or [] if item.get("requestText")]
    if saved and saved.get("evidenceFingerprint") == fingerprint and not saved.get("recordedOnly"):
        base = saved
    else:
        base = next(prepared)
        # A sentence is one path. Keep earlier sentences and leave the automatic search out of this save.
        base["alternatives"] = described
        base["evidenceFingerprint"] = fingerprint
    original = base["original"]["Ego"]
    traffic = base["traffic"]
    times = [frame[0] for frame in next(iter(traffic.values()))]
    return base, original, traffic, times


def try_program(request):
    program = request.get("program")
    if not isinstance(program, dict):
        raise replay.Unsupported("Describe the motion or draw a path.")
    base, original, traffic, times = _prepare(request)
    earliest = float(base.get("scriptedTrafficEarliest") or 0)
    drawn = program.get("drawn")
    if drawn:
        requested = _number(program.get("startTime", 0), 0, 60, "start time")
        index = next((i for i, frame in enumerate(original) if frame[0] >= requested), None)
        if index is None or original[index][0] >= base["impactTime"]:
            raise replay.Unsupported("Choose a start time with a recorded sample before the original impact.")
        if original[index][0] < earliest:
            raise replay.Unsupported(
                f"The other vehicles' script commits at {earliest:.2f} s. Start the drawn path at or after that time."
            )
        if not isinstance(drawn, list) or any(not isinstance(point, dict) or "x" not in point or "y" not in point for point in drawn):
            raise replay.Unsupported("Draw the path on the map.")
        start = original[index]
        shift = (start[1] - drawn[0]["x"], start[2] - drawn[0]["y"])
        points = [(point["x"] + shift[0], point["y"] + shift[1]) for point in drawn]
        rows, slow = drawn_profile(times, index, start[4], points)
        trial = original[:index + 1]
        trial.extend((time, x, y, yaw, speed, *start[5:]) for time, x, y, yaw, speed in rows)
        summary = f"Ego follows the drawn path from {start[0]:.2f} s."
        if slow:
            summary += " Ego was stopped, so the path is followed at 1 m/s."
        return _finish(base, request, original, traffic, times, index, trial, summary)

    phases = normalize_phases(program.get("phases"), program.get("startTime", 0))
    index = next((i for i, frame in enumerate(original) if frame[0] >= phases[0]["time"]), None)
    if index is None or original[index][0] >= base["impactTime"]:
        raise replay.Unsupported("The first phase needs a recorded sample before the original impact.")
    if original[index][0] < earliest:
        raise replay.Unsupported(
            f"The other vehicles' script commits at {earliest:.2f} s. Start the first phase at or after that time."
        )
    start = original[index]
    arc = replay.cumulative_distance(original)
    lanes = _lane_rows(replay.RECORDS / base["sourceRecording"])
    road_id, lane_id, origin_s = lanes[index][1], lanes[index][2], lanes[index][4]
    open_side = []

    def lane_shift(station, side):
        nonlocal lane_id
        along = station - arc[index]
        yaw = _pose(original, arc, None, min(station, arc[-1]), 0)[2]
        direction = 1 if math.cos(yaw - lane_centers.heading_at(road_id, origin_s)) >= 0 else -1
        station_s = min(max(origin_s + along * direction, 0), 1e6)
        try:
            meters, lane_id = lane_centers.lateral_shift(road_id, lane_id, station_s, yaw, side)
        except KeyError:
            open_side.append(True)
            return 3.5 if side == "left" else -3.5
        open_side.append(False)
        return meters

    rows, crept = phase_profile(times, index, start[4], arc[index], phases, lane_shift)
    route = None
    if rows and rows[-1][1] > arc[-1]:
        for _trial, _source, actors in replay.nearby_safe_recordings(
                replay.load_trial_index(request["index"], request["indexSha256"]), request["trial"]):
            matched = replay.matched_route(original, actors["Ego"])
            if matched and replay.route_remaining(matched) >= rows[-1][1] - arc[-1]:
                route = matched
                break
    trial = original[:index + 1]
    for time, station, speed, offset in rows:
        if route is None and station > arc[-1]:
            break
        x, y, yaw = _pose(original, arc, route, station, offset)
        if offset:
            behind = _pose(original, arc, route, station - 0.05, offset)
            ahead = _pose(original, arc, route, station + 0.05, offset)
            yaw = math.atan2(ahead[1] - behind[1], ahead[0] - behind[0])
        trial.append((time, x, y, yaw, speed, *start[5:]))
    if len(trial) == index + 1:
        raise replay.Unsupported("The route ends before this maneuver can move.")
    parts = []
    lane_index = 0
    for phase in phases:
        if phase["action"] == "brake":
            parts.append(f"brakes at {phase['rate']:.2f} m/s²")
        elif phase["action"] == "hold":
            parts.append("holds")
        elif phase["action"] == "accelerate":
            parts.append(f"accelerates at {phase['rate']:.2f} m/s² toward {phase['target']:.2f} m/s")
        elif phase["action"] == "cruise":
            parts.append("keeps its speed")
        else:
            missed = open_side[lane_index] if lane_index < len(open_side) else False
            lane_index += 1
            parts.append(f"shifts {phase['side']} by 3.50 m" if missed else f"changes to the {phase['side']} lane")
    summary = f"From {start[0]:.2f} s, Ego " + ", then ".join(parts) + "."
    if crept:
        summary += " Ego was stopped, so the lane change proceeds at up to 1 m/s."
    return _finish(base, request, original, traffic, times, index, trial, summary)


if __name__ == "__main__":
    try:
        print(json.dumps(try_program(json.load(sys.stdin)), separators=(",", ":"), allow_nan=False))
    except replay.Unsupported as error:
        print(json.dumps({"status": "unavailable", "message": str(error)}))
