// Keep the playback clock out of Redux's per-frame render path.
export type ReplayClock = {
  seconds: number;
  revision: number;
  frameMs: number;
  playing: boolean;
};

export function advanceReplayClock(
  clock: ReplayClock,
  frameMs: number,
  paused: boolean,
  revision: number,
  requestedSeconds: number,
): number {
  if (revision !== clock.revision) {
    clock.seconds = requestedSeconds;
    clock.revision = revision;
  } else if (!paused && clock.playing) {
    clock.seconds += Math.min(100, Math.max(0, frameMs - clock.frameMs)) / 1000;
  }
  clock.frameMs = frameMs;
  clock.playing = !paused;
  return clock.seconds;
}

let playhead: { batchId: string; seconds: number } | null = null;
type DrawnFrame = { batchId: string; egoName?: string; trialId: string; seconds: number; revision: number };
const drawnFrames = new Map<string, DrawnFrame>();
let actor: { batchId: string; egoName?: string; run: string; trialId: string; trackId: string } | null = null;

export function recordReplayerTime(batchId: string, seconds: number) {
  playhead = { batchId, seconds };
}

export function readReplayerTime(batchId: string) {
  return playhead?.batchId === batchId ? playhead.seconds : null;
}

export function recordDrawnReplayFrame(next: DrawnFrame) {
  drawnFrames.set(next.egoName ?? "ITRI", next);
}

export function wasReplayFrameDrawn(batchId: string, trialId: string, seconds: number, revision: number, egoName = "ITRI") {
  const drawnFrame = drawnFrames.get(egoName);
  return drawnFrame?.batchId === batchId && drawnFrame.trialId === trialId &&
    drawnFrame.seconds === seconds && drawnFrame.revision === revision;
}

export function clearReplayerTime(batchId: string) {
  if (playhead?.batchId === batchId) playhead = null;
  for (const [egoName, frame] of drawnFrames) {
    if (frame.batchId === batchId) drawnFrames.delete(egoName);
  }
  if (actor?.batchId === batchId) actor = null;
}

export function recordReplayerActor(next: NonNullable<typeof actor>) {
  actor = next;
}

export function readReplayerActor(batchId: string, run: string, egoName = "ITRI") {
  return actor?.batchId === batchId && actor.run === run && (actor.egoName ?? "ITRI") === egoName
    ? { trialId: actor.trialId, trackId: actor.trackId } : null;
}
