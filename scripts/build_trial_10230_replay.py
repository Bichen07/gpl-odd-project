"""Build the paired Replayer fixture from the lab's original esmini recordings.

Run from any directory with python3 scripts/build_trial_10230_replay.py.
The continuation uses trial 8620's measured path at trial 10230's terminal speed.
"""
from collections import defaultdict
import csv
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app/analyzer/src"))
from avoidability_geometry import (
    axes, cumulative_distance, dot, evaluate_clearance, project, sample, separation,
)

RECORDS = ROOT / "simulation/ros/.cache/scenario_search/records"
OUTPUT = ROOT / "app/dashboard/public/trial-replays/10230"
SHIFT_START = 12.0
BRAKE_START = 14.0
DECELERATION = 1.5
EVALUATION_END = 21.5


def read_record(index, batch=7):
    tracks = defaultdict(list)
    with (RECORDS / f"esmini_{batch}_{index}.csv").open() as source:
        next(source)
        next(source)
        for row in csv.reader(source, skipinitialspace=True):
            actor = "Oncoming" if row[2] == "Opposite" else row[2]
            tracks[actor].append(tuple(float(row[i]) for i in (0, 3, 4, 6, 14, 21, 20)))
    return tracks


def evaluate(tracks, times, intervention, polygons):
    bounds, on_road = evaluate_clearance(tracks, times, intervention, polygons)
    final_ego, oncoming = tracks["Ego"][-1], tracks["Oncoming"][-1]
    passed = dot(tuple(a - b for a, b in zip(oncoming[1:3], final_ego[1:3])), axes(oncoming)[0]) > 10
    return min(bounds.values()) > 0 and on_road and passed, bounds


def smoothstep(progress):
    progress = min(1, max(0, progress))
    return progress**3 * (10 + progress * (-15 + 6 * progress))


def passing_ego(ego, times, donor, parking, start_time, acceleration, target, right_shift, parking_offset):
    start = next(frame for frame in ego if frame[0] == start_time)
    route = cumulative_distance(donor)
    _, join = project(donor, route, start[1:3])
    anchor = sample(donor, route, join)
    offset = tuple(a - b for a, b in zip(start[1:3], anchor[1:3]))
    heading = ego[0][3]
    right = (math.sin(heading), -math.cos(heading))
    forward = (-right[1], right[0])

    def position(station):
        frame = sample(donor, route, station)
        run = station - join
        settle = 1 - smoothstep(run / 12)
        beyond_parking = dot(tuple(a - b for a, b in zip(frame[1:3], parking)), forward)
        parking_clearance = parking_offset * smoothstep((beyond_parking + 15) / 9) * (1 - smoothstep((beyond_parking - 4) / 8))
        shift = right_shift * smoothstep((beyond_parking - 6) / 14) - parking_clearance
        return tuple(a + b * settle + c * shift for a, b, c in zip(frame[1:3], offset, right))

    output = [frame for frame in ego if frame[0] <= start_time]
    station, speed = join, start[4]
    previous_time = start_time
    for time in times[len(output):]:
        dt = time - previous_time
        next_speed = min(target, speed + acceleration * dt) if time < 17 else max(6.5, speed - dt)
        station += dt * (speed + next_speed) / 2
        if station + 0.01 > route[-1]:
            return None
        point = position(station)
        before = position(station - 0.01)
        after = position(station + 0.01)
        dx, dy = (b - a for a, b in zip(before, after))
        output.append((time, *point, math.atan2(dy, dx), next_speed * math.hypot(dx, dy) / 0.02, *start[5:]))
        speed, previous_time = next_speed, time
    return output


def write_csv(filename, tracks, recorded_end, intervention=None, maneuver=None, *,
              output=OUTPUT, donor_trial=8620):
    with (output / filename).open("w", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(("time", "actor", "x", "y", "heading_rad", "speed_mps", "length_m", "width_m", "source"))
        for actor, track in tracks.items():
            for time, *state in track:
                source = "recorded"
                if maneuver and time > recorded_end and actor != "Ego":
                    source = "stationary_continuation" if actor == "Parking" else f"route_continuation_{donor_trial}"
                elif maneuver and actor == "Ego" and time > intervention:
                    source = maneuver
                writer.writerow((time, actor, *state, source))


def main():
    original = read_record(2383)
    oncoming = original["Oncoming"][-1]
    recorded_end = oncoming[0]
    assert all(track[-1][0] == recorded_end for track in original.values())
    parking = original["Parking"][-1]
    assert all(frame[1:] == parking[1:] for frame in original["Parking"])
    assert separation(original["Ego"][-1], oncoming) < 0

    donor = read_record(552)["Oncoming"]
    donor_distances = cumulative_distance(donor)
    fit_error, join = project(donor, donor_distances, oncoming[1:3])
    anchor = sample(donor, donor_distances, join)
    offset = tuple(a - b for a, b in zip(oncoming[1:3], anchor[1:3]))
    # Check that the continuation donor already follows this encounter's path.
    overlap_error = max(project(donor, donor_distances, frame[1:3])[0] for frame in original["Oncoming"][-40:])
    if fit_error >= 0.2 or overlap_error >= 0.2:
        raise ValueError(f"Oncoming continuation fit exceeds 0.2 m: {fit_error}, {overlap_error}")
    assert abs(math.remainder(oncoming[3] - anchor[3], math.tau)) < 0.02

    ego = original["Ego"]
    ego_distances = cumulative_distance(ego)
    ego_start = next(i for i, frame in enumerate(ego) if frame[0] == BRAKE_START)
    start_speed = ego[ego_start][4]

    original_times = [frame[0] for frame in ego]
    road_heading = ego[0][3]
    right = (math.sin(road_heading), -math.cos(road_heading))

    def changed_ego(time, right_shift):
        if time < BRAKE_START:
            pose = sample(ego, original_times, time)
            speed = pose[4]
        else:
            duration = min(time - BRAKE_START, start_speed / DECELERATION)
            distance = duration * (start_speed - DECELERATION * duration / 2)
            pose = sample(ego, ego_distances, ego_distances[ego_start] + distance)
            speed = max(0, start_speed - DECELERATION * duration)
        progress = min(1, (time - SHIFT_START) / (BRAKE_START - SHIFT_START))
        lateral = right_shift * progress**3 * (10 + progress * (-15 + 6 * progress))
        lateral_speed = right_shift * 30 * progress**2 * (1 - progress)**2 / (BRAKE_START - SHIFT_START)
        vx = speed * math.cos(pose[3]) + right[0] * lateral_speed
        vy = speed * math.sin(pose[3]) + right[1] * lateral_speed
        heading = math.atan2(vy, vx) if speed > 0 else pose[3]
        return (time, pose[1] + lateral * right[0], pose[2] + lateral * right[1],
                heading, math.hypot(vx, vy), *ego[ego_start][5:])

    def continued_oncoming(time):
        pose = sample(donor, donor_distances, join + (time - recorded_end) * oncoming[4])
        return (time, pose[1] + offset[0], pose[2] + offset[1], pose[3], *oncoming[4:])

    extension = [i / 10 for i in range(math.ceil(recorded_end * 10), round(EVALUATION_END * 10) + 1)]
    traffic = {
        "Oncoming": original["Oncoming"] + [continued_oncoming(time) for time in extension],
        "Parking": original["Parking"] + [(time, *parking[1:]) for time in extension],
    }
    times = [frame[0] for frame in ego] + extension
    assert all([frame[0] for frame in track] == times for track in traffic.values())

    area = ROOT / "semantic-maps/data/hct_logistic/driving_area.json"
    polygons = [[(point["x"], point["y"]) for point in feature["points"]]
                for feature in json.loads(area.read_text())["driving_area"]]
    relevant = [polygon for polygon in polygons if max(x for x, _ in polygon) >= 290
                and min(x for x, _ in polygon) <= 505 and max(y for _, y in polygon) >= 45
                and min(y for _, y in polygon) <= 210]

    # Test brake-only first, then add the rightward shift suggested by c0–c3.
    minimum_clearance = 0.2
    stop_trials = []
    for right_shift in (0, 0.4, 0.8, 1.2):
        stop_track = [frame if frame[0] <= SHIFT_START else changed_ego(frame[0], right_shift) for frame in ego]
        stop_track += [changed_ego(time, right_shift) for time in extension]
        updated = dict(traffic, Ego=stop_track)
        safe, bounds = evaluate(updated, times, SHIFT_START, relevant)
        stop_trials.append({"rightShift": right_shift, "oncomingBound": clearance_summary(bounds)["Oncoming"]})
        if safe and min(bounds.values()) >= minimum_clearance and stop_track[-1][4] == 0:
            break
    else:
        raise ValueError(f"No shift-and-stop candidate met the clearance target: {stop_trials}")

    # c1–c3 provides the passing geometry. Sweep the join time and control targets,
    # use an offset to clear Parking, then turn back to the right after passing it.
    pass_donor = read_record(702)["Ego"]
    selected_pass = None
    for start in (12.0, 11.5, 11.0, 10.5):
        for target in (10.0, 10.5, 11.0):
            for acceleration in (0.5, 1.0, 1.5):
                for shift, parking_offset in ((0.5, 0.2), (0.5, 0.35), (0.5, 0.5)):
                    track = passing_ego(ego, times, pass_donor, parking[1:3], start, acceleration, target, shift, parking_offset)
                    if track is None or dot(tuple(a - b for a, b in zip(track[-1][1:3], parking[1:3])), axes(parking)[0]) <= 10:
                        continue
                    passed, pass_bounds = evaluate(dict(traffic, Ego=track), times, start, relevant)
                    if passed and min(pass_bounds.values()) >= minimum_clearance:
                        selected_pass = (start, target, acceleration, shift, parking_offset, track, pass_bounds)
                        break
                if selected_pass:
                    break
            if selected_pass:
                break
        if selected_pass:
            break

    OUTPUT.mkdir(parents=True, exist_ok=True)
    write_csv("original.csv", original, recorded_end)
    write_csv("updated.csv", updated, recorded_end, SHIFT_START, "modeled_shift_and_stop")
    tested_shifts = ", ".join(f"{trial['rightShift']:.1f}" for trial in stop_trials)
    payload = {
        "trialId": 10230, "conflictActor": "Oncoming",
        "recordedEnd": recorded_end, "evaluationEnd": EVALUATION_END,
        "continuation": (
            f"After {recorded_end:.2f} s, Oncoming follows trial 8620’s matched path at trial 10230’s "
            "last recorded speed. Parking stays stationary."
        ),
        "original": original, "traffic": traffic, "road": relevant,
        "alternatives": [{
            "id": "stop", "label": "Shift right and stop", "csv": "updated.csv",
            "intervention": SHIFT_START, "ego": updated["Ego"], "clearanceLowerBounds": clearance_summary(bounds),
            "summary": (
                f"Ego starts moving {right_shift:.1f} m right at {SHIFT_START:.2f} s and brakes at "
                f"{DECELERATION:.1f} m/s² starting at {BRAKE_START:.2f} s."
            ),
            "reason": (
                f"The c0–c3 pair suggested testing lateral placement. Python tested rightward shifts of {tested_shifts} m "
                f"with the same braking profile and selected the first that met the road and {minimum_clearance:.2f} m clearance checks."
            ),
        }],
    }
    if selected_pass:
        start, target, acceleration, shift, parking_offset, track, pass_bounds = selected_pass
        write_csv("passing.csv", dict(updated, Ego=track), recorded_end, start, "modeled_accelerate_and_pass")
        payload["alternatives"].append({
            "id": "pass", "label": "Accelerate and pass Parking", "csv": "passing.csv",
            "intervention": start, "ego": track, "clearanceLowerBounds": clearance_summary(pass_bounds),
            "summary": (
                f"From {start:.2f} s, Ego accelerates toward {target:.1f} m/s, passes Parking along trial 8744’s route, "
                f"and moves {shift:.1f} m right after clearing Parking."
            ),
            "reason": (
                "The c1–c3 pair supplied the passing route. Python varied the intervention time, target speed, "
                "acceleration, and lateral placement and kept a candidate that cleared both vehicles and passed the road check."
            ),
        })
        print("Passing candidate:", clearance_summary(pass_bounds))
    else:
        (OUTPUT / "passing.csv").unlink(missing_ok=True)
        print("No passing candidate reached the required clearance.")
    (OUTPUT / "replay.json").write_text(json.dumps(payload, separators=(",", ":")) + "\n")


def clearance_summary(bounds):
    return {actor: math.floor(value * 100) / 100 for actor, value in bounds.items()}


if __name__ == "__main__":
    main()
