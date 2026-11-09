// Keep the playback clock out of Redux's per-frame render path.
let playhead: { batchId: string; seconds: number } | null = null;
let actor: { batchId: string; run: string; trialId: string; trackId: string } | null = null;

export function recordReplayerTime(batchId: string, seconds: number) {
  playhead = { batchId, seconds };
}

export function readReplayerTime(batchId: string) {
  return playhead?.batchId === batchId ? playhead.seconds : null;
}

export function clearReplayerTime(batchId: string) {
  if (playhead?.batchId === batchId) playhead = null;
  if (actor?.batchId === batchId) actor = null;
}

export function recordReplayerActor(next: NonNullable<typeof actor>) {
  actor = next;
}

export function readReplayerActor(batchId: string, run: string) {
  return actor?.batchId === batchId && actor.run === run
    ? { trialId: actor.trialId, trackId: actor.trackId } : null;
}
