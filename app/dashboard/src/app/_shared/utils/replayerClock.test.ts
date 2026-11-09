import assert from "node:assert/strict";
import { test } from "node:test";
import { advanceReplayClock, clearReplayerTime, recordDrawnReplayFrame, recordReplayerTime, wasReplayFrameDrawn, type ReplayClock } from "./replayerClock";

test("pausing freezes the current frame and seeking to the same marker works twice", () => {
  const clock: ReplayClock = { seconds: 0, revision: -1, frameMs: 0, playing: false };
  assert.equal(advanceReplayClock(clock, 0, true, 1, 9.7), 9.7);
  assert.equal(advanceReplayClock(clock, 20, false, 1, 9.7), 9.7);
  const played = advanceReplayClock(clock, 70, false, 1, 9.7);
  assert.ok(played > 9.7);
  assert.equal(advanceReplayClock(clock, 90, true, 1, 9.7), played);
  assert.equal(advanceReplayClock(clock, 1000, true, 1, 9.7), played);
  assert.equal(advanceReplayClock(clock, 1020, true, 2, 9.7), 9.7);
  assert.equal(advanceReplayClock(clock, 1040, true, 3, 0), 0);
});

test("multiple panes reading the same frame do not advance the shared clock twice", () => {
  const clock: ReplayClock = { seconds: 0, revision: -1, frameMs: 0, playing: false };
  advanceReplayClock(clock, 100, false, 0, 0);
  assert.equal(advanceReplayClock(clock, 125, false, 0, 0), 0.025);
  assert.equal(advanceReplayClock(clock, 125, false, 0, 0), 0.025);
});

test("a clock timestamp alone cannot acknowledge a drawn frame", () => {
  recordReplayerTime("8", 9.7);
  assert.equal(wasReplayFrameDrawn("8", "8026", 9.7, 1), false);
  recordDrawnReplayFrame({ batchId: "8", trialId: "8026", seconds: 9.7, revision: 1 });
  assert.equal(wasReplayFrameDrawn("8", "8026", 9.7, 1), true);
  assert.equal(wasReplayFrameDrawn("8", "8026", 9.7, 1, "ITRILatest"), false);
  recordDrawnReplayFrame({ batchId: "8", egoName: "ITRILatest", trialId: "8026", seconds: 9.7, revision: 3 });
  assert.equal(wasReplayFrameDrawn("8", "8026", 9.7, 3, "ITRILatest"), true);
  assert.equal(wasReplayFrameDrawn("8", "8026", 9.7, 3), false);
  assert.equal(wasReplayFrameDrawn("8", "8026", 9.7, 2), false);
  assert.equal(wasReplayFrameDrawn("8", "7300", 9.7, 1), false);
  clearReplayerTime("8");
  assert.equal(wasReplayFrameDrawn("8", "8026", 9.7, 1), false);
});
