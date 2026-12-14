"""Generate and cache bounded counterfactual replay candidates for archived trials."""

import csv
import hashlib
import io
import json
import math
from pathlib import Path
import sqlite3
import sys
import zlib

from archived_trial_motion import load_trial_index, recording_identity
from avoidability_geometry import (
    axes, cumulative_distance, dot, evaluate_clearance, frame_movement, project, sample, separation,
)
from scenario_traffic import FrozenTrafficRefused, MissingFilledScenario, filled_scenario, inspect_scenario, load_samples

ROOT = Path(__file__).resolve().parents[3]
RECORDS = ROOT / "simulation/ros/.cache/scenario_search/records"
ROAD = ROOT / "semantic-maps/data/hct_logistic/driving_area.json"
CACHE = ROOT / "results/collision-avoidability.sqlite3"
CLEARANCE = 0.20
VERSION = hashlib.sha256(Path(__file__).read_bytes()
                         + Path(__file__).with_name("avoidability_geometry.py").read_bytes()
                         + Path(__file__).with_name("scenario_traffic.py").read_bytes()).hexdigest()


class Unsupported(ValueError):
    pass


class MissingTrafficScript(Unsupported):
    pass


def read_track(file):
    if not file.is_file():
        raise Unsupported("The original esmini recording is missing from this workspace.")
    tracks = {}
    with file.open() as source:
        if "OpenDRIVE: hct_6.xodr," not in source.readline():
            raise Unsupported("This recording has no verified drivable-area map in the generator.")
        next(source)
        for row in csv.reader(source, skipinitialspace=True):
            if len(row) < 23 or float(row[17]) != 0 or float(row[18]) != 0:
                raise Unsupported("The recording does not provide supported centered vehicle footprints.")
            t, x, y, heading, speed, length, width = (float(row[i]) for i in (0, 3, 4, 6, 14, 21, 20))
            values = (t, x, y, heading, speed, length, width)
            if not all(map(math.isfinite, values)) or not (0.3 <= width <= 5 and 0.5 <= length <= 20):
                raise Unsupported("The recording contains invalid vehicle geometry.")
            name = "Oncoming" if row[2] == "Opposite" else row[2]
            tracks.setdefault(name, []).append(values)
    ego = tracks.get("Ego", [])
    times = [row[0] for row in ego]
    if (len(tracks) < 2 or not 2 <= len(times) <= 1500 or times[0] != 0 or times[-1] > 60
            or any(b <= a for a, b in zip(times, times[1:]))
            or any([r[0] for r in track] != times for track in tracks.values())):
        raise Unsupported("The recording has incomplete or unsynchronized actor motion.")
    return tracks, times


def stationary(track):
    return all(math.dist(track[0][1:3], row[1:3]) < 0.01 and abs(row[4]) < 0.01 for row in track)


def parameters(row):
    return {p["parameterId"]: p["value"] for p in row.get("parameters", [])}


def nearby_safe_recordings(index, trial):
    base = index[trial]
    target = parameters(base)

    def similarity(row):
        values = parameters(row)
        return sum(abs(values[key] - value) for key, value in target.items()) if values.keys() == target.keys() else math.inf

    nearest = sorted((key for key, row in index.items() if key != trial
                      and str(row.get("batchId")) == str(base.get("batchId"))
                      and row.get("collision_type") == 0),
                     key=lambda key: (similarity(index[key]), key))[:40]
    for key in nearest:
        identity = recording_identity(index[key], key)
        if not identity:
            continue
        source = RECORDS / identity["source"]
        try:
            other, _ = read_track(source)
        except (Unsupported, OSError, ValueError):
            continue
        yield key, source, other


def matched_route(track, guide):
    arc = cumulative_distance(guide)
    last = track[-1]
    if arc[-1] == 0 or guide[-1][5:] != last[5:]:
        return None
    fit, start = project(guide, arc, last[1:3])
    anchor = sample(guide, arc, start)
    if (fit > 0.10 or abs(math.remainder(anchor[3] - last[3], math.tau)) > 0.03
            or any(project(guide, arc, row[1:3])[0] > 0.10 for row in track[-20::2])):
        return None
    return guide, arc, start, anchor


def route_remaining(route):
    return route[1][-1] - route[2]


def continued_pose(last, route, distance):
    guide, arc, start, anchor = route
    pose = sample(guide, arc, start + distance)
    return pose[1] + last[1] - anchor[1], pose[2] + last[2] - anchor[2], pose[3]


def extend_traffic(original, times, recordings):
    """Use a shared horizon supported by all moving actors' matched routes."""
    recorded = {name: track for name, track in original.items() if name != "Ego"}
    required = {name: track for name, track in recorded.items() if not stationary(track)}
    if not required:
        return recorded, times, {}, True
    end = times[-1]
    extension = [i / 10 for i in range(math.floor(end * 10) + 1, math.floor((end + 6) * 10) + 1)]
    target_duration = extension[-1] - end
    matches = {}
    for key, source, other in recordings:
        for name, track in required.items():
            previous = matches.get(name)
            if (previous and previous[0] >= target_duration) or name not in other or track[-1][4] <= 0.1:
                continue
            route = matched_route(track, other[name])
            if route:
                duration = route_remaining(route) / track[-1][4]
                if duration >= 2 and (previous is None or duration > previous[0]):
                    matches[name] = duration, key, source, route
        if len(matches) == len(required) and min(item[0] for item in matches.values()) >= target_duration:
            break
    if len(matches) != len(required):
        return recorded, times, {}, False

    duration = min(item[0] for item in matches.values())
    extension = [t for t in extension if t - end <= duration]
    donors = {}
    for name, (_, key, source, route) in matches.items():
        last = required[name][-1]
        tail = [(t, *continued_pose(last, route, (t - end) * last[4]), *last[4:]) for t in extension]
        donors[name] = key, source, tail
    return ({
        name: track + (donors[name][2] if name in donors else [(time, *track[-1][1:]) for time in extension])
        for name, track in recorded.items()
    }, times + extension, donors, True)


def braking_path(ego, station, times, index, brake_index, brake, offset):
    start = ego[brake_index]
    if start[4] <= 0.1:
        return None
    end_station = station[brake_index] + start[4] ** 2 / (2 * brake)
    if end_station > station[-1]:
        return None

    def point(s):
        frame = sample(ego, station, s)
        q = min(1.0, max(0.0, (s - station[index]) / 5.0))
        displacement = offset * q**3 * (10 - 15 * q + 6 * q*q)
        normal = axes(frame)[1]
        return tuple(v + displacement * n for v, n in zip(frame[1:3], normal))

    result = ego[:index + 1]
    for frame_index, t in enumerate(times[index + 1:], index + 1):
        if frame_index < brake_index:
            s, speed = station[frame_index], ego[frame_index][4]
        else:
            elapsed = min(t - start[0], start[4] / brake)
            s = station[brake_index] + elapsed * (start[4] - 0.5 * brake * elapsed)
            speed = max(0, start[4] - brake * (t - start[0]))
        x, y = point(s)
        a = point(max(station[index], s - 0.01))
        b = point(min(station[-1], s + 0.01))
        yaw = math.atan2(b[1] - a[1], b[0] - a[0]) if offset else sample(ego, station, s)[3]
        result.append((t, x, y, yaw, speed, *start[5:]))
    return result


def encounter_cleared(ego, traffic):
    # A stopped Ego has cleared the local encounter only once every moving NPC
    # is clear and moving away. This is a finite check, not a guarantee beyond the horizon.
    return ego[-1][4] == 0 and all(
        stationary(track) or (separation(ego[-1], track[-1]) >= 8
                              and math.dist(ego[-1][1:3], track[-1][1:3]) >
                              math.dist(ego[-1][1:3], track[-min(11, len(track))][1:3]) + 0.5)
        for track in traffic.values()
    )


def behind(ego, actor):
    difference = (actor[1] - ego[1], actor[2] - ego[2])
    return dot(axes(ego)[0], difference) < -ego[5] / 2


def rear_approach(ego, actor):
    return behind(ego, actor) and abs(math.remainder(ego[3] - actor[3], math.tau)) < math.pi / 4


def recorded_interval_clear(a, b, end_a, end_b):
    if separation(a, b) > frame_movement(a, end_a) + frame_movement(b, end_b):
        return True
    if separation(a, b) <= 0 or end_a[0] - a[0] <= 0.0001:
        return False
    midpoint = (a[0] + end_a[0]) / 2
    mid_a = sample([a, end_a], [a[0], end_a[0]], midpoint)
    mid_b = sample([b, end_b], [b[0], end_b[0]], midpoint)
    return (recorded_interval_clear(a, b, mid_a, mid_b)
            and recorded_interval_clear(mid_a, mid_b, end_a, end_b))


def separated(track, others, gap=0.5):
    """A path is kept when it leaves every kept path by at least gap meters."""
    for other in others:
        count = min(len(track), len(other))
        if count and max(math.dist(track[i][1:3], other[i][1:3]) for i in range(count)) < gap:
            return False
    return True


def acceleration_path(ego, arc, times, index, rate, target):
    start = ego[index]
    result = ego[:index + 1]
    for time in times[index + 1:]:
        elapsed = time - start[0]
        ramp = min(elapsed, (target - start[4]) / rate)
        speed = min(target, start[4] + rate * elapsed)
        station = arc[index] + (start[4] + speed) * ramp / 2 + speed * (elapsed - ramp)
        if station > arc[-1]:
            return None
        result.append((time, *sample(ego, arc, station)[1:4], speed, *start[5:]))
    return result


def latest_start_results(ego, traffic, times, road, impact, conflict, earliest, complete):
    """Find the latest passing recorded sample for each fixed speed profile."""
    arc = cumulative_distance(ego)
    indices = [i for i, frame in enumerate(ego) if earliest <= frame[0] < impact]
    profiles = [("brake", 3.5, None, False), ("brake-vscc", 5.0, None, True)]
    impact_index = next(i for i, frame in enumerate(ego) if frame[0] == impact)
    if rear_approach(ego[impact_index], traffic[conflict][impact_index]):
        target = min(max(frame[4] for frame in ego), traffic[conflict][-1][4] + 1.25)
        profiles.append(("advance", 1.25, target, False))
    tail = next(i for i, time in enumerate(times) if time >= times[-1] - 1)
    # Prefix references the original poses and is shared across all profiles.
    first_unclear = next((i for i in range(max(indices, default=0))
                          if any(not recorded_interval_clear(ego[i], track[i], ego[i + 1], track[i + 1])
                                 for track in traffic.values())), len(ego))

    reports, alternatives = [], []
    for key, rate, target, vscc in profiles:
        braking = target is None
        report = {
            "id": key, "action": "brake" if braking else "accelerate", "rateMps2": rate,
            "targetSpeedMps": target, "vsccReference": vscc, "conflictActor": conflict,
            "evaluationEnd": times[-1], "modeledTraffic": times[-1] > ego[-1][0],
            "status": "no_pass", "testedStarts": 0, "unresolvedStarts": 0,
        }
        reports.append(report)
        later = None
        for i in reversed(indices):
            start = ego[i]
            if braking and start[4] <= 0.1:
                continue
            if not braking and (target <= max(start[4], traffic[conflict][-1][4])
                                or not rear_approach(start, traffic[conflict][i])):
                continue
            track = (braking_path(ego, arc, times, i, i, rate, 0) if braking
                     else acceleration_path(ego, arc, times, i, rate, target))
            report["testedStarts"] += 1
            if track is None:
                status = "unresolved"
            elif any(separation(track[k], other[k]) < CLEARANCE
                     for other in traffic.values() for k in range(i, len(times))):
                status = "failed"
            elif i > first_unclear:
                status = "unresolved"
            else:
                bounds, on_road = evaluate_clearance(
                    {name: poses[i:] for name, poses in dict(traffic, Ego=track).items()}, times[i:], start[0], road)
                if not on_road or min(bounds.values()) < CLEARANCE:
                    status = "failed"
                else:
                    cleared = encounter_cleared(track, traffic) if braking else (
                        times[-1] - start[0] >= 1 and all(
                            behind(track[-1], other[-1]) and separation(track[-1], other[-1]) >= 5
                            and (stationary(other) or (track[-1][4] > other[-1][4]
                                 and separation(track[-1], other[-1]) > separation(track[tail], other[tail]) + 0.5))
                            for other in traffic.values()))
                    status = "passed" if complete and cleared else "unresolved"
            if status != "passed":
                report["unresolvedStarts"] += status == "unresolved"
                later = {"time": start[0], "status": status}
                continue
            report.update(status="passed", startTime=start[0], leadTime=impact - start[0],
                          startGapM=separation(start, traffic[conflict][i]), startSpeedMps=start[4],
                          nextLaterTest=later)
            if braking:
                report["stoppingDistanceM"] = start[4] ** 2 / (2 * rate)
            else:
                clear = next((k + 1 for k in range(len(times) - 2, i - 1, -1)
                              if not behind(track[k], traffic[conflict][k])
                              or separation(track[k], traffic[conflict][k]) < 5), i)
                report.update(clearTime=times[clear], clearSpeedMps=track[clear][4])
            label = f"Brake and hold · {rate:.1f} m/s²" if braking else "Accelerate along the recorded route"
            alternatives.append({
                "id": key, "label": label, "intervention": start[0], "ego": track, "resolved": True,
                "clearanceFromIntervention": True, "evaluationEnd": times[-1],
                "parameters": ({"brakeStart": start[0], "decelerationMps2": rate} if braking
                               else {"targetSpeedMps": target, "accelerationMps2": rate}),
                "clearanceLowerBounds": {actor: math.floor(value * 100) / 100 for actor, value in bounds.items()},
                "summary": (f"Ego brakes at {rate:.1f} m/s² from {start[0]:.2f} s." if braking
                            else f"Ego accelerates at {rate:.2f} m/s² toward {target:.2f} m/s from {start[0]:.2f} s."),
                "reason": "Latest passing recorded start for this profile and traffic model.",
            })
            break
        if report["status"] != "passed" and (report["unresolvedStarts"] or not report["testedStarts"]):
            report["status"] = "unresolved" if report["testedStarts"] else "no_eligible_start"
    return reports, alternatives


def generate(request):
    trial = request["trial"]
    index = load_trial_index(request["index"], request["indexSha256"])
    identity = recording_identity(index.get(trial), trial)
    if not identity:
        raise Unsupported("This trial has no verified source-recording match.")
    file = RECORDS / identity["source"]
    original, recorded_times = read_track(file)
    ego = original["Ego"]
    contact = next(((frame[0], actor) for i, frame in enumerate(ego)
                    for actor, other in original.items() if actor != "Ego" and separation(frame, other[i]) <= 0), None)
    if contact is None:
        raise Unsupported("The source recording has no reproduced vehicle contact. No avoidance trial was generated.")
    try:
        script = inspect_scenario(filled_scenario(RECORDS, identity["source"]), load_samples(file))
    except MissingFilledScenario as error:
        raise MissingTrafficScript(str(error)) from error
    except FrozenTrafficRefused as error:
        raise Unsupported(str(error)) from error
    impact, conflict = contact
    if not any(script.earliest <= frame[0] < impact for frame in ego):
        raise Unsupported(
            f"The other vehicles' script commits at {script.earliest:.2f} s, when Ego reaches the storyboard trigger. "
            f"The collision is at {impact:.2f} s, so every avoidance change would start before that script commits. "
            "Their recorded motion would be the wrong traffic."
        )
    recordings = nearby_safe_recordings(index, trial)
    traffic, times, donors, extended = extend_traffic(original, recorded_times, recordings)
    road_bytes = ROAD.read_bytes()
    road = [[(p["x"], p["y"]) for p in item["points"]] for item in json.loads(road_bytes)["driving_area"]]
    view_path = ego
    xs, ys = zip(*(row[1:3] for row in view_path))
    road = [p for p in road if max(x for x, _ in p) >= min(xs) - 5 and min(x for x, _ in p) <= max(xs) + 5
            and max(y for _, y in p) >= min(ys) - 5 and min(y for _, y in p) <= max(ys) + 5]
    if not road:
        raise Unsupported("The recorded Ego path does not overlap the verified drivable-area map.")
    fingerprint = hashlib.sha256(file.read_bytes() + road_bytes + script.scenario_bytes + VERSION.encode()
                                 + request["indexSha256"].encode()
                                 + b"".join(donor[1].read_bytes() for donor in donors.values())).hexdigest()
    yield fingerprint
    latest_starts, alternatives = latest_start_results(
        ego, traffic, times, road, impact, conflict, script.earliest, extended)
    continuation = (
        "After the original recording, moving actors follow matched paths at their last recorded speeds. "
        + "Donors: " + ", ".join(f"{name} from trial {donor[0]}" for name, donor in donors.items()) + "."
        if donors else "The evaluation uses the original recording. A full pass requires evidence that the encounter has resolved."
    ) + " " + script.note
    yield {
        "trialId": int(trial), "conflictActor": conflict, "impactTime": impact,
        "recordedEnd": recorded_times[-1], "evaluationEnd": times[-1], "original": original,
        "traffic": traffic, "road": road, "alternatives": alternatives,
        "continuation": continuation, "generated": True, "latestStarts": latest_starts,
        "generatorVersion": VERSION, "evidenceFingerprint": fingerprint,
        "sourceRecording": identity["source"], "scriptedTrafficEarliest": script.earliest,
        "minimumClearanceM": CLEARANCE,
        "donors": {name: donor[0] for name, donor in donors.items()},
    }


def csv_for(replay, choice):
    original = choice == "original"
    alt = next((item for item in replay["alternatives"] if item["id"] == choice), None)
    if not original and alt is None:
        return None
    tracks = replay["original"] if original else dict(replay["traffic"], Ego=alt["ego"])
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(("time", "actor", "x", "y", "heading_rad", "speed_mps", "length_m", "width_m", "source"))
    for name, track in tracks.items():
        for row in track:
            source = "recorded"
            if not original and name == "Ego" and row[0] > alt["intervention"]:
                source = "modeled_ego"
            elif not original and name != "Ego" and row[0] > replay["recordedEnd"]:
                source = ("route_continuation_" + replay["donors"][name]) if name in replay["donors"] else "stationary_continuation"
            writer.writerow((row[0], name, *row[1:], source))
    return output.getvalue()


def recorded_scene(request):
    """Return the recorded tracks so the map can be shown before an avoidance search."""
    trial = request["trial"]
    index = load_trial_index(request["index"], request["indexSha256"])
    identity = recording_identity(index.get(trial), trial)
    if not identity:
        raise Unsupported("This trial has no verified source-recording match.")
    original, times = read_track(RECORDS / identity["source"])
    ego = original["Ego"]
    contact = next(((frame[0], actor) for i, frame in enumerate(ego)
                    for actor, other in original.items() if actor != "Ego" and separation(frame, other[i]) <= 0), None)
    others = {name: track for name, track in original.items() if name != "Ego"}
    return {
        "trialId": int(trial),
        "conflictActor": contact[1] if contact else next(iter(others), ""),
        "impactTime": contact[0] if contact else None,
        "recordedEnd": times[-1],
        "evaluationEnd": times[-1],
        "original": original,
        "traffic": others,
        "alternatives": [],
        "continuation": "The recorded trial is shown. Avoidance trajectories have not been generated.",
        "generated": False,
        "sourceRecording": identity["source"],
    }


def run(request):
    scope = json.dumps([request[k] for k in ("batch", "ego", "run", "trial")], separators=(",", ":"))
    if request["mode"] != "generate" and not CACHE.exists():
        return {"status": "not_generated"}
    with sqlite3.connect(CACHE, timeout=15) as db:
        db.execute("CREATE TABLE IF NOT EXISTS replays (scope TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, payload BLOB NOT NULL)")
        row = db.execute("SELECT fingerprint, payload FROM replays WHERE scope = ?", (scope,)).fetchone()
        if request["mode"] == "generate":
            result = generate(request)
            fingerprint = next(result)
            if row and row[0] == fingerprint:
                return {"status": "ok", "replay": json.loads(zlib.decompress(row[1])), "cached": True}
            replay = next(result)
            db.execute("INSERT OR REPLACE INTO replays VALUES (?, ?, ?)",
                       (scope, fingerprint, zlib.compress(json.dumps(replay, separators=(",", ":")).encode())))
            return {"status": "ok", "replay": replay, "cached": False}
        if row is None:
            return {"status": "not_generated"}
        replay = json.loads(zlib.decompress(row[1]))
        if replay.get("generatorVersion") != VERSION:
            return {"status": "not_generated"}
        if request["mode"] == "csv":
            csv_text = csv_for(replay, request["choice"])
            return {"status": "ok", "csv": csv_text} if csv_text is not None else {"status": "not_generated"}
        return {"status": "ok", "replay": replay, "cached": True}


if __name__ == "__main__":
    try:
        print(json.dumps(run(json.load(sys.stdin)), separators=(",", ":"), allow_nan=False))
    except Unsupported as error:
        print(json.dumps({"status": "unavailable", "message": str(error)}))
