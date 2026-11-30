import assert from "node:assert/strict";
import { test } from "node:test";
import type { TrajectoryResponseData } from "@/app/_shared/graphql/queries/trials";
import { buildReplayInput, parseReplayInput } from "./replayInput";

test("legacy archive positions without global coordinates work for any selected pair", () => {
  const sample = (x: number) => ({ x, y: 0, yaw: 0, s_ratio: 0 });
  const trajectory = {
    time: [0, 0.1, 0.2], trajectory: {
      Ego: [sample(0), sample(0.5), sample(1)],
      Other: [sample(10), sample(10), sample(10)],
    },
  } as unknown as TrajectoryResponseData;
  assert.deepEqual(buildReplayInput(trajectory, "Other")?.samples[0][1], [0.1, 0.5, 0, 0]);
  assert.equal(buildReplayInput(trajectory, "Missing"), null);
  assert.equal(buildReplayInput(trajectory, "Ego"), null);
});

test("a replay input cannot supply unsorted sample times or nonnumeric coordinates", () => {
  const invalid = [[0, 0, 0, 0], [0, 1, 0, 0], [0.2, 2, 0, 0]];
  assert.equal(parseReplayInput({ ego: "Ego", target: "Other", samples: [invalid, invalid] }), null);
  const malformed = [[0, "0", 0, 0], [0.1, 1, 0, 0], [0.2, 2, 0, 0]];
  assert.equal(parseReplayInput({ ego: "Ego", target: "Other", samples: [malformed, malformed] }), null);
});
