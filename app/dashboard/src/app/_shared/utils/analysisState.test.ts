import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAnalysisState, validateAnalysisState } from "./analysisState";

const input = {
  batchId: "8", run: "3_cluster_s=0.8032", trialIds: ["8026", "14", "8026"],
  filteredCount: 18, mode: "time" as const, seconds: 9.7002, paused: true,
  actor: { trialId: "8026", trackId: "1" },
};

test("canonical state is independent of trial order and strips extra fields", () => {
  const state = buildAnalysisState(input);
  assert.equal(JSON.stringify(state), JSON.stringify(buildAnalysisState({ ...input, trialIds: ["14", "8026"] })));
  assert.deepEqual(validateAnalysisState({ ...state, apiKey: "excluded" }, input.batchId, input.run), state);
  assert.equal(state.replayer.seconds, 9.7);
});

test("rejects cross-run and cross-trial context", () => {
  const state = buildAnalysisState(input);
  assert.throws(() => validateAnalysisState(state, "9", input.run), /different batch or run/);
  assert.throws(() => validateAnalysisState({
    ...state, actor: { trialId: "999", trackId: "1" },
  }, input.batchId, input.run), /Invalid/);
  assert.equal(buildAnalysisState({ ...input, trialIds: [] }).actor, null);
});

test("distance mode supplies no seconds and selection payload is bounded", () => {
  const state = buildAnalysisState({ ...input, mode: "s", trialIds: Array.from({ length: 40 }, (_, i) => String(i)) });
  assert.equal(state.replayer.seconds, null);
  assert.equal(state.selection.trialIds.length, 32);
  assert.equal(state.selection.total, 40);
});
