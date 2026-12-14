export type Frame = [time: number, x: number, y: number, heading: number, speed: number, length: number, width: number];
export type Sample = [time: number, value: number];

export const angle = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function poseAt(frames: Frame[], time: number): Frame {
  let lo = 0;
  let hi = frames.length - 1;
  if (time <= frames[lo][0]) return frames[lo];
  if (time >= frames[hi][0]) return frames[hi];
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (frames[mid][0] <= time) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const ratio = (time - a[0]) / (b[0] - a[0]);
  const mix = (x: number, y: number) => x + (y - x) * ratio;
  return [time, mix(a[1], b[1]), mix(a[2], b[2]), a[3] + ratio * angle(a[3], b[3]), mix(a[4], b[4]), a[5], a[6]];
}

type Axis = [x: number, y: number];
const dot = ([ax, ay]: Axis, [bx, by]: Axis) => ax * bx + ay * by;

function axes(frame: Frame): [Axis, Axis] {
  const c = Math.cos(frame[3]);
  const s = Math.sin(frame[3]);
  return [[c, s], [-s, c]];
}

// Match the signed rectangle separation in avoidability_geometry.py.
// Positive values are lower bounds on the geometric distance between rectangles.
function signedSeparation(a: Frame, b: Frame) {
  const directions = [...axes(a), ...axes(b)];
  const halfExtents = [a[5] / 2, a[6] / 2, b[5] / 2, b[6] / 2];
  const delta: Axis = [a[1] - b[1], a[2] - b[2]];
  return Math.max(...directions.map((axis) =>
    Math.abs(dot(axis, delta)) -
    directions.reduce((extent, direction, i) => extent + Math.abs(dot(axis, direction)) * halfExtents[i], 0)));
}

export const ACCELERATION_WINDOW_S = 0.5;

export function speedSeries(ego: Frame[]): Sample[] {
  return ego.map((frame) => [frame[0], frame[4]]);
}

export function accelerationSeries(ego: Frame[], boundaries: number[]): Sample[] {
  if (ego.length < 2) return [];
  const first = ego[0][0];
  const last = ego[ego.length - 1][0];
  const edges = [first, ...new Set(boundaries.filter((t) => t > first && t < last).sort((a, b) => a - b)), last];
  return edges.slice(1).flatMap((end, i) => {
    const start = edges[i];
    const span = Math.min(ACCELERATION_WINDOW_S, end - start);
    const times = [start, ...ego.filter((frame) => frame[0] > start && frame[0] < end).map((frame) => frame[0]), end];
    return times.map((time): Sample => {
      // Move the window inward at endpoints so it never blends different maneuvers.
      const from = Math.max(start, Math.min(time - span / 2, end - span));
      const to = Math.min(end, from + span);
      return [time, (poseAt(ego, to)[4] - poseAt(ego, from)[4]) / (to - from)];
    });
  });
}

export function clearanceSeries(ego: Frame[], actor?: Frame[]): Sample[] {
  if (!ego.length || !actor?.length) return [];
  const first = Math.max(ego[0][0], actor[0][0]);
  const last = Math.min(ego[ego.length - 1][0], actor[actor.length - 1][0]);
  // Sample both sets of CSV knots, including the original impact frame.
  const times = [...new Set([...ego.map((frame) => frame[0]), ...actor.map((frame) => frame[0])])]
    .filter((t) => t >= first && t <= last)
    .sort((a, b) => a - b);
  return times.map((t) => [t, signedSeparation(poseAt(ego, t), poseAt(actor, t))]);
}
