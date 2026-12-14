"""Build the Batch 8 cut-in replay pilot from source recording batch 9."""

import json
import math

from build_trial_10230_replay import (
    ROOT, axes, clearance_summary, cumulative_distance, dot, evaluate_clearance,
    project, read_record, sample, separation, smoothstep, write_csv,
)

OUTPUT = ROOT / "app/dashboard/public/trial-replays/7342"
HORIZON = 16.0
DONOR_TRIAL = 8026
PASS_GUIDE_TRIAL = 12827
PASS_START = 7.5
PASS_SPEED = 10.0
PASS_ACCELERATION = 2.0


def pass_first_track(ego, times, guide):
    """Blend the recorded Ego path into the passing guide, then retime it."""
    start_index = times.index(PASS_START)
    start = ego[start_index]
    ego_distance = cumulative_distance(ego)
    guide_distance = cumulative_distance(guide)
    _, guide_start = project(guide, guide_distance, start[1:3])
    blend_distance = 10.0
    brake_distance = 22.0
    if ego_distance[-1] - ego_distance[start_index] < blend_distance:
        raise ValueError("The original Ego path is too short to join the passing guide")

    def path(distance):
        guide_point = sample(guide, guide_distance, guide_start + distance)[1:3]
        if distance >= blend_distance:
            return guide_point
        ego_point = sample(ego, ego_distance, ego_distance[start_index] + distance)[1:3]
        weight = smoothstep(distance / blend_distance)
        return tuple(a + weight * (b - a) for a, b in zip(ego_point, guide_point))

    track = ego[:start_index + 1]
    distance, speed, previous_time = 0.0, start[4], start[0]
    for time in times[start_index + 1:]:
        dt = time - previous_time
        # Ease off after advancing into the approach to Parking.
        next_speed = min(PASS_SPEED, speed + PASS_ACCELERATION * dt) if distance < brake_distance else max(4.5, speed - 1.5 * dt)
        distance += dt * (speed + next_speed) / 2
        point = path(distance)
        before, after = path(distance - 0.01), path(distance + 0.01)
        dx, dy = (b - a for a, b in zip(before, after))
        heading = math.atan2(dy, dx)
        ground_speed = next_speed * math.hypot(dx, dy) / 0.02
        track.append((time, *point, heading, ground_speed, *start[5:]))
        speed, previous_time = next_speed, time
    return track


def sustained_lead_time(ego, conflict):
    """Return the first sampled time with a sustained full-footprint lead."""
    lead_time = None
    for own, other in reversed(list(zip(ego, conflict))):
        forward = axes(other)[0]
        center_lead = dot(tuple(a - b for a, b in zip(own[1:3], other[1:3])), forward)
        reach = sum(abs(dot(forward, axis)) * size / 2
                    for frame in (own, other) for axis, size in zip(axes(frame), frame[5:]))
        if center_lead - reach < 0.2:
            break
        lead_time = own[0]
    return lead_time


def main():
    original = read_record(1328, batch=9)
    ego, conflict, parking = (original[name] for name in ("Ego", "CuttingIn", "Parking"))
    recorded_end = ego[-1][0]
    if separation(ego[-1], conflict[-1]) >= 0:
        raise ValueError("Original footprint check must reproduce the collision")
    if any(frame[1:] != parking[-1][1:] for frame in parking):
        raise ValueError("Parking must be stationary for the continuation")

    donor = read_record(2070, batch=9)["CuttingIn"]
    donor_distance = cumulative_distance(donor)
    last = conflict[-1]
    _, join = project(donor, donor_distance, last[1:3])
    anchor = sample(donor, donor_distance, join)
    fit = max(project(donor, donor_distance, frame[1:3])[0] for frame in conflict[-20:])
    if fit > 0.05 or abs(math.remainder(anchor[3] - last[3], math.tau)) > 0.02:
        raise ValueError(f"CuttingIn donor failed the trajectory match: {fit:.3f} m")

    def continue_conflict(time):
        pose = sample(donor, donor_distance, join + (time - recorded_end) * last[4])
        return (time, pose[1] + last[1] - anchor[1], pose[2] + last[2] - anchor[2], pose[3], *last[4:])

    extension = [step / 10 for step in range(math.ceil(recorded_end * 10), round(HORIZON * 10) + 1)]
    times = [frame[0] for frame in ego] + extension
    traffic = {
        "CuttingIn": conflict + [continue_conflict(time) for time in extension],
        "Parking": parking + [(time, *parking[-1][1:]) for time in extension],
    }
    area = json.loads((ROOT / "semantic-maps/data/hct_logistic/driving_area.json").read_text())
    road = [[(p["x"], p["y"]) for p in feature["points"]] for feature in area["driving_area"]]
    road = [polygon for polygon in road if max(x for x, _ in polygon) > 580 and min(x for x, _ in polygon) < 660
            and max(y for _, y in polygon) > 85 and min(y for _, y in polygon) < 170]
    distances = cumulative_distance(ego)

    def brake(start, rate):
        i = times.index(start)
        speed = ego[i][4]
        result = ego[:i + 1]
        for time in times[i + 1:]:
            elapsed = min(time - start, speed / rate)
            distance = distances[i] + elapsed * (speed - rate * elapsed / 2)
            pose = sample(ego, distances, distance)
            result.append((time, *pose[1:4], max(0, speed - rate * elapsed), *ego[i][5:]))
        return result

    candidates = [
        ("early", "Brake earlier and yield", 7.5, 2.0,
         "Safe-side trial 7313 of pair c1–c2 suggested giving CuttingIn room to go first."),
        ("stronger", "Brake harder at the recorded onset", 8.2, 2.5,
         "This alternative keeps the archived braking onset and tests a stronger response."),
    ]
    alternatives = []
    for key, label, start, rate, reason in candidates:
        track = brake(start, rate)
        bounds, on_road = evaluate_clearance(dict(traffic, Ego=track), times, start, road)
        final_cutting = traffic["CuttingIn"][-1]
        ahead = dot(tuple(a - b for a, b in zip(final_cutting[1:3], track[-1][1:3])), axes(final_cutting)[0])
        if min(bounds.values()) < 0.2 or not on_road or ahead <= 10 or track[-1][4] != 0:
            raise ValueError(f"Trial 7342 candidate {key} failed: {bounds}, road={on_road}, ahead={ahead}")
        alternatives.append({
            "id": key, "label": label, "csv": f"{key}.csv", "intervention": start, "ego": track,
            "clearanceLowerBounds": clearance_summary(bounds),
            "summary": f"Ego brakes at {rate:.1f} m/s² from {start:.2f} s, then stays stopped as CuttingIn pulls clear.",
            "reason": reason,
        })

    passing = pass_first_track(ego, times, read_record(3673, batch=9)["Ego"])
    pass_first_time = sustained_lead_time(passing, traffic["CuttingIn"])
    pass_bounds, on_road = evaluate_clearance(dict(traffic, Ego=passing), times, PASS_START, road)
    if pass_first_time is None or pass_first_time >= recorded_end or not on_road or min(pass_bounds.values()) < 0.5:
        raise ValueError(f"Trial 7342 pass-first check failed: {pass_bounds}, road={on_road}, lead={pass_first_time}")
    alternatives.append({
        "id": "pass_first", "label": "Accelerate and pass first", "csv": "pass-first.csv",
        "intervention": PASS_START, "ego": passing, "clearanceLowerBounds": clearance_summary(pass_bounds),
        "summary": (
            f"Ego accelerates toward {PASS_SPEED:.1f} m/s from {PASS_START:.2f} s and is fully ahead of "
            f"CuttingIn at the sampled frame at {pass_first_time:.2f} s. It then slows on the approach to Parking."
        ),
        "reason": (
            f"Safe-side trial {PASS_GUIDE_TRIAL} of pair c0–c2 supplied the passing path geometry. "
            "The generator joins that path from trial 7342’s own Ego position, calculates new arrival times, "
            "and checks the result against trial 7342’s traffic."
        ),
    })

    OUTPUT.mkdir(parents=True, exist_ok=True)
    write_csv("original.csv", original, recorded_end, output=OUTPUT)
    for candidate in alternatives:
        source = "modeled_pass_first" if candidate["id"] == "pass_first" else "modeled_brake_and_hold"
        write_csv(candidate["csv"], dict(traffic, Ego=candidate["ego"]), recorded_end,
                  candidate["intervention"], source, output=OUTPUT, donor_trial=DONOR_TRIAL)
    payload = {
        "trialId": 7342, "conflictActor": "CuttingIn", "recordedEnd": recorded_end,
        "evaluationEnd": HORIZON, "original": original, "traffic": traffic, "road": road,
        "alternatives": alternatives,
        "continuation": (
            f"After {recorded_end:.3f} s, CuttingIn follows the matched path from trial {DONOR_TRIAL} at trial 7342’s "
            f"last recorded speed. The maximum path-fit error over the last 20 recorded samples was {fit:.3f} m. "
            "Parking stays stationary."
        ),
        "liability": (
            "Same-direction lateral contact. The archived analysis assigns Ego and CuttingIn 50% each under "
            "NLIA item (十三)-2. That row applies only if both vehicles failed to maintain a safe interval. "
            "The replay shows CuttingIn contributed most of the lateral closure. The duties and breaches needed "
            "to confirm an allocation remain unresolved."
        ),
    }
    (OUTPUT / "replay.json").write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    print({candidate["id"]: candidate["clearanceLowerBounds"] for candidate in alternatives})


if __name__ == "__main__":
    main()
