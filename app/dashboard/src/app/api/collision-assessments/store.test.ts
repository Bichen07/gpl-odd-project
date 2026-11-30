import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readCollisionTrialIds, readScopedReport, readScopedTrialIds, recordCollisionAssessment, writeScopedReport } from "./store";

test("a collision flag is not an assessment until a report is saved", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "collision-assessments-"));
  const batch = path.join(root, "results", "batch8");
  fs.mkdirSync(path.join(batch, "3_cluster_s=0.8032", "analysis", "odd", "input"), { recursive: true });
  fs.writeFileSync(
    path.join(batch, "3_cluster_s=0.8032", "analysis", "odd", "input", "odd_all_trials.json"),
    JSON.stringify({ trials: [{ trial_id: "7752", passed: false }, { trial_id: "8026", passed: true }] }),
  );
  assert.deepEqual(readCollisionTrialIds(root, "8", "ITRI"), []);
  recordCollisionAssessment(root, "8", "ITRI", "7752", { trial: "7752", facts: [] });
  assert.deepEqual(readCollisionTrialIds(root, "8", "ITRI"), ["7752"]);
  assert.equal(fs.existsSync(path.join(batch, "collision-assessments", "trials", "7752.json")), true);
});

test("scoped reports isolate clustering runs, verify bytes, and reject a failed write", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scoped-assessments-"));
  const scope = { batch: "8", ego: "ITRI", run: "6_cluster_s=0.5947", trial: "7752",
    archive: "a".repeat(64), clustering: "b".repeat(64) };
  const analysis = "c".repeat(64);
  try {
    const content = { contact_status: "verified" };
    const pointer = writeScopedReport(root, scope, analysis, "assessment", content);
    assert.deepEqual(readScopedReport(root, scope, analysis, "assessment"), content);
    assert.deepEqual(readScopedTrialIds(root, scope), ["7752"]);
    assert.deepEqual(readCollisionTrialIds(root, "8", "ITRI"), []);
    for (const other of [{ trial: "7708" }, { run: "3_cluster_s=0.8032" }, { clustering: "d".repeat(64) }]) {
      assert.equal(readScopedReport(root, { ...scope, ...other }, analysis, "assessment"), null);
    }
    writeScopedReport(root, scope, analysis, "share", { status: "assigned" });
    assert.deepEqual(readScopedReport(root, scope, analysis, "assessment"), content);
    const target = path.join(root, pointer.path);
    const damaged = fs.readFileSync(target, "utf8").replace("verified", "unverified");
    fs.writeFileSync(target, damaged);
    assert.equal(readScopedReport(root, scope, analysis, "assessment"), null);
    assert.deepEqual(readScopedTrialIds(root, scope), []);
    fs.unlinkSync(target);
    fs.mkdirSync(target);
    assert.throws(() => writeScopedReport(root, scope, analysis, "assessment", content));
    assert.deepEqual(readScopedTrialIds(root, scope), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
