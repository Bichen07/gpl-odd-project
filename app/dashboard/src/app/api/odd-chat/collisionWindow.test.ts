import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeCollisionWindow, isCollisionWindowMarker } from "./collisionWindow";

const motion = (start: number, end: number, verb = "accelerating", trackId = 0, name = "Ego") => ({
  actor: { track_id: trackId, name }, verb, short_label: verb, start_time: start, end_time: end,
  evidence: { status: "derived", source: "processed/action.yaml" },
});

test("clips intervals, measures their union, and leaves sparse and event-only time unknown", () => {
  const result = analyzeCollisionWindow([
    motion(8, 11.25),
    motion(10.5, 12, "turning_left"),
    motion(13.25, 15, "decelerating"),
    motion(5, 8, "stopped", 2, "Parking"),
    motion(12, 12, "collision"),
    motion(12, 12, "collision", 1, "CuttingIn"),
    motion(12, 12, "collision", 1, "CuttingIn"),
    { ...motion(12, 13), evidence: { source: "profile", status: "assumed" } },
  ], { startSeconds: 10, endSeconds: 14 });
  const [ego, parking, cuttingIn] = result.actors;
  assert.deepEqual(ego.motion.map(({ startSeconds, endSeconds }) => [startSeconds, endSeconds]), [
    [10, 11.25], [10.5, 12], [13.25, 14],
  ]);
  assert.deepEqual(ego.unknown, [{ startSeconds: 12, endSeconds: 13.25 }]);
  assert.equal(ego.coveredSeconds, 2.75);
  assert.equal(ego.uncoveredSeconds, 1.25);
  assert.equal(parking.uncoveredSeconds, 4);
  assert.equal(cuttingIn.uncoveredSeconds, 4);
  assert.equal(result.events[0].seconds, 12);
  assert.equal(result.events[0].labels.length, 2);
  assert.equal(result.omittedRows, 1);
});

test("requires an exact derived event with actor and source", () => {
  const event = motion(0.5, 0.5, "conflict", 1, "CuttingIn");
  assert.equal(isCollisionWindowMarker(event, 0.5), true);
  assert.equal(isCollisionWindowMarker(event, 0.501), false);
  assert.equal(isCollisionWindowMarker({ ...event, evidence: { status: "derived" } }, 0.5), false);
  assert.equal(isCollisionWindowMarker(motion(0.5, 0.5), 0.5), false);
});
