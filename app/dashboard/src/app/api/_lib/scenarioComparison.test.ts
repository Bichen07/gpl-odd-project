import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readScenarioComparison } from "./scenarioComparison";

const files: Record<string, string> = {
  "cross_scenario_features.csv": "batch_id,trial_id\n8,1\n",
  "cross_scenario_summary.json": JSON.stringify({ schema_version: "cross-scenario-summary/v1", scope: "exploratory_native_boundary", members: [{}, {}, {}, {}], pairs: [{}, {}, {}, {}, {}, {}] }),
  "scenario_archetype.yaml": "schema_version: scenario-archetype/v1\nid: case-study-2-3-cut-in/v1\n",
  "members/batch8/3_cluster_s=0.8032/scenario_manifest.json": "{}",
  "members/batch8/6_cluster_s=0.5947/scenario_manifest.json": "{}",
  "members/batch8/6_cluster_s=0.6113/scenario_manifest.json": "{}",
  "members/batch9/4_cluster_s=0.7482/scenario_manifest.json": "{}",
};

function fixture() {
  const root = fs.mkdtempSync(path.join(tmpdir(), "scenario-comparison-"));
  const artifacts: Record<string, string> = {};
  for (const [relative, text] of Object.entries(files)) {
    const filename = path.join(root, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, text);
    artifacts[relative] = createHash("sha256").update(text).digest("hex");
  }
  fs.writeFileSync(path.join(root, "comparison_index.json"), JSON.stringify({ schema_version: "scenario-comparison-index/v1", artifacts }));
  return root;
}

test("serves an indexed comparison only when every source artifact hash and schema match", (t) => {
  const root = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(readScenarioComparison(root).summary.members.length, 4);
  fs.appendFileSync(path.join(root, "cross_scenario_features.csv"), "tampered\n");
  assert.throws(() => readScenarioComparison(root), /fingerprint mismatch/);
});

test("rejects incomplete index and symlinked artifact", (t) => {
  const root = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, "cross_scenario_features.csv");
  const moved = `${target}.real`;
  fs.renameSync(target, moved);
  fs.symlinkSync(moved, target);
  assert.throws(() => readScenarioComparison(root), /regular local file/);
});

test("rejects path-bearing index entries and rehashed invalid output schemas", (t) => {
  const root = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const indexPath = path.join(root, "comparison_index.json");
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  const original = index.artifacts["cross_scenario_features.csv"];
  delete index.artifacts["cross_scenario_features.csv"];
  index.artifacts["../../outside.csv"] = original;
  fs.writeFileSync(indexPath, JSON.stringify(index));
  assert.throws(() => readScenarioComparison(root), /Invalid comparison index/);

  delete index.artifacts["../../outside.csv"];
  index.artifacts["cross_scenario_features.csv"] = original;
  const invalidSummary = JSON.stringify({ schema_version: "cross-scenario-summary/v9" });
  fs.writeFileSync(path.join(root, "cross_scenario_summary.json"), invalidSummary);
  index.artifacts["cross_scenario_summary.json"] = createHash("sha256").update(invalidSummary).digest("hex");
  fs.writeFileSync(indexPath, JSON.stringify(index));
  assert.throws(() => readScenarioComparison(root), /schema or identity mismatch/);
});
