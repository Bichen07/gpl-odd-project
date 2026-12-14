"""Geometry and road checks shared by the avoidability generators."""

from bisect import bisect_right
import math


def cumulative_distance(track):
    distances = [0.0]
    for previous, current in zip(track, track[1:]):
        distances.append(distances[-1] + math.dist(previous[1:3], current[1:3]))
    return distances


def sample(track, axis, value):
    if not axis[0] <= value <= axis[-1]:
        raise ValueError(f"Sample {value} outside [{axis[0]}, {axis[-1]}]")
    if value == axis[-1]:
        return track[-1]
    index = min(bisect_right(axis, value) - 1, len(axis) - 2)
    a, b = track[index:index + 2]
    scale = (value - axis[index]) / (axis[index + 1] - axis[index])
    yaw = a[3] + scale * math.remainder(b[3] - a[3], math.tau)
    return tuple(
        yaw if i == 3 else start + scale * (end - start)
        for i, (start, end) in enumerate(zip(a, b))
    )


def project(track, distances, point):
    candidates = []
    for a, b, station, end in zip(track, track[1:], distances, distances[1:]):
        vx, vy = b[1] - a[1], b[2] - a[2]
        if end == station:
            continue
        ratio = max(0, min(1, ((point[0] - a[1]) * vx + (point[1] - a[2]) * vy) / (end - station)**2))
        projected = (a[1] + ratio * vx, a[2] + ratio * vy)
        candidates.append((math.dist(projected, point), station + ratio * (end - station)))
    return min(candidates)


def axes(frame):
    c, s = math.cos(frame[3]), math.sin(frame[3])
    return (c, s), (-s, c)


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def separation(a, b):
    directions = axes(a) + axes(b)
    difference = (a[1] - b[1], a[2] - b[2])
    return max(
        abs(dot(axis, difference))
        - sum(abs(dot(axis, direction)) * size / 2 for direction, size in zip(directions, tuple(a[5:]) + tuple(b[5:])))
        for axis in directions
    )


def inside(point, polygon):
    x, y = point
    return sum(
        (ay > y) != (by > y) and x < ax + (bx - ax) * (y - ay) / (by - ay)
        for (ax, ay), (bx, by) in zip(polygon, polygon[1:] + polygon[:1])
    ) % 2 == 1


def footprint_on_road(frame, polygons):
    forward, left = axes(frame)
    # Sample the perimeter and interior, including all four corners.
    return all(
        any(inside(point, polygon) for polygon in polygons)
        for along in (-0.5, -0.25, 0, 0.25, 0.5)
        for across in (-0.5, -0.25, 0, 0.25, 0.5)
        for point in [tuple(
            center + along * frame[5] * f + across * frame[6] * l
            for center, f, l in zip(frame[1:3], forward, left)
        )]
    )


def frame_movement(a, b):
    # Bound movement of every rectangle point under linear pose interpolation.
    radius = math.hypot(*a[5:]) / 2
    return math.dist(a[1:3], b[1:3]) + radius * abs(math.remainder(b[3] - a[3], math.tau))


def evaluate_clearance(tracks, times, intervention, polygons):
    # Include every CSV knot so the bound applies to each interpolated segment.
    grid = sorted(set(times) | {i / 100 for i in range(math.ceil(times[0] * 100), int(times[-1] * 100) + 1)})
    dense = {actor: [sample(track, times, t) for t in grid] for actor, track in tracks.items()}
    bounds = {}
    for actor, track in dense.items():
        if actor == "Ego":
            continue
        pairs = list(zip(dense["Ego"], track))
        bounds[actor] = min(separation(a, b) - frame_movement(a, next_a) - frame_movement(b, next_b)
                            for (a, b), (next_a, next_b) in zip(pairs, pairs[1:]))
    on_road = all(footprint_on_road(frame, polygons) for frame in dense["Ego"] if frame[0] >= intervention)
    return bounds, on_road


