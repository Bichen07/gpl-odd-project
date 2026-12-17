"""Decide whether a filled OpenSCENARIO allows other vehicles to keep their recorded motion."""

import ast
import csv
import json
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
_CLOSED_LOOP = {
    "externalController", "ACCController", "ALKSController",
    "ALKS_R157SM_Controller", "ECE_ALKS_RefDriverController",
}
_CONDITION = {
    "SimulationTimeCondition": "simulation time",
    "ReachPositionCondition": "reaching a position",
    "DistanceCondition": "distance along the route",
    "RelativeDistanceCondition": "gap to another vehicle",
    "TimeHeadwayCondition": "time headway",
    "TimeToCollisionCondition": "time to collision",
    "TraveledDistanceCondition": "traveled distance",
    "SpeedCondition": "speed",
    "StoryboardElementStateCondition": "a storyboard element state",
}
_RECORDS = Path(__file__).resolve().parents[3] / "simulation/ros/.cache/scenario_search/records"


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


def _controller(obj):
    for element in obj.iter():
        if tag(element) == "CatalogReference" and element.get("catalogName") == "ControllerCatalog":
            mode = next((child.get("value") for child in element.iter()
                         if tag(child) == "ParameterAssignment" and child.get("parameterRef") == "TestMode"), None)
            return element.get("entryName") or "", mode
        if tag(element) == "Controller" and element.get("name"):
            return element.get("name"), None
    return None, None


def _trigger_phrase(trigger):
    if trigger is None:
        return "no start condition"
    phrases = []
    for element in trigger.iter():
        label = _CONDITION.get(tag(element))
        if not label:
            continue
        detail = ", ".join(f"{key} {element.get(key)}" for key in (
            "entityRef", "value", "rule", "relativeDistanceType", "storyboardElementRef", "state",
        ) if element.get(key))
        phrases.append(f"{label} ({detail})" if detail else label)
    return "; ".join(phrases) if phrases else "a start condition with no named clock, position, or gap"


def _motion_phrase(event):
    names = []
    for element in event.iter():
        name = tag(element)
        if name in _MOTION or name in ("RelativeTargetSpeed", "RelativeTargetLane"):
            if name not in names:
                names.append(name)
    return names


def control_records(path):
    """Return (name, status, detail) for every entity in one OpenSCENARIO file."""
    root = ET.parse(path).getroot()
    entities = {}
    for obj in root.iter():
        if tag(obj) != "ScenarioObject" or not obj.get("name"):
            continue
        controller, mode = _controller(obj)
        entities[obj.get("name")] = {"controller": controller, "test_mode": mode, "motions": []}
    for group in root.iter():
        if tag(group) != "ManeuverGroup":
            continue
        actors = [item.get("entityRef") for item in children(group, "Actors")
                  for item in children(item, "EntityRef") if item.get("entityRef")]
        for event in group.iter():
            if tag(event) != "Event":
                continue
            motions = _motion_phrase(event)
            if not motions:
                continue
            trigger = next((child for child in event if tag(child) == "StartTrigger"), None)
            sentence = f"{', '.join(motions)}, starts when {_trigger_phrase(trigger)}"
            for actor in actors:
                entities.setdefault(actor, {"controller": None, "test_mode": None, "motions": []})
                entities[actor]["motions"].append(sentence)
    records = []
    for name, info in entities.items():
        controller = info["controller"]
        if controller in _CLOSED_LOOP:
            status = "closed_loop"
        elif info["motions"] or controller:
            status = "storyboard"
        else:
            status = "stationary"
        detail = [f"controller {controller}" if controller else "no controller"]
        if info["test_mode"] is not None:
            detail.append(f"TestMode {info['test_mode']}")
        if info["motions"]:
            detail.append("; ".join(info["motions"]))
        elif status == "stationary":
            detail.append("no motion action")
        records.append((name, status, ", ".join(detail)))
    return records


def _names_from_context(context):
    names = []
    for line in (context or "").splitlines():
        if "Agents" not in line or ":" not in line:
            continue
        for part in line.split(":", 1)[1].split(","):
            token = part.strip().split("(")[0].strip().strip("*")
            if token and token not in names:
                names.append(token)
    return names


def _pack_names(trial_dir, context):
    names = []
    path = Path(trial_dir) / "raw" / "cluster.json"
    if path.is_file():
        try:
            scene = json.loads(path.read_text(encoding="utf-8")).get("scene") or {}
            for agent in scene.get("agents") or []:
                name = str((agent or {}).get("name") or "").strip()
                if name and name not in names:
                    names.append(name)
        except (OSError, ValueError, TypeError):
            pass
    for name in _names_from_context(context):
        if name not in names:
            names.append(name)
    return names


def _trial_index(trial_dir):
    path = Path(trial_dir) / "raw" / "cluster.json"
    if not path.is_file():
        return None
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return None
    recording = doc.get("recording") or {}
    medoid = doc.get("medoid") or {}
    value = recording.get("trial_index", medoid.get("trial_index"))
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _named(name, known):
    return name in known or _ALIASES.get(name) in known


def agent_control_markdown(trial_dir, context="", records_dir=None):
    """One status line per agent, for the trial context the model already reads."""
    records_dir = Path(records_dir) if records_dir is not None else _RECORDS
    names = _pack_names(trial_dir, context)
    index = _trial_index(trial_dir)
    lines = ["## Agent control", ""]
    if index is None:
        lines.append("No scenario index was recorded. Every agent is `unknown`.")
        for name in names or ["Ego"]:
            lines.append(f"- {name}: `unknown`. No controller or start condition was supplied.")
        return "\n".join(lines)
    path = records_dir / f"scenario_{index}.xosc"
    if not path.is_file():
        lines.append(
            f"The filled scenario scenario_{index}.xosc was not available. "
            "Agents other than Ego are `unknown`."
        )
        shown = list(names)
        if "Ego" not in shown:
            shown.insert(0, "Ego")
        for name in shown:
            if name == "Ego":
                lines.append(
                    "- Ego: `closed_loop`. controller externalController. "
                    "This catalog gives Ego that controller. The filled file for this trial is missing, "
                    "so Ego's start conditions are not copied from it."
                )
            else:
                lines.append(
                    f"- {name}: `unknown`. No controller or start condition was supplied. "
                    "Do not invent a trigger from the trajectory."
                )
        return "\n".join(lines)
    records = control_records(path)
    known = {name for name, _, _ in records}
    lines.append(
        f"Read from scenario_{index}.xosc. Use the status on each line. "
        "Do not infer a different status from the motion."
    )
    for name, status, detail in records:
        lines.append(f"- {name}: `{status}`. {detail}.")
    for name in names:
        if not _named(name, known):
            lines.append(f"- {name}: `unknown`. The scenario file does not name this agent.")
    return "\n".join(lines)
