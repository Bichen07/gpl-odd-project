import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { clusteringMatchesSavedResult } from "../../_shared/utils/clusterAnalysisMatch";
import type { ClusteringResult } from "../../_shared/graphql/queries/clustering";
import { readClusteringSnapshot, snapshotTrialLabels } from "./clusteringSnapshot";

test("legacy snapshots stay readable and an indexed change is refused", (t) => {
  const run = fs.mkdtempSync(path.join(tmpdir(), "clustering-snapshot-"));
  t.after(() => fs.rmSync(run, { recursive: true, force: true }));
  const relative = "source/clustering/selectedClusteringResult.json";
  const filename = path.join(run, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const bytes = JSON.stringify({ data: { "8026": { label: "0" }, "7300": { label: 1 } } });
  fs.writeFileSync(filename, bytes);
  assert.deepEqual(snapshotTrialLabels(readClusteringSnapshot(run).document), { "8026": "0", "7300": "1" });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  assert.throws(() => readClusteringSnapshot(run, "0".repeat(64)), /fingerprint/);
  fs.writeFileSync(path.join(run, "source/manifest.json"), JSON.stringify({ clustering_snapshot: { path: relative, sha256 } }));
  assert.deepEqual(readClusteringSnapshot(run, sha256).document, JSON.parse(bytes));
  fs.writeFileSync(filename, bytes + "\n");
  assert.throws(() => readClusteringSnapshot(run), /fingerprint/);
  fs.rmSync(filename);
  assert.throws(() => readClusteringSnapshot(run), /missing/);
});

test("same medoid and task cannot hide a different non-medoid assignment", () => {
  const medoids = { "0": "8026" };
  const labels = { "8026": "0", "7300": "1" };
  const result: ClusteringResult = {
    task: { method: "hdbscan+mfpca" },
    scores: {},
    data: { "8026": { trialId: "8026", label: "0" }, "7300": { trialId: "7300", label: "1" } },
    trialOrder: { "0": ["8026"], "1": ["7300"] },
  };
  assert.equal(clusteringMatchesSavedResult(result, medoids, null, null, labels), true);
  assert.equal(clusteringMatchesSavedResult(result, medoids, null, null, { ...labels, "7300": "2" }), false);
});
