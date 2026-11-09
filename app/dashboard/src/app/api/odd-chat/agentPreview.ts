import { createHash, randomUUID } from "node:crypto";
import type { AnalysisState } from "@/app/_shared/utils/analysisState";
import { explainGuidedScope, requestedReplayerTime, type GuidedAnswer } from "@/app/_shared/utils/guidedQa";
import { readIndexedAnnotations, selectedEvidenceAnswer, trialEvidenceOverview, trialSensitivityAnswer,
  trialTimelineAnswer, wantsTrialEvidenceOverview, wantsTrialSensitivity, wantsTrialTimeline } from "./selectedEvidence";
import type { ReplayerApprovalBinding } from "../_lib/replayerApproval";
import { readCollisionWindow } from "./collisionWindow";
import { buildEvidenceReport } from "./evidenceReport";
import { searchRunArtifacts, summarizeSelection } from "./agentEvidence";

const previewTools = ["describe_current_view", "get_trial_evidence", "summarize_selection", "search_run_artifacts",
  "propose_analysis", "propose_navigation", "propose_evidence_report", "propose_collision_window"] as const;
type PreviewTool = typeof previewTools[number];

export function parsePreviewTool(value: unknown): PreviewTool {
  if (!value || typeof value !== "object" || !("tool" in value) ||
      Object.keys(value).length !== 1 ||
      !previewTools.some((tool) => tool === value.tool)) {
    throw new Error("The requested tool or arguments are outside the preview allow-list.");
  }
  return value.tool as PreviewTool;
}

export function wantsEvidenceReport(question: string) {
  return /^(?:export (?:an? )?evidence report|匯出證據報告)[.?!。？]?$/i.test(question.trim());
}

export function previewAnalysis(state: AnalysisState) {
  return {
    method: "inspect_actor_annotations" as const,
    trialId: state.actor?.trialId ?? (state.selection.total === 1 ? state.selection.trialIds[0] : null),
    trackId: state.actor?.trackId ?? null,
    seconds: state.replayer.seconds,
    output: "Actor annotations and missing evidence for the selected playhead",
    affectedView: "Replayer evidence only",
    assumptions: "Uses indexed annotations. Detection, intent, and responsibility require separate evidence.",
    modelCalls: 0,
    estimatedDuration: "One local artifact lookup",
    execution: "disabled" as const,
  };
}

export function requestedCollisionWindow(question: string): number | null {
  const match = /^(?:analyze (?:the )?(?:collision|conflict) window at\s*|分析\s*)([0-9]{1,6}(?:\.[0-9]{1,3})?)\s*(?:s|seconds?|秒(?:的)?(?:碰撞|衝突)窗口)[.?!。？]?$/i
    .exec(question.trim());
  return match ? Number(match[1]) : null;
}

function collisionWindowPreview(runDir: string, state: AnalysisState, question: string) {
  const markerSeconds = requestedCollisionWindow(question);
  const trialId = state.selection.total === 1 ? state.selection.trialIds[0] : null;
  const base = { scope: "analysis_request" as const, citations: [], limitations: [], suggestions: [] };
  if (!trialId || markerSeconds == null) {
    return { answer: { ...base, answer: "Select one trial and specify an event marker in seconds." } };
  }
  const window = readCollisionWindow(runDir, state, markerSeconds);
  if (!window) {
    return { answer: { ...base, answer: `No verified event marker for trial ${trialId} at ${markerSeconds} s. Ask “Show collision timeline” to see indexed timestamps.` } };
  }
  const { target, citation } = window;
  return {
    answer: {
      ...base,
      answer: `Collision-window analysis preview for trial ${trialId} at ${markerSeconds} s.`,
      citations: [citation],
      limitations: ["The window is an analyst review interval. Existing annotation coverage can end within it. Actual detection, decision intent and avoidability require separate evidence."],
      evidenceSha256: target.evidenceSha256,
    },
    proposal: {
      method: "collision_window" as const,
      trialId, trackId: null, seconds: markerSeconds, startSeconds: target.startSeconds, endSeconds: target.endSeconds,
      output: "Per-actor motion intervals clipped to the review window, indexed events, and uncovered time per actor",
      affectedView: "Conversation results",
      assumptions: "Use derived annotations from the cited file. Treat uncovered time as unknown.",
      modelCalls: 0,
      estimatedDuration: "One local annotation file",
      execution: "requires_confirmation" as const,
    },
    target,
  };
}

export type AnalysisPreview = ReturnType<typeof previewAnalysis> | NonNullable<ReturnType<typeof collisionWindowPreview>["proposal"]>;
export type PreviewAudit = {
  requestId: string;
  tool: PreviewTool;
  stateSha256: string;
  evidenceSha256: string | null;
  artifactHashes?: Record<string, string>;
  latencyMs: number;
  execution: "read_or_preview_only";
  modelCalls: 0;
  citations: GuidedAnswer["citations"];
};

export type NavigationTarget = ReplayerApprovalBinding["target"] & { evidenceSha256: string };

function findIndexedEvent(runDir: string, state: AnalysisState, trialId: string, seconds: number) {
  try {
    const { document, batchVerified, evidenceSha256, citation } = readIndexedAnnotations(runDir, state.batchId, state.run, trialId, state.egoName);
    type Marker = { verb: string; start_time: number; end_time: number; evidence?: { status?: string } };
    const found = batchVerified && document.annotations.some((item: Marker) =>
      (item.verb === "conflict" || item.verb === "collision") && item.start_time === seconds &&
      item.end_time === seconds && item.evidence?.status === "derived");
    if (found) return {
      target: { batchId: state.batchId, run: state.run, egoName: state.egoName, trialId, seconds, evidenceSha256 },
      citation,
    };
  } catch {
    // An unverified or unreadable artifact cannot support a navigation preview.
  }
  return null;
}

export function resolveNavigationMarker(runDir: string, state: AnalysisState, seconds: number) {
  const trialId = state.selection.total === 1 && state.selection.trialIds.length === 1
    ? state.selection.trialIds[0] : null;
  if (!trialId || state.replayer.mode !== "time" || !state.replayer.paused) return null;
  return findIndexedEvent(runDir, state, trialId, seconds);
}

function navigationPreview(runDir: string, state: AnalysisState, question: string): GuidedAnswer & {
  evidenceSha256?: string; navigationTarget?: NavigationTarget;
} {
  const base = {
    scope: "analysis_request" as const,
    citations: [],
    limitations: ["Preview only. The playhead and selection were not changed."],
    suggestions: [],
  };
  const seconds = requestedReplayerTime(question);
  const trialId = state.selection.total === 1 && state.selection.trialIds.length === 1
    ? state.selection.trialIds[0] : null;
  if (!trialId || state.replayer.mode !== "time" || !state.replayer.paused || seconds == null) {
    return { ...base, answer: "Select one trial, pause Replayer in Time mode, and request a marker in seconds." };
  }
  const displayTime = seconds.toLocaleString("en-US", {
    useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 3,
  });
  const marker = resolveNavigationMarker(runDir, state, seconds);
  if (marker) return {
    ...base,
    answer: `Navigation preview: seek trial ${trialId} to the verified event marker at ${displayTime} s.`,
    citations: [marker.citation], evidenceSha256: marker.target.evidenceSha256, navigationTarget: marker.target,
  };
  return { ...base, answer: `No verified event marker for trial ${trialId} at ${displayTime} s.` };
}

export function runPreviewTool(request: unknown, runDir: string, state: AnalysisState, question: string) {
  const start = performance.now();
  const tool = parsePreviewTool(request);
  const stateSha256 = createHash("sha256").update(JSON.stringify(state)).digest("hex");
  const collisionWindow = tool === "propose_collision_window" ? collisionWindowPreview(runDir, state, question) : null;
  const proposal = collisionWindow?.proposal ?? (tool === "propose_analysis" ? previewAnalysis(state) : undefined);
  const report = tool === "propose_evidence_report" ? buildEvidenceReport(runDir, state) : null;
  const answer: GuidedAnswer & { evidenceSha256?: string; navigationTarget?: NavigationTarget; artifactHashes?: Record<string, string> } =
    collisionWindow?.answer ?? (tool === "propose_evidence_report" ? {
      scope: "analysis_request",
      answer: report ? `Local Markdown evidence report for trial(s) ${report.target.trialIds.join(", ")}. Review and confirm to download.` :
        "Select one to eight trials with at least one verified trial artifact to preview a report.",
      citations: [],
      limitations: ["Existing trial summaries and source hashes only. Zero model calls."],
      suggestions: [],
      artifactHashes: report?.artifactHashes,
    } :
    tool === "get_trial_evidence" ? (wantsTrialEvidenceOverview(question)
      ? trialEvidenceOverview(runDir, state) : wantsTrialSensitivity(question)
        ? trialSensitivityAnswer(runDir, state) : wantsTrialTimeline(question)
          ? trialTimelineAnswer(runDir, state) : selectedEvidenceAnswer(runDir, state)) :
    tool === "summarize_selection" ? summarizeSelection(runDir, state) :
    tool === "search_run_artifacts" ? searchRunArtifacts(runDir, state) :
    tool === "propose_navigation" ? navigationPreview(runDir, state, question) :
    explainGuidedScope(tool === "describe_current_view" ? "interface_method" : "analysis_request", question)!);
  const { evidenceSha256, navigationTarget, artifactHashes, ...guidedAnswer } = answer;
  const audit: PreviewAudit = {
    requestId: randomUUID(), tool, stateSha256, evidenceSha256: evidenceSha256 ?? null,
    ...(artifactHashes ? { artifactHashes } : {}),
    latencyMs: Math.round(performance.now() - start),
    execution: "read_or_preview_only", modelCalls: 0, citations: answer.citations,
  };
  return {
    guidedAnswer,
    proposal,
    navigationTarget,
    evidenceReportTarget: report?.target,
    collisionWindowTarget: collisionWindow?.target,
    audit,
  };
}
