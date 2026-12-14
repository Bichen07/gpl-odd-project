"""Lane-center offsets from the hct_6 OpenDRIVE map."""

import math
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[3]
MAP = ROOT / "simulation/ros/src/scenario/data/resources/xodr/hct_6.xodr"

_roads = None


def _tag(element):
    return element.tag.rsplit("}", 1)[-1]


def _poly(record, distance):
    return record[0] + record[1] * distance + record[2] * distance**2 + record[3] * distance**3


def _load():
    global _roads
    if _roads is not None:
        return _roads
    roads = {}
    for road in ET.parse(MAP).getroot():
        if _tag(road) != "road":
            continue
        sections = []
        offsets = []
        geometries = []
        for child in road:
            if _tag(child) == "lanes":
                for item in child:
                    if _tag(item) == "laneOffset":
                        offsets.append((float(item.get("s")), _coeff(item)))
                    elif _tag(item) == "laneSection":
                        lanes = {}
                        for side in item:
                            for lane in side:
                                if _tag(lane) != "lane":
                                    continue
                                widths = [(float(width.get("sOffset")), _coeff(width))
                                          for width in lane if _tag(width) == "width"]
                                lanes[int(lane.get("id"))] = lane.get("type"), widths
                        sections.append((float(item.get("s")), lanes))
            elif _tag(child) == "planView":
                for geometry in child:
                    if _tag(geometry) != "geometry":
                        continue
                    kind = next(element for element in geometry)
                    geometries.append((float(geometry.get("s")), float(geometry.get("hdg")),
                                       float(geometry.get("length")), _tag(kind), kind))
        roads[int(road.get("id"))] = float(road.get("length")), offsets, sections, geometries
    _roads = roads
    return roads


def _coeff(element):
    return tuple(float(element.get(name)) for name in ("a", "b", "c", "d"))


def _piece(records, distance):
    chosen = records[0]
    for record in records:
        if record[0] <= distance:
            chosen = record
        else:
            break
    return _poly(chosen[1], distance - chosen[0])


def heading_at(road_id, station):
    length, _, _, geometries = _load()[road_id]
    station = min(max(station, 0), length)
    start, heading, size, kind, element = geometries[0]
    for geometry in geometries:
        if geometry[0] <= station:
            start, heading, size, kind, element = geometry
    distance = station - start
    if kind == "line":
        return heading
    if kind == "arc":
        return heading + float(element.get("curvature")) * distance
    if kind == "spiral":
        start_curvature = float(element.get("curvStart"))
        end_curvature = float(element.get("curvEnd"))
        return heading + start_curvature * distance + (end_curvature - start_curvature) * distance**2 / (2 * size)
    ratio = 0 if size == 0 else distance / size
    du = float(element.get("bU")) + 2 * float(element.get("cU")) * ratio + 3 * float(element.get("dU")) * ratio**2
    dv = float(element.get("bV")) + 2 * float(element.get("cV")) * ratio + 3 * float(element.get("dV")) * ratio**2
    return heading + math.atan2(dv, du)


def center_offset(road_id, lane_id, station):
    """Return the lane center's lateral offset from the road reference line, in meters."""
    length, offsets, sections, _ = _load()[road_id]
    station = min(max(station, 0), length)
    section_s, lanes = sections[0]
    for candidate_s, candidate in sections:
        if candidate_s <= station:
            section_s, lanes = candidate_s, candidate
    if lane_id not in lanes or lanes[lane_id][0] != "driving":
        raise KeyError(lane_id)
    sign = 1 if lane_id > 0 else -1
    total = 0
    step = sign
    lane = step
    while True:
        if lane not in lanes:
            break
        widths = lanes[lane][1]
        width = _piece(widths, station - section_s) if widths else 0
        total += width / 2 if lane == lane_id else width
        if lane == lane_id:
            break
        lane += step
    reference = _piece(offsets, station) if offsets else 0
    return reference + sign * total


def driving_lanes(road_id, station):
    length, _, sections, _ = _load()[road_id]
    station = min(max(station, 0), length)
    lanes = sections[0][1]
    for candidate_s, candidate in sections:
        if candidate_s <= station:
            lanes = candidate
    return [lane_id for lane_id, (kind, _) in lanes.items() if kind == "driving"]


def lateral_shift(road_id, lane_id, station, yaw, side):
    """Meters to the left of the vehicle's heading to reach the neighboring driving-lane center."""
    current = center_offset(road_id, lane_id, station)
    same_direction = math.cos(yaw - heading_at(road_id, station)) >= 0
    direction = 1 if (same_direction == (side == "left")) else -1
    choices = []
    for candidate in driving_lanes(road_id, station):
        if candidate == lane_id:
            continue
        center = center_offset(road_id, candidate, station)
        if (center - current) * direction > 0.3:
            choices.append((candidate, center))
    if not choices:
        raise KeyError(side)
    target = min(choices, key=lambda item: abs(item[1] - current))
    delta = target[1] - current
    return (delta if same_direction else -delta), target[0]
