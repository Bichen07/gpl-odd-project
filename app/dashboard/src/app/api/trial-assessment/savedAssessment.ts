import { readScopedReport } from "../collision-assessments/store";
import type { EvidenceFact } from "./evidence";
import { candidateLiabilitySources } from "./liabilityDecision";
import { readSelectedAnalysis, validateMedoidTimeline, type SelectedAnalysis, type SelectedAnalysisIdentity } from "./selectedAnalysis";

function replayTimeline(record: SelectedAnalysis) {
  const coverage = record.actor_coverage?.Ego;
  if (record.decision_timeline && coverage) {
    const timeline = validateMedoidTimeline(record, coverage.start_s, coverage.end_s,
      record.verified_contacts[0]?.sampled_time_s);
    if (timeline) return { replay_timeline: timeline, timeline_origin: "generated" as const };
  }
  const verified = new Set(record.verified_contacts.map(({ fact_id }) => fact_id));
  const facts = new Map(record.facts.filter((fact) =>
    fact.status === "derived" && typeof fact.time_s === "number" && Number.isFinite(fact.time_s) &&
    fact.time_s >= 0 && fact.actors.length > 0 && fact.actors.every((actor) => {
      const coverage = record.actor_coverage?.[actor];
      return coverage && coverage.start_s - 1e-8 <= fact.time_s! && fact.time_s! <= coverage.end_s + 1e-8;
    }) && (fact.kind === "motion" || fact.kind === "interaction" ||
      (fact.kind === "contact" && verified.has(fact.id)) ||
      (fact.kind === "contributor" && fact.label.includes("center gap"))))
    .map((fact) => [fact.id, fact]));

  const generated = record.trial_timeline?.events.flatMap((event) => {
    const fact = facts.get(event.fact_id);
    return fact && Math.abs(event.time_s - fact.time_s!) <= 1e-8
      ? [{ ...event, label: fact.label }] : [];
  });
  if (generated?.length) return { replay_timeline: generated, timeline_origin: "generated" as const };
  return {
    replay_timeline: [...facts.values()].map((fact) => ({
      id: `replay-${fact.id}`, fact_id: fact.id, time_s: fact.time_s!, label: fact.label,
    })).sort((a, b) => a.time_s - b.time_s),
    timeline_origin: "replay_evidence" as const,
  };
}

export function readSavedAssessment(repository: string, scope: SelectedAnalysisIdentity) {
  for (const trialSpecific of [true, false]) {
    try {
      const { record, sha256 } = readSelectedAnalysis(repository, scope, undefined, trialSpecific);
      const report = readScopedReport(repository, scope, sha256, "assessment") as {
        trial?: string; facts?: EvidenceFact[];
        liability_candidates?: ReturnType<typeof candidateLiabilitySources>;
        analysis_artifact?: { sha256?: string };
      } | null;
      if (report?.trial !== scope.trial || !Array.isArray(report.facts) || report.analysis_artifact?.sha256 !== sha256) continue;
      return {
        ...report,
        liability_candidates: report.liability_candidates ?? candidateLiabilitySources(record),
        report_status: "saved",
        analysis_artifact: {
          ...report.analysis_artifact,
          contact_status: record.contact_status,
          markers: record.markers,
          trial_timeline: record.trial_timeline?.events ?? [],
          ...replayTimeline(record),
          workflow: trialSpecific ? "selected_trial" : "legacy",
        },
      };
    } catch { /* Try the existing medoid path for this exact scope. */ }
  }
  return null;
}
