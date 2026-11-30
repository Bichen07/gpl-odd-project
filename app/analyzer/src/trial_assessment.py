"""Whole-trial evidence and deterministic collision triage."""
import itertools
import json
import math
import sys

from collision_comparison import DIMENSIONS, _overlap, evaluate
from selected_trial_analysis import build_selected_trial_analysis


def pair_geometry(left, right, first=DIMENSIONS, second=DIMENSIONS):
    a, b = ({row[0]: row[1:] for row in track} for track in (left, right))
    times = sorted(a.keys() & b.keys())
    contact = None
    closest = None
    earlier = None
    radius = (math.hypot(*first.values()) + math.hypot(*second.values())) / 2
    for t in times:
        x, y, heading = a[t]
        tx, ty, th = b[t]
        dx, dy = tx - x, ty - y
        distance = math.hypot(dx, dy)
        if closest is None or distance < closest["center_distance_m"]:
            closest = {"time_s": t, "center_distance_m": round(distance, 4),
                       "relative_lateral_m": round(-math.sin(heading) * dx + math.cos(heading) * dy, 4),
                       "relative_longitudinal_m": round(math.cos(heading) * dx + math.sin(heading) * dy, 4),
                       "heading_difference_deg": abs((math.degrees(th - heading) + 180) % 360 - 180)}
        if earlier is None and t >= times[-1] - 3:
            earlier = distance
        if contact is None and distance <= radius and _overlap(dict(x=x, y=y, heading=heading, **first),
                                                          dict(x=tx, y=ty, heading=th, **second)):
            contact = t
    covered = len(times) >= 3 and all(b - a <= .250000001 for a, b in zip(times, times[1:]))
    return contact, closest, covered, earlier


def motion_poses(track, footprint):
    return {t: dict(x=x, y=y, heading=yaw, velocity=math.hypot(x-px, y-py)/(t-prev), **footprint)
                for (prev, px, py, _), (t, x, y, yaw) in zip(track, track[1:])
                if .001 <= t-prev <= .250000001}


def estimate_actor_response(actors, pair, footprints, collision, settings, verified):
    result = []
    for actor, target in (pair, pair[::-1]):
        first, second = (motion_poses(actors.get(name, []), footprints.get(name, DIMENSIONS))
                         for name in (actor, target))
        times = sorted(t for t in first.keys() & second.keys() if t <= collision)
        estimate = evaluate(times, first, second, collision, settings)
        start = estimate["modeled_response_s"]
        speed = first[start]["velocity"] if start is not None else None
        braking = settings["brake_mps2"]
        result.append({
            "actor": actor, "target": target,
            "trigger_s": estimate["conflict_trigger_s"], "response_s": start,
            "stopping_distance_m": round(speed**2 / (2*braking), 3) if speed is not None and braking > 0 else None,
            "sampled_overlap": estimate["sampled_overlap"] if verified else None,
            "reason": estimate.get("reason"),
        })
    return result


def explain_contact_motion(actors, pair, contact_time):
    """Decompose lateral center separation on a fixed axis near contact."""
    reference, other = ("Ego", next(name for name in pair if name != "Ego")) if "Ego" in pair else pair
    a, b = ({row[0]: row[1:] for row in actors.get(name, [])} for name in (reference, other))
    window_s = 2.5
    times = sorted(t for t in a.keys() & b.keys()
                   if contact_time - window_s - 1e-8 <= t <= contact_time + 1e-8)
    if (len(times) < 3 or times[-1] - times[0] < 1 or contact_time - times[-1] > .11
            or any(y - x > .250000001 for x, y in zip(times, times[1:]))):
        return None
    start, end = times[0], times[-1]
    heading = a[start][2]
    lateral_x, lateral_y = -math.sin(heading), math.cos(heading)

    def lateral_delta(origin, destination):
        return ((destination[0] - origin[0]) * lateral_x
                + (destination[1] - origin[1]) * lateral_y)

    direction = 1 if lateral_delta(a[start], b[start]) >= 0 else -1
    gaps = [direction * lateral_delta(a[t], b[t]) for t in times]
    reference_delta = direction * lateral_delta(a[start], a[end])
    other_delta = -direction * lateral_delta(b[start], b[end])
    approach = sorted(
        [{"actor": reference, "closure_m": round(reference_delta, 3)},
         {"actor": other, "closure_m": round(other_delta, 3)}],
        key=lambda row: -row["closure_m"],
    )
    # A crossing of the reference axis makes a simple toward/away attribution misleading.
    lateral_approach = min(gaps) >= 0 and gaps[0] - gaps[-1] >= .5
    dominant = (approach[0]["actor"] if lateral_approach and
                approach[0]["closure_m"] - approach[1]["closure_m"] >= .25 else None)
    return {
        "method": "fixed-reference-lateral-closure/v1", "reference_actor": reference,
        "start_s": start, "end_s": end,
        "center_gap_start_m": round(math.hypot(b[start][0] - a[start][0], b[start][1] - a[start][1]), 3),
        "center_gap_end_m": round(math.hypot(b[end][0] - a[end][0], b[end][1] - a[end][1]), 3),
        "lateral_approach": lateral_approach, "dominant_lateral_actor": dominant,
        "lateral_start_m": round(gaps[0], 3), "lateral_end_m": round(gaps[-1], 3),
        "lateral_contributors": approach if lateral_approach else [],
    }


def lateral_interventions(actors, pair, footprints, approach, contact_time):
    """Hold each actor's lateral displacement independently on the same fixed axis."""
    start = approach["start_s"]
    reference = approach["reference_actor"]
    tracks = {
        name: [row for row in actors[name] if start <= row[0] <= contact_time]
        for name in pair
    }
    shared = set(row[0] for row in tracks[pair[0]]) & set(row[0] for row in tracks[pair[1]])
    if len(shared) < 3 or start not in shared or contact_time not in shared:
        return []
    heading = next(row[3] for row in tracks[reference] if row[0] == start)
    lateral_x, lateral_y = -math.sin(heading), math.cos(heading)
    results = []
    for actor, other in (pair, pair[::-1]):
        _, origin_x, origin_y, _ = next(row for row in tracks[actor] if row[0] == start)
        adjusted = []
        for t, x, y, yaw in tracks[actor]:
            lateral = (x - origin_x)*lateral_x + (y - origin_y)*lateral_y
            adjusted.append([t, x - lateral*lateral_x, y - lateral*lateral_y, yaw])
        contact, _, covered, _ = pair_geometry(adjusted, tracks[other], footprints[actor], footprints[other])
        if not covered:
            return []
        results.append({"actor": actor, "sampled_contact_s": contact})
    return results


def assess(trial, actors, annotations=None, outcome=None, detailed=True, verified_footprints=None,
           assumptions=None, medoid_context=None, selected_workflow=False, recorded_collision=None):
    annotations = annotations or []
    facts = []

    def fact(kind, label, status, actors=(), time_s=None, source=None, end_s=None):
        item = dict(id=f"e{len(facts)+1}", kind=kind, label=label, status=status,
                    actors=list(actors), time_s=time_s, source=source)
        if end_s is not None:
            item["end_s"] = end_s
        facts.append(item)
        return item

    contacts = {}
    interactions = []
    for item in annotations:
        name = item["actor"]
        if item["verb"] == "collision" and item["label"].startswith("Collision with "):
            other = item["label"][len("Collision with "):]
            if other == name or not other:
                continue
            pair = tuple(sorted([name, other]))
            key = (pair, item["time_s"])
            if key not in contacts:
                contacts[key] = fact("contact", " ↔ ".join(pair), "derived", pair, item["time_s"], item["source"])
        elif item["verb"] == "conflict":
            # This labeller defines interactions between Ego and the annotated actor.
            pair = ("Ego", name) if name != "Ego" else (name,)
            interactions.append(fact("interaction", item["label"], "derived", pair, item["time_s"], item["source"]))
    if outcome is not None:
        fact("outcome", "Trial outcome: pass" if outcome else "Trial outcome: fail",
             "exported", source="Selected analysis outcome export")

    geometry = {}
    approach_types = []
    verified_footprints = verified_footprints or {}
    for a, b in itertools.combinations(sorted(actors), 2):
        contact, closest, covered, earlier = pair_geometry(
            actors[a], actors[b])
        if a in verified_footprints and b in verified_footprints:
            contact, closest, covered, earlier = pair_geometry(
                actors[a], actors[b], verified_footprints[a], verified_footprints[b])
        geometry[(a,b)] = (contact, covered)
        if (selected_workflow and recorded_collision is True and covered and contact is not None and
                a in verified_footprints and b in verified_footprints and
                not any(key[0] == (a, b) for key in contacts)):
            contacts[((a, b), contact)] = fact("contact", " ↔ ".join((a, b)), "derived",
                                              (a, b), contact, "Verified selected replay footprint overlap")
        if contact is not None:
            verified = a in verified_footprints and b in verified_footprints
            if detailed:
                fact("sampled_overlap", "Sampled footprint overlap" if verified else "Overlap of assumed vehicle footprints",
                     "derived" if verified else "assumed_geometry", (a,b), contact, "Selected replay poses")
        if covered and closest and earlier is not None and closest["center_distance_m"] <= 8 and earlier - closest["center_distance_m"] > .5:
            lateral = closest["relative_lateral_m"]
            longitudinal = closest["relative_longitudinal_m"]
            angle = closest["heading_difference_deg"]
            if 35 <= angle <= 145:
                shape = "Crossing approach"
            elif angle < 35 and abs(lateral) < 1.5:
                shape = "Longitudinal approach"
            elif angle < 35:
                shape = "Lateral approach"
            else:
                shape = "Converging paths"
            approach_types.append(shape)
            if detailed:
                label = f"{shape} · center gap {closest['center_distance_m']:.2f} m · lateral {lateral:+.2f} m · longitudinal {longitudinal:+.2f} m relative to {a}"
                fact("contributor", label, "derived", (a,b), closest["time_s"], "Selected replay poses")

    baseline = []
    contact_explanations = []
    response_estimates = []
    if detailed:
        if selected_workflow:
            for name, track in sorted(actors.items()):
                speeds = motion_poses(track, DIMENSIONS)
                times = list(speeds)
                index = 0
                while index < len(times):
                    start = times[index]
                    index += 1
                    while index < len(times) and times[index] - start < 1.0:
                        index += 1
                    if index >= len(times):
                        break
                    end = times[index]
                    if any(b - a > .25 for a, b in zip(times, times[1:]) if start <= a < end):
                        continue
                    initial, final = (speeds[t]["velocity"] for t in (start, end))
                    change = final - initial
                    if abs(change) >= .6:
                        action = "Speeds up" if change > 0 else "Slows down"
                        fact("motion", f"{name} {action.lower()} from {initial:.1f} to {final:.1f} m/s",
                             "derived", (name,), start, "Selected replay poses", end)
        focus = [*contacts.values(), *interactions]
        participating = {name for event in focus for name in event["actors"]}
        for item in annotations:
            if item["verb"] in {"accelerating", "decelerating", "stopped", "turning_left", "turning_right", "changing_lane_left", "changing_lane_right"}:
                if item["actor"] in participating and any(
                    item["actor"] in event["actors"] and item["time_s"] <= event["time_s"]
                    and event["time_s"] - 6 <= item.get("end_s", item["time_s"])
                    for event in focus
                ):
                    fact("motion", item["label"], "derived", (item["actor"],), item["time_s"], item["source"], item.get("end_s"))
        for event in contacts.values():
            observed, covered = geometry.get(tuple(event["actors"]), (None, False))
            pair = tuple(event["actors"])
            shared = sorted(set(row[0] for row in actors.get(pair[0], [])) &
                            set(row[0] for row in actors.get(pair[1], [])))
            supported_window = bool(shared and shared[0] <= event["time_s"] <= shared[-1] + .1)
            interval = max((y-x for x,y in zip(shared, shared[1:])), default=0)
            same_contact = observed is not None and abs(observed - event["time_s"]) <= interval + 1e-8
            verified = all(name in verified_footprints for name in pair) and covered and supported_window and same_contact
            status = "verified" if verified else "not_reproduced" if covered and supported_window and not same_contact else "unverified"
            baseline.append(dict(evidence_id=event["id"], status=status, sampled_time_s=observed))
            if assumptions is not None:
                response_estimates.append(dict(contact_evidence_id=event["id"], baseline_verified=verified,
                    estimates=estimate_actor_response(actors, pair, verified_footprints, event["time_s"], assumptions, verified)))
            if medoid_context:
                for row in medoid_context["samples"]:
                    if "Ego" not in pair or row["target"] not in pair or row["target"] == "Ego":
                        continue
                    if event["time_s"] - 3 <= row["time_s"] <= event["time_s"]:
                        fact("archived_geometry", f"Archived vehicle boundary clearance {row['clearance_m']:.2f} m",
                             "derived", pair, row["time_s"], medoid_context["source"])
                    if row.get("action_context") and event["time_s"] - 6 <= row["time_s"] <= event["time_s"]:
                        fact("archived_action_context", row["action_context"], "derived", pair,
                             row["time_s"], medoid_context["source"])
            approach = explain_contact_motion(actors, pair, event["time_s"])
            if approach is not None:
                if approach["lateral_approach"]:
                    if verified:
                        alternatives = lateral_interventions(actors, pair, verified_footprints, approach, observed)
                        if alternatives:
                            approach["lateral_counterfactual"] = {
                                "method": "hold-lateral-displacement/v1", "end_s": observed,
                                "alternatives": alternatives,
                                "single_actor": next(
                                    (row["actor"] for row in alternatives if row["sampled_contact_s"] is None),
                                    None,
                                ) if sum(row["sampled_contact_s"] is None for row in alternatives) == 1 else None,
                            }
                            single = approach["lateral_counterfactual"]["single_actor"]
                            if single:
                                hold_label = (f"Holding {single}'s lateral path removes the sampled contact "
                                              "and holding the other actor's leaves it")
                            elif all(row["sampled_contact_s"] is None for row in alternatives):
                                hold_label = "Holding either actor's lateral path removes the sampled contact"
                            elif all(row["sampled_contact_s"] is not None for row in alternatives):
                                hold_label = "Holding either actor's lateral path leaves the sampled contact"
                            else:
                                hold_label = None
                            if hold_label:
                                fact("contributor", hold_label, "derived", pair, event["time_s"], "Selected replay poses")
                    label = (f"Lateral separation narrowed from {approach['lateral_start_m']:.2f} m "
                             f"to {approach['lateral_end_m']:.2f} m")
                    dominant = approach["dominant_lateral_actor"]
                    if dominant:
                        label += f"; {dominant} contributed the larger measured lateral movement"
                    motion_fact = fact("contributor", label, "derived", pair, approach["end_s"],
                                       "Selected replay poses")
                    approach["motion_evidence_id"] = motion_fact["id"]
                contact_explanations.append(dict(contact_evidence_id=event["id"], **approach))
        for name in sorted(set(actors) | {a for item in facts for a in item["actors"]}):
            relevant = [item for item in facts if name in item["actors"] and item["kind"] in
                        {"contact", "interaction", "sampled_overlap", "contributor"}]
            sufficient = name in actors and any(name in pair and covered for pair, (_, covered) in geometry.items())
            if not relevant:
                fact("actor_status", "No conflict found in available evidence" if sufficient else "Motion coverage unavailable",
                     "derived" if sufficient else "unavailable", (name,))

    return dict(schema_version="trial-assessment/v1", trial=trial, facts=facts,
                approach_types=sorted(set(approach_types)),
                baseline=baseline, contact_explanations=contact_explanations,
                assumptions=assumptions, response_estimates=response_estimates,
                context_provenance=({key: medoid_context[key] for key in ("source", "sha256")}
                                    if medoid_context else None),
                counts={"actor_pairs": len(geometry),
                "covered_pairs": sum(covered for _, covered in geometry.values()),
                "indexed_contacts": len(contacts), "indexed_interactions": len(interactions),
                "sampled_overlap_pairs": sum(time is not None for time, _ in geometry.values())},
                missing=["Historical detection and response commands",
                         *(["Run-verified vehicle footprints and reference points"] if not verified_footprints else []),
                         "Road geometry and priority rules where relevant"], finding="contributing_actions_unconfirmed")


if __name__ == "__main__":
    inputs = json.load(sys.stdin)
    motion_hash = inputs.pop("motion_sha256", None)
    report = assess(**inputs)
    if motion_hash:
        report["selected_analysis"] = build_selected_trial_analysis(report, inputs["actors"], motion_hash)
    print(json.dumps(report, allow_nan=False))
