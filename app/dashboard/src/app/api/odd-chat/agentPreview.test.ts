import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildAnalysisState } from "@/app/_shared/utils/analysisState";
import { parsePreviewTool, runPreviewTool } from "./agentPreview";

const state = buildAnalysisState({
  batchId: "8", run: "fixture", trialIds: ["8026"], filteredCount: 1, mode: "time",
  seconds: 9.7, paused: true, actor: { trialId: "8026", trackId: "1" },
});

test("denies unknown, write-capable, and argument-bearing tools", () => {
  for (const request of [
    { tool: "run_analysis" }, { tool: "apply_navigation" }, { tool: "shell" },
    { tool: "get_trial_evidence", path: "/etc/passwd" },
    { tool: "propose_analysis", url: "https://example.org" },
  ]) assert.throws(() => parsePreviewTool(request));
});

test("proposal remains a free preview tied to the current state", () => {
  const first = runPreviewTool({ tool: "propose_analysis" }, "unused", state, "Run an analysis");
  const changed = runPreviewTool({ tool: "propose_analysis" }, "unused", {
    ...state, replayer: { ...state.replayer, seconds: 10 },
  }, "Run an analysis");
  assert.equal(first.proposal?.trialId, "8026");
  assert.equal(first.proposal.trackId, "1");
  assert.equal(first.proposal.seconds, 9.7);
  assert.equal(first.proposal.execution, "disabled");
  assert.equal(first.audit.modelCalls, 0);
  assert.equal(first.audit.evidenceSha256, null);
  assert.notEqual(first.audit.stateSha256, changed.audit.stateSha256);
});

test("evidence lookup will not follow a manifest symlink", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "agent-preview-"));
  try {
    writeFileSync(path.join(directory, "other.json"), "{}");
    symlinkSync(path.join(directory, "other.json"), path.join(directory, "manifest.json"));
    const result = runPreviewTool({ tool: "get_trial_evidence" }, directory, state, "Selected actor");
    assert.match(result.guidedAnswer.answer, /Verified annotations are unavailable/);
    assert.equal(result.audit.evidenceSha256, null);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("navigation preview requires one selected medoid and a hash-verified exact event", (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), "agent-navigation-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const relative = "cluster0/processed/action_annotations.yaml";
  const evidence = {
    schema_version: "action-annotations/v1", trial_id: "8026",
    annotations: [{ verb: "conflict", short_label: "Near miss", start_time: 9.7, end_time: 9.7,
      actor: { track_id: 1, name: "CuttingIn" }, evidence: { status: "derived", source: "processed/action.yaml" } }],
  };
  const bytes = JSON.stringify(evidence);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  mkdirSync(path.dirname(path.join(directory, relative)), { recursive: true });
  writeFileSync(path.join(directory, relative), bytes);
  writeFileSync(path.join(directory, "manifest.json"), JSON.stringify({
    batch_id: "8", clusters: [{ label: "0", trial_id: "8026", action_annotations: { path: relative, sha256 } }],
  }));
  const tool = { tool: "propose_navigation" };
  const found = runPreviewTool(tool, directory, state, "Jump to 9.70 s");
  assert.equal(found.audit.evidenceSha256, sha256);
  assert.match(found.guidedAnswer.answer, /trial 8026.*9\.70 s/);
  assert.match(found.guidedAnswer.limitations[0], /Preview only/);
  assert.equal(found.navigationTarget?.seconds, 9.7);
  assert.equal(found.proposal, undefined);
  assert.equal(runPreviewTool(tool, directory, state, "Jump to 9.71 s").audit.evidenceSha256, null);
  const review = { tool: "propose_collision_window" };
  const window = runPreviewTool(review, directory, {
    ...state, replayer: { mode: "time", seconds: null, paused: false },
  }, "Analyze collision window at 9.70 s");
  assert.equal(window.proposal?.method, "collision_window");
  assert.equal(window.proposal?.startSeconds, 7.7);
  assert.equal(window.proposal?.endSeconds, 11.7);
  assert.equal(window.proposal?.execution, "requires_confirmation");
  assert.equal(window.audit.evidenceSha256, sha256);
  assert.equal(window.navigationTarget, undefined);
  assert.equal(runPreviewTool(review, directory, state, "Analyze collision window at 9.71 s").proposal, undefined);
  assert.equal(runPreviewTool(tool, directory, {
    ...state, selection: { trialIds: ["8026", "7300"], total: 2 },
  }, "Jump to 9.70 s").audit.evidenceSha256, null);
  writeFileSync(path.join(directory, relative), bytes + "\n");
  assert.equal(runPreviewTool(tool, directory, state, "Jump to 9.70 s").audit.evidenceSha256, null);
  assert.equal(runPreviewTool(review, directory, state, "分析 9.70 秒的碰撞窗口").proposal, undefined);
});

test("timeline orders timestamp groups, retains actor perspectives, and excludes unsupported evidence", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-trial-timeline-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const relative = "cluster0/processed/action_annotations.yaml";
  const marker = (verb: string, seconds: number, name: string, label: string, status = "derived") => ({
    verb, start_time: seconds, end_time: seconds, actor: { name }, short_label: label,
    evidence: { status, source: "processed/action.yaml" },
  });
  const bytes = JSON.stringify({ schema_version: "action-annotations/v1", trial_id: "8026", annotations: [
    marker("collision", 14.64, "Ego", "Collision with CuttingIn"),
    marker("conflict", 9.7, "CuttingIn", "Near miss"),
    marker("collision", 14.64, "CuttingIn", "Collision with Ego"),
    marker("conflict", 9.7, "CuttingIn", "Near miss"),
    marker("collision", 3, "Ego", "Assumed collision", "assumed"),
    marker("decelerating", 8, "Ego", "Decelerating"),
  ] });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  writeFileSync(path.join(root, relative), bytes);
  writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ batch_id: 8, clusters: [
    { label: 0, trial_id: "8026", action_annotations: { path: relative, sha256 } },
  ] }));
  const ask = () => runPreviewTool({ tool: "get_trial_evidence" }, root, state, "Show collision timeline");
  const result = ask();
  assert.deepEqual(result.guidedAnswer.answer.split("\n").slice(1), [
    "9.7 s · CuttingIn: Near miss",
    "14.64 s · Ego: Collision with CuttingIn · CuttingIn: Collision with Ego",
  ]);
  assert.equal(result.audit.evidenceSha256, sha256);
  assert.equal(result.audit.modelCalls, 0);
  assert.equal(result.navigationTarget, undefined);
  assert.equal(result.guidedAnswer.suggestions[0], "Jump to 9.7 s");
  writeFileSync(path.join(root, relative), bytes + "\n");
  assert.match(ask().guidedAnswer.answer, /annotations are unavailable/);
});

test("selection summary and catalogue verify run identity and disclose missing rows", (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), "agent-catalogue-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const identity = { batch_id: 8, folder: state.run };
  const exportPath = path.join(directory, "odd_all_trials.json");
  writeFileSync(exportPath, JSON.stringify({ ...identity, trials: [
    { trial_id: 8026, passed: true },
    { trial_id: 7300, passed: false },
    { trial_id: 7342, passed: true },
    { trial_id: 7342, passed: false },
    { trial_id: 9999, passed: true },
  ] }));
  writeFileSync(path.join(directory, "odd_boundary_export.json"), JSON.stringify(identity));
  writeFileSync(path.join(directory, "odd_chat_briefing.json"), JSON.stringify({ run: { ...identity, batch_id: 9 } }));
  const selection = { ...state, selection: { trialIds: ["8026", "7300", "7342", "9998"], total: 6 } };
  const summary = runPreviewTool({ tool: "summarize_selection" }, directory, selection, "Summarize selected trials");
  assert.match(summary.guidedAnswer.answer, /1 passed, 1 failed, 2 unavailable/);
  assert.match(summary.guidedAnswer.limitations.join(" "), /2 additional selected/);
  assert.equal(summary.guidedAnswer.citations.length, 1);
  assert.match(summary.audit.evidenceSha256 ?? "", /^[a-f0-9]{64}$/);
  const inventory = runPreviewTool({ tool: "search_run_artifacts" }, directory, state, "List run artifacts");
  assert.equal(Object.keys(inventory.audit.artifactHashes ?? {}).length, 2);
  assert.match(inventory.guidedAnswer.answer, /ODD briefing: unavailable/);
  assert.equal(inventory.audit.modelCalls, 0);
});

test("trial overview includes only identity-matched capability and visibility evidence", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "agent-trial-evidence-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (relative: string, bytes: string) => {
    const file = path.join(root, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  };
  const relative = "cluster0/processed/action_annotations.yaml";
  const bytes = JSON.stringify({ schema_version: "action-annotations/v1", trial_id: "8026", annotations: [] });
  const digest = (value: string) => createHash("sha256").update(value).digest("hex");
  write(relative, bytes);
  write("manifest.json", JSON.stringify({ batch_id: 8, clusters: [
    { label: 0, trial_id: "8026", action_annotations: { path: relative, sha256: digest(bytes) } },
  ] }));
  const trajectory = "time,x\n0,1\n";
  write("cluster0/raw/trajectory.csv", trajectory);
  write("cluster0/trial_8026/raw/trajectory.csv", trajectory);
  const capabilityPath = "cluster0/trial_8026/processed/capability.yaml";
  const card = {
    schema_version: "capability-card/v1", trial_id: "8026",
    collision: { time: { value: 9.7, unit: "s", status: "derived", source: "analyzer_polygon_resolver", source_sha256: digest(trajectory) } },
    inputs: [{ key: "emergency_brake_mps2", status: "unavailable" }],
    verdict: { label: "insufficient_data" },
    illustrative_assumptions: {
      profile_version: "phase-a-illustrative-assumptions/v1", primary_verdict_unchanged: true,
      assumptions: [
        { key: "illustrative_response_time_s", value: 0.5, unit: "s", status: "assumed", source: "fixture", rationale: "test assumption" },
        { key: "illustrative_brake_mps2", value: 5, unit: "m/s^2", status: "assumed", source: "fixture", rationale: "test assumption" },
      ],
      sensitivity: {
        status: "illustrative_only", method: "straight_line_stop_distance_at_collision_speed",
        rows: [{ response_time_s: 0.5, brake_deceleration_mps2: 5, straight_line_stop_distance_m: 1.7947 }],
      },
    },
  };
  write(capabilityPath, JSON.stringify(card));
  write("cluster0/trial_8026/processed/visibility.yaml", JSON.stringify({
    schema_version: "visibility-evidence/v1", trial_id: "8026",
    perception: { first_detected: { status: "unavailable" } },
    visibility_opportunity: { status: "unavailable" },
  }));
  const ask = () => runPreviewTool({ tool: "get_trial_evidence" }, root, {
    ...state, replayer: { mode: "time", seconds: null, paused: true },
  }, "Summarize trial evidence");
  const overview = ask();
  assert.match(overview.guidedAnswer.answer, /Collision time: 9\.7 s \(derived\)/);
  assert.match(overview.guidedAnswer.answer, /First detection: unavailable/);
  assert.match(overview.guidedAnswer.answer, /insufficient_data/);
  assert.doesNotMatch(overview.guidedAnswer.answer, /1\.7947/);
  assert.deepEqual(overview.guidedAnswer.suggestions, ["Show collision timeline", "Compare trial assumptions"]);
  assert.equal(overview.guidedAnswer.citations.length, 3);
  assert.equal(Object.keys(overview.audit.artifactHashes ?? {}).length, 2);
  const report = runPreviewTool({ tool: "propose_evidence_report" }, root, state, "Export evidence report");
  assert.deepEqual(report.evidenceReportTarget?.trialIds, ["8026"]);
  assert.match(report.evidenceReportTarget?.reportSha256 ?? "", /^[a-f0-9]{64}$/);
  assert.equal(report.audit.artifactHashes?.[capabilityPath], digest(JSON.stringify(card)));
  assert.equal(report.audit.modelCalls, 0);
  assert.equal(runPreviewTool({ tool: "propose_evidence_report" }, root, {
    ...state, selection: { trialIds: ["8026"], total: 9 },
  }, "Export evidence report").evidenceReportTarget, undefined);
  const compare = () => runPreviewTool({ tool: "get_trial_evidence" }, root, state, "Compare trial assumptions");
  const sensitivity = compare();
  assert.match(sensitivity.guidedAnswer.answer, /assumed inputs/);
  assert.match(sensitivity.guidedAnswer.answer, /0\.5 s delay \+ 5 m\/s² braking → 1\.7947 m/);
  assert.equal(sensitivity.audit.artifactHashes?.[capabilityPath], digest(JSON.stringify(card)));
  assert.equal(sensitivity.audit.modelCalls, 0);
  card.illustrative_assumptions.assumptions[0].status = "recorded";
  write(capabilityPath, JSON.stringify(card));
  assert.match(compare().guidedAnswer.answer, /No verified illustrative sensitivity profile/);
  card.illustrative_assumptions.assumptions[0].status = "assumed";
  write(capabilityPath, JSON.stringify(card));
  write("cluster0/raw/trajectory.csv", "different");
  assert.equal(compare().guidedAnswer.citations.length, 0);
  assert.equal(ask().guidedAnswer.citations.length, 1);
  assert.doesNotMatch(ask().guidedAnswer.answer, /9\.7 s/);
});
