import assert from "node:assert/strict";
import { test } from "node:test";
import { allocationIndex } from "./allocationIndex";
import { combinedLiabilityEvidence, measureReplayContact, replayRuleContradictions, validateCombinedLiability, validateModelLiability } from "./modelLiability";
import { renderTrialYaml, validateMedoidTimeline, type SelectedAnalysis } from "./selectedAnalysis";
import { parse } from "yaml";

test("combined review uses the full allocation index and rejects unbound output", () => {
  const actors = ["Vehicle 1", "Vehicle 2"];
  const analysis: SelectedAnalysis = {
    schema_version: "selected-trial-analysis/v1", trial_id: "1",
    clock: { unit: "s", origin: "selected_replay", motion_sha256: "synthetic" },
    contact_status: "verified", verified_contacts: [{ fact_id: "contact", sampled_time_s: 1 }],
    facts: [{ id: "contact", kind: "contact", actors, label: "Contact", status: "derived" }], markers: [],
    actor_coverage: Object.fromEntries(actors.map((actor) => [actor, { start_s: 0, end_s: 1, sample_count: 2 }])),
  };
  const evidence = combinedLiabilityEvidence(analysis);
  const forward = Array.from({ length: 6 }, (_, i) => [i / 5, i / 5, 0, 0] as const);
  const reverse = forward.map(([t, x, y]) => [t, 2 - x, y, Math.PI] as const);
  assert.deepEqual(replayRuleContradictions(analysis, { [actors[0]]: forward, [actors[1]]: reverse }), ["same_direction_multilane"]);
  assert.deepEqual(replayRuleContradictions(analysis, { [actors[0]]: forward, [actors[1]]: forward }), ["opposing_paths"]);
  assert.deepEqual(replayRuleContradictions(analysis, { [actors[0]]: forward, [actors[1]]: reverse.slice(3) }), []);
  assert.equal(evidence.rows.length, allocationIndex().rows.length);
  assert.equal(evidence.rows.length, 107);
  const filtered = combinedLiabilityEvidence(analysis, true, ["same_direction_multilane"]);
  assert.equal(filtered.rows.length, evidence.rows.length);
  const reply = {
    reason: "Contact surfaces are unavailable.",
    missing: ["Contact surfaces"],
  };
  assert.deepEqual(validateCombinedLiability(reply, evidence)?.shares, []);
  assert.deepEqual(validateCombinedLiability({ ...reply, fact_ids: ["other-trial"] }, evidence)?.shares, []);
  assert.equal(validateCombinedLiability({ ...reply, shares: [70, 30] }, evidence), null);
  const partial = validateCombinedLiability(reply, evidence, undefined, true);
  assert.equal(partial?.candidate_validation.status, "complete");
  const rear = [[0.8, -6, 0, 0], [1, -5.4, 0, 0]] as const;
  const ego = [[0.8, 0, 0, 0], [1, 0.4, 0, 0]] as const;
  const measuredRear = measureReplayContact("Ego", "CuttingIn", 1, { Ego: ego, CuttingIn: rear });
  assert.equal(measuredRear?.manner, "front_to_rear");
  assert.equal(measuredRear?.striking, "CuttingIn");
  assert.equal(validateCombinedLiability(reply, { ...evidence, measuredContact: measuredRear })?.status, "insufficient_evidence");
  const beside = [[0.8, 0.6, 4, 0], [1, 1, 4, 0]] as const;
  assert.equal(measureReplayContact("Ego", "CuttingIn", 1, { Ego: ego, CuttingIn: beside })?.manner, "sideswipe_same_direction");
  assert.equal(measureReplayContact("Ego", "CuttingIn", 1, { Ego: ego, CuttingIn: beside })?.striking, null);
  assert.equal(partial && "pre_crash_actions" in partial, false);
  assert.equal(partial && "fact_ids" in partial, false);

  const original = "agent_interactions: []\ndecision_timeline: []\nmotive_summary: Original\nopen_questions: []\nconflict_metrics: null\ntrial_id: '1'\n";
  const selected = { ...analysis, liability_analysis: { ...partial, facts: analysis.facts } };
  const output = renderTrialYaml(original, selected);
  assert.match(output, /^# model\nagent_interactions:/);
  assert.match(output, /# code, measured from the trajectory\nconflict_metrics:/);
  assert.match(output, /  # code, written after the format check passes\n {2}status:/);
  assert.equal(parse(output).motive_summary, "Original");
  assert.equal(parse(output).liability_analysis.facts, undefined);
  assert.equal(renderTrialYaml(output, selected), output);
  const pythonYaml = original.replace("Original", "'Preserve this scalar style'");
  const preserved = renderTrialYaml(null, selected, undefined, pythonYaml);
  assert.equal(parse(preserved).motive_summary, "Preserve this scalar style");
  assert.match(preserved, /# model\nmotive_summary:/);
  assert.equal(parse(renderTrialYaml(original, selected, undefined, pythonYaml)).motive_summary, "Preserve this scalar style");
  const priced = renderTrialYaml(output, selected, { Prompt: 115818, Completion: 8938, Total: 124756, USD: 0.0160508 });
  assert.equal(parse(priced).llm_meta.token_usage.USD, 0.016051);
  assert.equal(parse(priced).motive_summary, "Original");
  const stale = "agent_interactions: []\ndecision_timeline: []\nmotive_summary: Original\nopen_questions: []\nconflict_metrics:\n  peak_t: 18.84\n  brake_t: 5.4\n  impact:\n    t: 18.84\ntrial_id: '1'\nclip_start_esmini_s: 0.1\ntime_origin: payload_observation_clip\nliability_analysis:\n  status: insufficient_evidence\n";
  const freshPack = "agent_interactions: []\ndecision_timeline:\n- timestamp: 5.5\n  description: Ego brakes\n  actor: Ego\n  related_agents: [CuttingIn]\nmotive_summary: Fresh\nopen_questions: []\nconflict_metrics:\n  peak_t: 18.94\n  brake_t: 5.5\n  impact:\n    t: 18.94\ntrial_id: '1'\nclip_start_esmini_s: 0\ntime_origin: payload_observation_clip\n";
  const corrected = parse(renderTrialYaml(stale, selected, undefined, freshPack));
  assert.equal(corrected.motive_summary, "Fresh");
  assert.deepEqual(corrected.decision_timeline[0], {
    timestamp: 5.5, description: "Ego brakes", actor: "Ego", related_agents: ["CuttingIn"],
  });
  assert.equal(corrected.conflict_metrics.peak_t, 18.94);
  assert.equal(corrected.conflict_metrics.brake_t, 5.5);
  assert.equal(corrected.conflict_metrics.impact.t, 18.94);
  assert.equal(corrected.clip_start_esmini_s, 0);
  const newOutput = parse(renderTrialYaml(null, selected));
  assert.equal(newOutput.facts, undefined);
  assert.equal(newOutput.clock, undefined);
  assert.equal(Object.keys(newOutput).at(-1), "liability_analysis");
});

test("a notes-only event keeps every note and stores no vehicle list", () => {
  const timeline = validateMedoidTimeline({ decision_timeline: [{
    timestamp: 12,
    agent_notes: [
      { agent: "Ego", note: "Ego contacts CuttingIn because the gap is closed." },
      { agent: "CuttingIn", note: "CuttingIn contacts Ego while alongside." },
    ],
  }] }, 0, 12, 12);
  assert.equal(timeline?.[0].actor, undefined);
  assert.equal(timeline?.[0].related_agents, undefined);
  assert.deepEqual(timeline?.[0].agent_notes, [
    { agent: "Ego", note: "Ego contacts CuttingIn because the gap is closed." },
    { agent: "CuttingIn", note: "CuttingIn contacts Ego while alongside." },
  ]);
});

test("a sparse timeline keeps only notes for involved vehicles", () => {
  const timeline = validateMedoidTimeline({ decision_timeline: [{
    timestamp: 12,
    description: "Ego and CuttingIn make contact.",
    actor: null,
    related_agents: ["Ego", "CuttingIn"],
    agent_notes: [
      { agent: "Ego", note: "Contact with CuttingIn" },
      { agent: "Parking", note: "Stopped" },
      { agent: "CuttingIn", note: "Contact with Ego" },
    ],
  }] }, 0, 12, 12);
  assert.deepEqual(timeline?.[0].agent_notes, [
    { agent: "Ego", note: "Contact with CuttingIn" },
    { agent: "CuttingIn", note: "Contact with Ego" },
  ]);
});

test("a model share is kept only when it matches one index row", () => {
  const actors = ["Ego", "CuttingIn"];
  const analysis: SelectedAnalysis = {
    schema_version: "selected-trial-analysis/v1", trial_id: "8036",
    clock: { unit: "s", origin: "selected_replay", motion_sha256: "synthetic" },
    contact_status: "verified", verified_contacts: [{ fact_id: "contact", sampled_time_s: 10.42 }],
    facts: [{ id: "contact", kind: "contact", actors, label: "Contact", status: "derived" }], markers: [],
    actor_coverage: Object.fromEntries(actors.map((actor) => [actor, { start_s: 0, end_s: 11, sample_count: 8 }])),
  };
  const forward = Array.from({ length: 6 }, (_, i) => [9.5 + i * 0.18, i, 0, 0] as const);
  assert.deepEqual(replayRuleContradictions(analysis, { Ego: forward, CuttingIn: forward }), ["opposing_paths"]);
  const evidence = combinedLiabilityEvidence(analysis, true, []);
  assert.equal(evidence.rows.length, 107);
  const rearEnd = evidence.rows.find(({ id }) => id === "路段同向事故-(三)-1")!;
  const both = evidence.rows.find(({ id }) => id === "路段同向事故-(十三)-2")!;
  const reason = "路段同向事故-(三)-1: CuttingIn turns toward Ego and meets Ego before that lane change is complete.";
  const review = validateCombinedLiability({
    reason, missing: [], roles: { A: "CuttingIn", B: "Ego" },
    shares: [{ actor: "CuttingIn", percentage: 100 }, { actor: "Ego", percentage: 0 }],
    allocation: { id: rearEnd.id, item: rearEnd.item, page: rearEnd.page },
  }, evidence, undefined, true, 27);
  assert.equal(review?.status, "assigned");
  assert.equal(review?.allocation?.id, rearEnd.id);
  assert.equal(review?.allocation?.page, 6);
  const base = {
    reason, missing: [], roles: { A: "CuttingIn", B: "Ego" },
  };
  assert.equal(validateCombinedLiability({ ...base, shares: [{ actor: "CuttingIn", percentage: 50 }, { actor: "Ego", percentage: 50 }],
    allocation: { id: rearEnd.id, item: rearEnd.item, page: rearEnd.page } }, evidence, undefined, true, 27), null);
  assert.equal(validateCombinedLiability({ ...base, shares: [{ actor: "CuttingIn", percentage: 100 }, { actor: "Ego", percentage: 0 }],
    allocation: { id: both.id, item: both.item, page: both.page } }, evidence, undefined, true, 27), null);
  assert.equal(validateCombinedLiability({ ...base, roles: { A: "Parking", B: "Ego" },
    shares: [{ actor: "Parking", percentage: 100 }, { actor: "Ego", percentage: 0 }],
    allocation: { id: rearEnd.id, item: rearEnd.item, page: rearEnd.page } }, evidence, undefined, true, 27), null);
});

test("LLM liability review accepts a cited conditional split or an evidence-based abstention", () => {
  const row = {
    id: "legacy-row", checks: ["a_changed_into_b_lane"], shares: { A: 100, B: 0 },
    roleConstraint: { A: "CuttingIn", B: "Ego" },
    sources: { duties: [{ id: "legacy-duty" }], allocation: { item: "(四)", page: 7, excerpt: "遭B車追撞", url: "https://example.invalid/#page=7" } },
  };
  const facts = [
    { id: "contact", kind: "contact", label: "Verified contact", actors: ["Ego", "CuttingIn"], status: "derived", time_s: 10.697 },
    { id: "approach", kind: "motion", label: "CuttingIn moves toward Ego's lane", actors: ["CuttingIn"], status: "derived", time_s: 9 },
  ];
  const evidence = { trial: "7342", facts, contacts: [{ fact_id: "contact", sampled_time_s: 10.697 }], rows: [{ ...row, roleConstraint: { A: "CuttingIn", B: "Ego" } }] };
  const review = {
    status: "conditional_split", row_id: row.id, roles: { A: "CuttingIn", B: "Ego" },
    shares: [{ actor: "CuttingIn", percentage: 100 }, { actor: "Ego", percentage: 0 }],
    reason: "CuttingIn moved toward Ego's lane before contact. Impact direction still needs verification.",
    missing: ["Direction of impact"], fact_ids: ["approach"], source_ids: [row.sources.duties[0].id],
  };
  assert.equal(validateModelLiability(review, evidence)?.status, "conditional_split");
  assert.equal(validateModelLiability({ ...review, shares: [{ actor: "CuttingIn", percentage: 70 },
    { actor: "Ego", percentage: 30 }] }, evidence), null);
  assert.equal(validateModelLiability({ ...review, fact_ids: ["unknown"] }, evidence), null);
  assert.equal(validateModelLiability({ ...review, source_ids: ["unknown"] }, evidence), null);
  assert.equal(validateModelLiability(review, { ...evidence, contacts: [] }), null);
  assert.equal(validateModelLiability(review, { ...evidence,
    rows: [{ ...row, roleConstraint: { A: "Ego", B: "CuttingIn" } }] }), null);
  assert.equal(validateModelLiability({ ...review, status: "insufficient_evidence",
    row_id: null, roles: null, shares: [], source_ids: [] }, { ...evidence, contacts: [], rows: [] })?.status,
  "insufficient_evidence");
});
