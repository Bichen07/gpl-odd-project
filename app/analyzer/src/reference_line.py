"""Body overlap against an OpenDRIVE reference line.

The line is the geometric centerline (lane id 0), not a painted marking.
Positive signed distance is to the left of the reference direction.
The right side travels with that direction; the left side travels against it.
"""
from __future__ import annotations

import csv
import math
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
import pandas as pd

# Trajectory CSV has no length or width. This is the rectangle the context
# sentence uses, and it says "default".
DEFAULT_WIDTH_M = 2.0
DEFAULT_LENGTH_M = 4.5
HEADING_MATCH_DEG = 60.0
# Prefer the trajectory road when its centerline is this close.
ROAD_PREFER_M = 12.0
ROAD_MAX_M = 20.0

_POLY_CACHE: Dict[str, Dict[int, List[np.ndarray]]] = {}


def _wrap_deg(d: float) -> float:
    return (d + 180.0) % 360.0 - 180.0


def heading_to_deg(h: float) -> float:
    """Match kinematics_context: values inside ±(2π+0.5) are radians."""
    if abs(float(h)) <= 2 * math.pi + 0.5:
        return math.degrees(float(h))
    return float(h)


@dataclass(frozen=True)
class ReferenceHit:
    road_id: int
    signed_m: float
    tangent_deg: float
    foot_x: float
    foot_y: float


@dataclass(frozen=True)
class ReferenceCrossing:
    road_id: int
    signed_m: float
    opposite_fraction: float
    heading_matches: bool
    width_m: float
    length_m: float
    size_is_default: bool
    side: str  # "left" or "right"
    on_line: bool


def load_reference_polylines(map_tracks_csv: str) -> Dict[int, List[np.ndarray]]:
    """Lane-0 polylines keyed by road id. Each array is Nx2 in file order."""
    if map_tracks_csv in _POLY_CACHE:
        return _POLY_CACHE[map_tracks_csv]
    out: Dict[int, List[List[Tuple[float, float]]]] = {}
    current_road: Optional[int] = None
    collecting = False
    points: List[Tuple[float, float]] = []

    def flush() -> None:
        nonlocal points
        if current_road is not None and len(points) >= 2:
            out.setdefault(current_road, []).append(points)
        points = []

    with open(map_tracks_csv, encoding="utf-8") as f:
        reader = csv.reader(f, skipinitialspace=True)
        for row in reader:
            if not row:
                continue
            if row[0] == "lane":
                flush()
                collecting = False
                current_road = None
                try:
                    road_id = int(row[1])
                    lane_id = int(row[3])
                except (IndexError, ValueError):
                    continue
                if lane_id == 0:
                    current_road = road_id
                    collecting = True
                continue
            if not collecting:
                continue
            try:
                points.append((float(row[0]), float(row[1])))
            except (IndexError, ValueError):
                continue
        flush()
    packed = {
        road: [np.asarray(poly, dtype=float) for poly in polys]
        for road, polys in out.items()
    }
    _POLY_CACHE[map_tracks_csv] = packed
    return packed


def _nearest_on_polyline(
    x: float, y: float, poly: np.ndarray
) -> Optional[Tuple[float, float, float, float, float]]:
    """Return (dist2, signed_m, tangent_deg, foot_x, foot_y)."""
    best: Optional[Tuple[float, float, float, float, float]] = None
    for i in range(len(poly) - 1):
        ax, ay = float(poly[i, 0]), float(poly[i, 1])
        bx, by = float(poly[i + 1, 0]), float(poly[i + 1, 1])
        dx, dy = bx - ax, by - ay
        length2 = dx * dx + dy * dy
        if length2 < 1e-8:
            continue
        t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / length2))
        px, py = ax + t * dx, ay + t * dy
        dist2 = (x - px) ** 2 + (y - py) ** 2
        seg = math.sqrt(length2)
        nx, ny = -dy / seg, dx / seg
        signed = (x - px) * nx + (y - py) * ny
        tangent = math.degrees(math.atan2(dy, dx))
        if best is None or dist2 < best[0]:
            best = (dist2, signed, tangent, px, py)
    return best


def nearest_reference(
    x: float,
    y: float,
    polylines: Dict[int, List[np.ndarray]],
    road_id: Optional[int] = None,
) -> Optional[ReferenceHit]:
    def search(roads: Sequence[int]) -> Optional[ReferenceHit]:
        best: Optional[Tuple[float, ReferenceHit]] = None
        for rid in roads:
            for poly in polylines.get(int(rid), []):
                hit = _nearest_on_polyline(x, y, poly)
                if hit is None:
                    continue
                if best is None or hit[0] < best[0]:
                    best = (
                        hit[0],
                        ReferenceHit(int(rid), hit[1], hit[2], hit[3], hit[4]),
                    )
        return None if best is None else best[1]

    if road_id is not None and int(road_id) in polylines:
        preferred = search([int(road_id)])
        if preferred is not None and abs(preferred.signed_m) <= ROAD_PREFER_M:
            return preferred
    found = search(list(polylines.keys()))
    if found is None or abs(found.signed_m) > ROAD_MAX_M:
        return None
    return found


def rectangle_vertices(
    x: float, y: float, heading_deg: float, length: float, width: float
) -> List[Tuple[float, float]]:
    hl, hw = length / 2.0, width / 2.0
    rad = math.radians(heading_deg)
    cos_h, sin_h = math.cos(rad), math.sin(rad)
    verts: List[Tuple[float, float]] = []
    for lx, ly in ((-hl, -hw), (hl, -hw), (hl, hw), (-hl, hw)):
        verts.append((x + lx * cos_h - ly * sin_h, y + lx * sin_h + ly * cos_h))
    return verts


def _left_normal(tangent_deg: float) -> Tuple[float, float]:
    rad = math.radians(tangent_deg)
    return -math.sin(rad), math.cos(rad)


def _signed(px: float, py: float, foot: Tuple[float, float], tangent_deg: float) -> float:
    nx, ny = _left_normal(tangent_deg)
    return (px - foot[0]) * nx + (py - foot[1]) * ny


def split_other_side(
    verts: Sequence[Tuple[float, float]],
    foot: Tuple[float, float],
    tangent_deg: float,
    center_signed: float,
) -> Tuple[float, List[List[Tuple[float, float]]]]:
    """Fraction of the polygon on the side opposite the center, and those rings."""
    signs = [_signed(px, py, foot, tangent_deg) for px, py in verts]
    if min(signs) >= -1e-4 or max(signs) <= 1e-4:
        return 0.0, []
    try:
        from shapely.geometry import LineString, Polygon
        from shapely.ops import split
    except ImportError:
        return _grid_fraction(verts, foot, tangent_deg, center_signed), []

    poly = Polygon(verts)
    if not poly.is_valid:
        poly = poly.buffer(0)
    total = float(poly.area)
    if total <= 1e-8:
        return 0.0, []
    rad = math.radians(tangent_deg)
    ux, uy = math.cos(rad), math.sin(rad)
    span = 80.0
    line = LineString(
        [
            (foot[0] - ux * span, foot[1] - uy * span),
            (foot[0] + ux * span, foot[1] + uy * span),
        ]
    )
    try:
        parts = list(split(poly, line).geoms)
    except Exception:
        return _grid_fraction(verts, foot, tangent_deg, center_signed), []
    other_positive = center_signed < 0
    rings: List[List[Tuple[float, float]]] = []
    other = 0.0
    for geom in parts:
        if geom.geom_type == "Polygon":
            geoms = [geom]
        elif geom.geom_type == "MultiPolygon":
            geoms = list(geom.geoms)
        else:
            continue
        for g in geoms:
            c = g.representative_point()
            s = _signed(float(c.x), float(c.y), foot, tangent_deg)
            on_other = s > 0 if other_positive else s < 0
            if on_other:
                other += float(g.area)
                rings.append([(float(px), float(py)) for px, py in g.exterior.coords])
    if not rings:
        return _grid_fraction(verts, foot, tangent_deg, center_signed), []
    return other / total, rings


def _grid_fraction(
    verts: Sequence[Tuple[float, float]],
    foot: Tuple[float, float],
    tangent_deg: float,
    center_signed: float,
) -> float:
    try:
        from shapely.geometry import Point, Polygon
    except ImportError:
        return 0.0
    poly = Polygon(verts)
    if not poly.is_valid:
        poly = poly.buffer(0)
    minx, miny, maxx, maxy = poly.bounds
    other_positive = center_signed < 0
    hit = 0
    other = 0
    for i in range(24):
        for j in range(24):
            px = minx + (i + 0.5) / 24.0 * (maxx - minx)
            py = miny + (j + 0.5) / 24.0 * (maxy - miny)
            if not poly.covers(Point(px, py)):
                continue
            hit += 1
            s = _signed(px, py, foot, tangent_deg)
            if (s > 0) == other_positive:
                other += 1
    if hit == 0:
        return 0.0
    return other / hit


def _side_and_match(signed_m: float, heading_deg: float, tangent_deg: float) -> Tuple[str, bool, bool]:
    err_right = abs(_wrap_deg(heading_deg - tangent_deg))
    err_left = abs(_wrap_deg(heading_deg - (tangent_deg + 180.0)))
    on_line = abs(signed_m) < 0.05
    if on_line:
        if err_right <= err_left:
            return "right", err_right <= HEADING_MATCH_DEG, True
        return "left", err_left <= HEADING_MATCH_DEG, True
    if signed_m < 0:
        return "right", err_right <= HEADING_MATCH_DEG, False
    return "left", err_left <= HEADING_MATCH_DEG, False


def measure_crossing(
    x: float,
    y: float,
    heading_deg: float,
    length: float,
    width: float,
    *,
    polylines: Dict[int, List[np.ndarray]],
    road_id: Optional[int],
    size_is_default: bool,
) -> Optional[ReferenceCrossing]:
    hit = nearest_reference(x, y, polylines, road_id)
    if hit is None:
        return None
    verts = rectangle_vertices(x, y, heading_deg, length, width)
    fraction, _rings = split_other_side(
        verts, (hit.foot_x, hit.foot_y), hit.tangent_deg, hit.signed_m
    )
    side, matches, on_line = _side_and_match(hit.signed_m, heading_deg, hit.tangent_deg)
    return ReferenceCrossing(
        road_id=hit.road_id,
        signed_m=hit.signed_m,
        opposite_fraction=fraction,
        heading_matches=matches,
        width_m=width,
        length_m=length,
        size_is_default=size_is_default,
        side=side,
        on_line=on_line,
    )


def other_side_rings(
    verts: Sequence[Tuple[float, float]],
    x: float,
    y: float,
    road_id: Optional[int],
    polylines: Dict[int, List[np.ndarray]],
) -> List[List[Tuple[float, float]]]:
    """Part of an already-drawn rectangle that lies across the reference line."""
    hit = nearest_reference(x, y, polylines, road_id)
    if hit is None:
        return []
    _fraction, rings = split_other_side(
        verts, (hit.foot_x, hit.foot_y), hit.tangent_deg, hit.signed_m
    )
    return rings


def body_size(row: pd.Series) -> Tuple[float, float, bool]:
    """Measured width and length, or the 2.0×4.5 m default."""
    width = row.get("width") if hasattr(row, "get") else None
    length = row.get("length") if hasattr(row, "get") else None
    try:
        w = float(width)
        ln = float(length)
    except (TypeError, ValueError):
        return DEFAULT_WIDTH_M, DEFAULT_LENGTH_M, True
    if not math.isfinite(w) or not math.isfinite(ln) or w < 0.5 or ln < 1.0:
        return DEFAULT_WIDTH_M, DEFAULT_LENGTH_M, True
    return w, ln, False


def _normalize_traj(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    rename = {}
    if "trackId" in out.columns and "track_id" not in out.columns:
        rename["trackId"] = "track_id"
    if "h" in out.columns and "heading" not in out.columns:
        rename["h"] = "heading"
    if rename:
        out = out.rename(columns=rename)
    return out


def _row_at(df: pd.DataFrame, track_id: int, t: float) -> Optional[pd.Series]:
    sub = df[df["track_id"].astype(int) == int(track_id)]
    if sub.empty:
        return None
    times = sub["time"].to_numpy(dtype=float)
    i = int(np.argmin(np.abs(times - float(t))))
    if abs(float(times[i]) - float(t)) > 0.15:
        return None
    return sub.iloc[i]


def format_reference_line(crossings: Sequence[Tuple[str, ReferenceCrossing]]) -> Optional[str]:
    shown: List[Tuple[str, ReferenceCrossing, int]] = []
    for name, crossing in crossings:
        pct = int(round(crossing.opposite_fraction * 100))
        if pct < 1:
            continue
        shown.append((name, crossing, pct))
    if not shown:
        return None
    roads = {c.road_id for _, c, _ in shown}

    def one(name: str, c: ReferenceCrossing, pct: int) -> str:
        if c.on_line:
            where = "center on the line"
        else:
            where = f"center {abs(c.signed_m):.2f} m on the {c.side}"
        size = f"{c.width_m:.1f}×{c.length_m:.1f} m"
        if c.size_is_default:
            size += " default"
        match = (
            "heading matches that side"
            if c.heading_matches
            else "heading is against that side"
        )
        road = "" if len(roads) == 1 else f", road {c.road_id}"
        return (
            f"{name} {where}{road}, about {pct}% of the {size} body across the line, {match}"
        )

    body = "; ".join(one(name, c, pct) for name, c, pct in shown)
    if len(roads) == 1:
        road_id = next(iter(roads))
        head = (
            f"Reference line of road {road_id} "
            "(geometric centerline, not a painted double-yellow line): "
        )
    else:
        head = "Reference line (geometric centerline, not a painted double-yellow line): "
    return head + body + "."


def reference_line_sentence(
    traj_df: pd.DataFrame,
    t: float,
    actors: Sequence[Tuple[int, str, bool]],
    map_tracks_csv: Optional[str],
    *,
    gate_m: float = 40.0,
) -> Optional[str]:
    """One sentence for actors whose body crosses the reference line.

    ``actors`` is (track id, display name, always). Actors with always False
    are skipped when their center is more than ``gate_m`` from Ego.
    """
    if not map_tracks_csv or traj_df is None or getattr(traj_df, "empty", True):
        return None
    try:
        polylines = load_reference_polylines(map_tracks_csv)
    except OSError:
        return None
    if not polylines:
        return None
    df = _normalize_traj(traj_df)
    ego = _row_at(df, 0, t)
    crossings: List[Tuple[str, ReferenceCrossing]] = []
    seen = set()
    for track_id, name, always in actors:
        if track_id in seen:
            continue
        seen.add(track_id)
        row = ego if int(track_id) == 0 else _row_at(df, int(track_id), t)
        if row is None:
            continue
        if not always and ego is not None and int(track_id) != 0:
            d = math.hypot(float(row["x"]) - float(ego["x"]), float(row["y"]) - float(ego["y"]))
            if d > float(gate_m):
                continue
        width, length, is_default = body_size(row)
        road = row.get("road_id")
        try:
            road_id = int(road) if road is not None and not (isinstance(road, float) and math.isnan(road)) else None
        except (TypeError, ValueError):
            road_id = None
        crossing = measure_crossing(
            float(row["x"]),
            float(row["y"]),
            heading_to_deg(float(row.get("heading", 0.0))),
            length,
            width,
            polylines=polylines,
            road_id=road_id,
            size_is_default=is_default,
        )
        if crossing is not None:
            crossings.append((name, crossing))
    return format_reference_line(crossings)


def reference_station(
    points: Sequence[Tuple[float, float, Optional[int]]],
    polylines: Dict[int, List[np.ndarray]],
) -> Optional[ReferenceHit]:
    """Foot of the reference line between the two vehicles closest to it.

    A far vehicle, such as a parked car, is left out so the marker sits in
    the gap beside the line instead of on top of one box.
    """
    ranked: List[Tuple[float, float, float, Optional[int]]] = []
    for x, y, road_id in points:
        hit = nearest_reference(x, y, polylines, road_id)
        if hit is None:
            continue
        ranked.append((abs(hit.signed_m), x, y, hit.road_id))
    if not ranked:
        return None
    ranked.sort(key=lambda item: item[0])
    chosen = ranked[:2]
    mx = sum(item[1] for item in chosen) / len(chosen)
    my = sum(item[2] for item in chosen) / len(chosen)
    return nearest_reference(mx, my, polylines, chosen[0][3])
