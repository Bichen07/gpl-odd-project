import type { TrajectoryResponseData } from "@/app/_shared/graphql/queries/trials";

export const MAX_REPLAY_SAMPLES = 2000;
type Sample = [time: number, x: number, y: number, yaw: number];
export type ReplayInput = { ego: string; target: string; samples: [Sample[], Sample[]] };

export function buildReplayInput(trajectory: TrajectoryResponseData, target: string): ReplayInput | null {
  const { time, trajectory: tracks } = trajectory;
  if (target === "Ego" || time.length > MAX_REPLAY_SAMPLES) return null;
  const samples = (actor: string): Sample[] => {
    const poses = tracks[actor];
    if (!poses) return [];
    return time.flatMap((t, i) => {
      const pose = poses[i];
      if (!pose || ![t, pose.x, pose.y, pose.yaw].every(Number.isFinite)) return [];
      return [[t, pose.x, pose.y, pose.yaw]];
    });
  };
  return parseReplayInput({ ego: "Ego", target, samples: [samples("Ego"), samples(target)] });
}

export function parseReplayInput(value: unknown): ReplayInput | null {
  if (!value || typeof value !== "object") return null;
  const { ego, target, samples } = value as ReplayInput;
  if (ego !== "Ego" || typeof target !== "string" || !target.trim() || target === ego || target.length > 128 ||
      !Array.isArray(samples) || samples.length !== 2) return null;
  for (const track of samples) {
    if (!Array.isArray(track) || track.length < 3 || track.length > MAX_REPLAY_SAMPLES ||
        track.some((row, index) => !Array.isArray(row) || row.length !== 4 || !row.every(Number.isFinite) ||
          row[0] < 0 || (index > 0 && row[0] <= track[index - 1][0]) ||
          Math.abs(row[1]) > 1e8 || Math.abs(row[2]) > 1e8 || Math.abs(row[3]) > 100)) return null;
  }
  return { ego, target, samples };
}
