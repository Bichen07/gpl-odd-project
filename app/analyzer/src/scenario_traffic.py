"""Decide whether a filled OpenSCENARIO allows other vehicles to keep their recorded motion."""

import ast
import csv
import math
from dataclasses import dataclass
import re
from pathlib import Path
import xml.etree.ElementTree as ET


class FrozenTrafficRefused(ValueError):
    pass


class MissingFilledScenario(FrozenTrafficRefused):
    pass


@dataclass(frozen=True)
class TrafficScript:
    earliest: float
    note: str
    scenario_bytes: bytes


_MOTION = {
    "SpeedAction", "LaneChangeAction", "LaneOffsetAction", "AcquirePositionAction",
    "AssignRouteAction", "FollowTrajectoryAction", "SpeedProfileAction",
}
_RELATIVE = {
    "RelativeTargetSpeed", "RelativeTargetLane", "LongitudinalDistanceAction", "LateralDistanceAction",
    "RelativeLanePosition", "RelativeObjectPosition", "RelativeWorldPosition", "RelativeRoadPosition",
}
_ELEMENT = {"act": "Act", "event": "Event", "action": "Action", "maneuver": "Maneuver"}
_ALIASES = {"Opposite": "Oncoming", "Oncoming": "Opposite"}


def tag(element):
    return element.tag.rsplit("}", 1)[-1]


def children(element, name):
    return [child for child in element if tag(child) == name]


def filled_scenario(records_dir, csv_name):
    match = re.fullmatch(r"esmini_\d+_(\d+)\.csv", csv_name)
    if not match:
        raise FrozenTrafficRefused("The recording name does not identify a filled scenario.")
    path = Path(records_dir) / f"scenario_{match.group(1)}.xosc"
    if not path.is_file():
        raise MissingFilledScenario(
            f"The filled scenario {path.name} is not in this workspace. "
            "Avoidance was not generated, because the other vehicles' reaction to Ego is unknown."
        )
    return path


def load_samples(path):
    samples = {}
    with Path(path).open(newline="") as source:
        source.readline()
        source.readline()
        for row in csv.reader(source, skipinitialspace=True):
            if len(row) < 14:
                continue
            sample = (
                float(row[0]), float(row[3]), float(row[4]), int(float(row[9])),
                int(float(row[10])), float(row[11]), float(row[13]),
            )
            samples.setdefault(row[2], []).append(sample)
    return samples


def _parameters(root):
    values = {}
    for element in root.iter():
        if tag(element) == "ParameterDeclaration" and element.get("name"):
            values[element.get("name")] = element.get("value") or "0"
    return values


def _number(text, parameters, depth=0):
    if depth > 8:
        raise FrozenTrafficRefused("A scenario parameter refers to itself.")
    raw = (text or "").strip()
    if raw.startswith("${") and raw.endswith("}"):
        expression = re.sub(
            r"\$([A-Za-z_][A-Za-z0-9_]*)",
            lambda match: repr(_number(parameters.get(match.group(1)), parameters, depth + 1)),
            raw[2:-1],
        )
        if "$" in expression:
            raise FrozenTrafficRefused(f"Scenario expression {raw} uses an undefined parameter.")
        tree = ast.parse(expression, mode="eval")
        allowed = (ast.Expression, ast.BinOp, ast.UnaryOp, ast.Constant, ast.Add, ast.Sub, ast.Mult, ast.Div, ast.USub, ast.UAdd, ast.Load)
        if any(not isinstance(node, allowed) for node in ast.walk(tree)):
            raise FrozenTrafficRefused(f"Scenario expression {raw} is not a plain speed or position calculation.")
        return float(eval(compile(tree, "<scenario>", "eval"), {"__builtins__": {}}))
    if raw.startswith("$"):
        if raw[1:] not in parameters:
            raise FrozenTrafficRefused(f"Scenario parameter {raw} is not defined.")
        return _number(parameters[raw[1:]], parameters, depth + 1)
    try:
        return float(raw)
    except ValueError as error:
        raise FrozenTrafficRefused(f"Scenario value {raw} is not a number.") from error


def _track(samples, name):
    if name in samples:
        return samples[name]
    return samples.get(_ALIASES.get(name, ""), [])


def _first_time(samples, leaf):
    ego = _track(samples, "Ego")
    hit = None
    if leaf["kind"] == "world":
        for row in ego:
            if math.hypot(row[1] - leaf["x"], row[2] - leaf["y"]) <= leaf["tolerance"]:
                hit = row[0]
                break
    elif leaf["kind"] == "lane":
        for row in ego:
            if (row[3] == leaf["road"] and row[4] == leaf["lane"]
                    and abs(row[6] - leaf["s"]) <= leaf["tolerance"]
                    and abs(row[5] - leaf["offset"]) <= leaf["tolerance"]):
                hit = row[0]
                break
    else:
        other = _track(samples, leaf["actor"])
        by_time = {row[0]: row for row in other}
        for row in ego:
            partner = by_time.get(row[0])
            if partner is None:
                continue
            distance = math.hypot(row[1] - partner[1], row[2] - partner[2])
            rule = leaf["rule"]
            if ((rule == "lessThan" and distance < leaf["value"])
                    or (rule == "greaterThan" and distance > leaf["value"])
                    or (rule == "lessOrEqual" and distance <= leaf["value"])
                    or (rule == "greaterOrEqual" and distance >= leaf["value"])
                    or (rule == "equalTo" and abs(distance - leaf["value"]) <= 0.05)):
                hit = row[0]
                break
    if hit is None:
        raise FrozenTrafficRefused(
            "Ego never reaches the storyboard trigger in this recording, so the other vehicles' recorded motion cannot be checked."
        )
    return hit + leaf["delay"]


def _elements(root):
    found = {}
    for element in root.iter():
        kind = tag(element)
        name = element.get("name")
        if name and kind in _ELEMENT.values():
            found.setdefault((kind, name), []).append(element)
    return found


def _lookup(elements, kind, name):
    matches = elements.get((kind, name), [])
    if len(matches) != 1:
        raise FrozenTrafficRefused(
            f"The scenario trigger {name} cannot be checked because its storyboard element is missing or duplicated."
        )
    return matches[0]


def _leaf_from_entity(condition, parameters):
    entity = next((child for child in condition.iter() if tag(child) == "EntityCondition"), None)
    if entity is None or len(entity) == 0:
        return None
    check = entity[0]
    name = tag(check)
    delay = _number(condition.get("delay") or "0", parameters)
    if name == "ReachPositionCondition":
        tolerance = _number(check.get("tolerance"), parameters)
        position = next(child for child in check if tag(child) == "Position")
        target = position[0]
        if tag(target) == "WorldPosition":
            return {"kind": "world", "x": _number(target.get("x"), parameters), "y": _number(target.get("y"), parameters),
                    "tolerance": tolerance, "delay": delay}
        if tag(target) == "LanePosition":
            return {"kind": "lane", "road": int(_number(target.get("roadId"), parameters)),
                    "lane": int(_number(target.get("laneId"), parameters)),
                    "s": _number(target.get("s"), parameters),
                    "offset": _number(target.get("offset") or "0", parameters),
                    "tolerance": tolerance, "delay": delay}
        raise FrozenTrafficRefused("An Ego trigger uses a position this check cannot measure against the recording.")
    if name == "RelativeDistanceCondition":
        return {"kind": "gap", "actor": check.get("entityRef") or "", "rule": check.get("rule") or "",
                "value": _number(check.get("value"), parameters), "delay": delay}
    if name in {"StandStillCondition", "SpeedCondition", "DistanceCondition", "TimeToCollisionCondition"}:
        raise FrozenTrafficRefused("An Ego trigger uses a condition this check cannot time against the recording.")
    return None


def _referenced_trigger(condition, elements):
    state = next((element for element in condition.iter() if tag(element) == "StoryboardElementStateCondition"), None)
    if state is None:
        return None
    kind = _ELEMENT.get(state.get("storyboardElementType") or "")
    if kind is None:
        raise FrozenTrafficRefused("A storyboard trigger names an element this check cannot follow.")
    start = next((child for child in _lookup(elements, kind, state.get("storyboardElementRef") or "")
                  if tag(child) == "StartTrigger"), None)
    if start is None:
        raise FrozenTrafficRefused("A storyboard trigger has no start condition to check.")
    return start


def _group_time(group, samples, elements, parameters, depth):
    # Conditions in one group are all required. A group that never watches Ego can start without Ego.
    if depth > 6:
        raise FrozenTrafficRefused("The scenario trigger chain is too deep to check.")
    times = []
    for condition in children(group, "Condition"):
        start = _referenced_trigger(condition, elements)
        if start is not None:
            commit = _trigger_time(start, samples, elements, parameters, depth + 1)
            if commit is not None:
                times.append(commit)
            continue
        entity = next((element for element in condition if tag(element) == "ByEntityCondition"), None)
        if entity is None:
            continue
        actors = [item.get("entityRef") for item in entity.iter() if tag(item) == "EntityRef"]
        distance = next((item for item in entity.iter() if tag(item) == "RelativeDistanceCondition"), None)
        watches_ego = "Ego" in actors or (distance is not None and distance.get("entityRef") == "Ego")
        if not watches_ego:
            continue
        leaf = _leaf_from_entity(condition, parameters)
        if leaf is None:
            raise FrozenTrafficRefused("An Ego trigger uses a condition this check cannot time against the recording.")
        times.append(_first_time(samples, leaf))
    if not times:
        return None
    return max(times)


def _trigger_time(trigger, samples, elements, parameters, depth):
    # Condition groups are alternatives. The script no longer depends on Ego once any group has committed.
    groups = children(trigger, "ConditionGroup")
    if not groups:
        raise FrozenTrafficRefused("A vehicle motion has no start trigger to check.")
    times = []
    for group in groups:
        commit = _group_time(group, samples, elements, parameters, depth)
        if commit is None:
            return None
        times.append(commit)
    return min(times)


def _motion_event(event):
    names = {tag(element) for element in event.iter()}
    if names & _RELATIVE:
        raise FrozenTrafficRefused("A vehicle other than Ego has a speed or position that follows another vehicle.")
    return bool(names & _MOTION)


def inspect_scenario(path, samples):
    """Return the earliest Ego change that leaves the other vehicles' script unchanged."""
    path = Path(path)
    payload = path.read_bytes()
    root = ET.fromstring(payload)
    parameters = _parameters(root)
    for private in root.iter():
        if tag(private) != "Private" or private.get("entityRef") in (None, "Ego"):
            continue
        if any(tag(element) in _RELATIVE for element in private.iter()):
            raise FrozenTrafficRefused(
                f"{private.get('entityRef')} has a speed or position that follows another vehicle. "
                "A frozen recording would be the wrong traffic."
            )
    scripted = False
    for obj in root.iter():
        if tag(obj) != "ScenarioObject" or obj.get("name") in (None, "Ego"):
            continue
        for controller in obj.iter():
            if tag(controller) != "ObjectController":
                continue
            reference = next((element for element in controller.iter()
                              if tag(element) == "CatalogReference" and element.get("catalogName") == "ControllerCatalog"), None)
            if reference is None:
                raise FrozenTrafficRefused(f"{obj.get('name')} has a controller this check does not recognize.")
            entry = reference.get("entryName") or ""
            if entry != "followRoute":
                raise FrozenTrafficRefused(
                    f"{obj.get('name')} uses {entry}, which can change speed or lane because of Ego. "
                    "A frozen recording would be the wrong traffic."
                )
            mode = next((element.get("value") for element in reference.iter()
                         if tag(element) == "ParameterAssignment" and element.get("parameterRef") == "TestMode"), None)
            if str(mode).lower() != "true":
                raise FrozenTrafficRefused(
                    f"{obj.get('name')} uses followRoute without test mode, so esmini can brake or change lane near another vehicle."
                )
            scripted = True
    elements = _elements(root)
    commit_times = []
    for act in root.iter():
        if tag(act) != "Act":
            continue
        act_trigger = next((child for child in act if tag(child) == "StartTrigger"), None)
        for group in children(act, "ManeuverGroup"):
            if group.get("selectTriggeringEntities") == "true":
                raise FrozenTrafficRefused("A maneuver selects its actors from the trigger, so their motion can follow Ego.")
            actors = [item.get("entityRef") for item in children(group, "Actors") for item in children(item, "EntityRef")]
            if not any(actor and actor != "Ego" for actor in actors):
                continue
            for event in group.iter():
                if tag(event) != "Event" or not _motion_event(event):
                    continue
                trigger = next((child for child in event if tag(child) == "StartTrigger"), act_trigger)
                if trigger is None:
                    raise FrozenTrafficRefused("A vehicle motion has no start trigger to check.")
                commit = _trigger_time(trigger, samples, elements, parameters, 0)
                if commit is not None:
                    commit_times.append(commit)
    earliest = max(commit_times) if commit_times else 0.0
    if commit_times:
        note = (
            f"The other vehicles' script commits at {earliest:.2f} s, when Ego reaches the storyboard trigger. "
            "Avoidance changes start at or after that time."
        )
    elif scripted:
        note = "followRoute is in test mode, and no other vehicle's motion waits on Ego."
    else:
        note = "The filled scenario gives the other vehicles absolute speeds and routes. No motion action waits on Ego."
    return TrafficScript(earliest, note, payload)
