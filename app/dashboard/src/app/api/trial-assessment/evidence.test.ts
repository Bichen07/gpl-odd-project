import assert from "node:assert/strict";
import path from "node:path";
import { assessmentArchive } from "./archiveIdentity";
import { adaptMedoidTimeline, validateMedoidTimeline } from "./selectedAnalysis";
import { test } from "node:test";
import { assessmentRunForTrial, boundTrialInputs, clearanceSamples, explanationContext, inspectEsminiCsv, interpretReview, type ReplaySample } from "./evidence";

test("extracts action timing, ahead distance and ego speed from existing medoid context", () => {
  const context = "- At t=5.40 s, Ego begins acceleration (ends at t=7.40 s); CuttingIn azimuth relative to Ego heading=FRONT (21.4°); CuttingIn position in Ego coordinates=(16.4 m ahead of ego, 6.4 m left of ego); minimum distance between vehicle boundaries=12.1 m; ego speed=6.5 m/s.";
  assert.deepEqual(clearanceSamples(context), [{
    time_s: 5.4, target: "CuttingIn", clearance_m: 12.1,
    action_context: "Ego began acceleration at 6.5 m/s while CuttingIn was 16.4 m ahead; body clearance was 12.1 m",
  }]);
});

const actors: Record<string, ReplaySample[]> = { Ego: [[0, 1, 2, 0.1], [0.1, 1.2, 2, 0.1]] };

test("preserves a stopped interval that extends into contact and gates simultaneous motion claims", () => {
  const context = explanationContext([
    { id: "e1", kind: "contact", label: "Ego ↔ Parking", status: "derived", actors: ["Ego", "Parking"], time_s: 14.08, source: "/api/source" },
    { id: "e2", kind: "motion", label: "Stopped", status: "derived", actors: ["Parking"], time_s: 0, end_s: 14.08, source: "/api/source" },
    { id: "e3", kind: "motion", label: "Decelerating", status: "derived", actors: ["Ego"], time_s: 6.3, end_s: 14.08, source: "/api/source" },
  ]);
  assert.equal(context[1].end_s, 14.08);
  const observed = {text: "Ego and Parking made contact.", evidence_ids: ["e1"]};
  const interpretation = {text: "Ego was slowing while Parking remained stationary.", evidence_ids: ["e2", "e3"]};
  assert(interpretReview({observed, interpretation, conditional: null}, context));
  assert.equal(interpretReview({observed, interpretation: {text: "Both vehicles moved simultaneously.", evidence_ids: ["e3"]}, conditional: null}, context), null);
});

function csv(extra = "0.000,0.000,0.750,1.800,4.500,1.500,2,255", name = "Ego", x = "1.000", y = "2.000") {
  return [
    "Version: 2",
    "time,name,x,y,h",
    `0.000,${name},${x},${y},0.100,${extra}`,
    `0.100,${name},1.200,2.000,0.100,${extra}`,
  ].join("\n");
}

test("attribution prose cites the movement evidence and omits braking tests", () => {
  const context = explanationContext([
    { id: "e1", kind: "contact", label: "Ego ↔ Other", status: "derived", actors: ["Ego", "Other"], time_s: 10.7, source: "/api/source" },
    { id: "e2", kind: "contributor", label: "Other moved toward Ego", status: "derived", actors: ["Ego", "Other"], time_s: 10.7, source: "/api/source" },
  ]);
  assert.deepEqual(context.map(({ id }) => id), ["e1", "e2"]);
  const output = {
    observed: {text: "Ego and Other made contact.", evidence_ids: ["e1"]},
    interpretation: {text: "Other moved toward Ego as lateral clearance narrowed.", evidence_ids: ["e2"]},
    conditional: null,
  };
  assert.equal(interpretReview(output, context)?.length, 2);
  assert.equal(interpretReview({ ...output, conditional: {text: "Modeled braking by Ego removed sampled contact.", evidence_ids: ["e2"]} }, context), null);
  assert.equal(interpretReview({ ...output, interpretation: { ...output.interpretation, evidence_ids: ["e99"] } }, context), null);
  assert.equal(interpretReview({ ...output, observed: { ...output.observed, evidence_ids: ["e99"] } }, context), null);
  assert.equal(interpretReview({ ...output, interpretation: { ...output.interpretation, text: "Other was at fault." } }, context), null);
  assert.equal(interpretReview({ ...output, interpretation: { ...output.interpretation, text: "Other contributed more lateral movement." } }, context), null);
  assert.equal(interpretReview({ ...output, interpretation: { ...output.interpretation, text: "Ego braked at 8 seconds." } }, context), null);
});

test("near miss explanation cannot substitute a collision or cite an unevaluated response", () => {
  const context = explanationContext([
    { id: "e1", kind: "interaction", label: "Near miss", status: "derived", actors: ["Ego", "Other"], time_s: 9.7, source: "/api/source" },
    { id: "e2", kind: "motion", label: "Decelerating", status: "derived", actors: ["Ego"], time_s: 9.2, source: "/api/source" },
    { id: "e3", kind: "motion", label: "Accelerating", status: "derived", actors: ["Other"], time_s: 3.9, source: "/api/source" },
    { id: "e4", kind: "contributor", label: "Lateral approach", status: "derived", actors: ["Ego", "Parking"], time_s: 9.7, source: "/api/source" },
    { id: "e5", kind: "motion", label: "Accelerating", status: "derived", actors: ["Ego"], time_s: 2.4, end_s: 6.9, source: "/api/source" },
  ]);
  assert.deepEqual(context.map(({ id }) => id), ["e1", "e2"]);
  const output = {
    observed: {text: "The archive shows a near miss between Ego and Other.", evidence_ids: ["e1"]},
    interpretation: {text: "Ego was slowing as the vehicles approached.", evidence_ids: ["e2"]},
    conditional: null,
  };
  assert.equal(interpretReview(output, context)?.length, 2);
  assert.equal(interpretReview({ ...output, observed: { ...output.observed, text: "Ego collided with Other." } }, context), null);
});

test("esmini geometry accepts a box-center source and rejects the listed failures", () => {
  const matched = inspectEsminiCsv(csv(), actors);
  assert.equal(matched.check.status, "verified");
  assert.equal(matched.check.reference_point, "box_center");
  assert.deepEqual(matched.footprints?.Ego, { width: 1.8, length: 4.5 });
  assert.equal(inspectEsminiCsv(csv(undefined, "Other"), actors).check.reason,
    "Actor names in the esmini source do not match the replay.");
  assert.match(inspectEsminiCsv("time,name,x,y,h\n0,Ego,1,2,0.1\n", actors).check.reason ?? "", /reference point or vehicle dimensions/);
  assert.match(inspectEsminiCsv(csv("0.500,0.000,0.750,1.800,4.500,1.500"), actors).check.reason ?? "", /box center/);
  assert.match(inspectEsminiCsv(csv(undefined, "Ego", "9.000"), actors).check.reason ?? "", /not time-aligned/);
});


test("pins exact archive trial assignments and excludes unbound Batch 7 CSVs", () => {
  const repository = path.resolve(process.cwd(), "../..");
  const verify = (batch: string, run: string, trial: string) =>
    assessmentArchive(repository, batch, "ITRI", run, trial);
  assert.equal(verify("7", "4_cluster_s=0.4804", "2951")?.label, "2");
  assert.equal(verify("7", "4_cluster_s=0.4804", "2952")?.label, "0");
  assert.equal(verify("8", "6_cluster_s=0.5947", "7752")?.label, "3");
  assert.equal(verify("8", "6_cluster_s=0.6113", "7752")?.label, "4");
  assert.equal(verify("8", "6_cluster_s=0.5947", "7708")?.label, "3");
  assert.equal(verify("9", "4_cluster_s=0.7482", "10230")?.label, "3");
  assert.equal(verify("8", "4_cluster_s=0.7482", "10230"), null);
  assert.equal(assessmentRunForTrial(repository, "8", "ITRI", "7752", "3_cluster_s=0.8032"), "6_cluster_s=0.5947");
  const unbound = boundTrialInputs(repository, "7", "7746", "ITRI", "4_cluster_s=0.4804", "", true, actors);
  assert.equal(unbound.geometry_check?.status, "unverified");
  assert.equal(unbound.verified_footprints, undefined);
});


test("legacy timeline requires the same trial and a confirmed zero-offset clock", () => {
  const card = { trial_id: "7752", time_origin: "payload_observation_clip", clip_start_esmini_s: 0,
    decision_timeline: [{ timestamp: 12.12, description: "Contact", why: "Legacy interpretation" }] };
  assert.equal(adaptMedoidTimeline(card, "7708", 0, 13), null);
  assert.equal(adaptMedoidTimeline({ ...card, clip_start_esmini_s: 1 }, "7752", 0, 13), null);
  assert.deepEqual(adaptMedoidTimeline(card, "7752", 0, 9), []);
  assert.deepEqual(adaptMedoidTimeline(card, "7752", 0, 13), [{
    time_s: 12.12, description: "Contact", interpretation: "Legacy interpretation", status: "legacy_interpretation",
  }]);
});

test("selected trial requires the shared medoid timeline shape and verified outcome time", () => {
  const decision_timeline = Array.from({ length: 7 }, (_, timestamp) => ({
    timestamp, description: timestamp === 6 ? "CuttingIn side-swipes Ego" : "Ego slows down",
  }));
  assert.deepEqual(validateMedoidTimeline({ decision_timeline }, 0, 8, 6)?.map(({ time_s }) => time_s), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(validateMedoidTimeline({ decision_timeline: decision_timeline.slice(-2) }, 0, 8, 6)?.map(({ time_s }) => time_s), [5, 6]);
  const tooMany = Array.from({ length: 16 }, (_, timestamp) => ({
    timestamp, description: timestamp === 15 ? "CuttingIn side-swipes Ego" : "Ego slows down",
  }));
  assert.equal(validateMedoidTimeline({ decision_timeline: tooMany }, 0, 15, 15), null);
  assert.equal(validateMedoidTimeline({ decision_timeline }, 0, 8, 7), null);
  assert.equal(validateMedoidTimeline({ decision_timeline: [decision_timeline[0], ...decision_timeline] }, 0, 8, 6), null);
});
