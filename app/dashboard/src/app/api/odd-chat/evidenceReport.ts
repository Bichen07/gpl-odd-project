import { createHash } from "node:crypto";
import type { AnalysisState } from "@/app/_shared/utils/analysisState";
import { trialEvidenceOverview } from "./selectedEvidence";

export type EvidenceReportTarget = {
  batchId: string; egoName: string; run: string; trialIds: string[]; reportSha256: string;
};

const MAX_TRIALS = 8;
const markdownText = (value: string) => value.replace(/[&<>]/g, (char) =>
  char === "&" ? "&amp;" : char === "<" ? "&lt;" : "&gt;").replace(/[\\`*_\[\]#]/g, "\\$&");

export function buildEvidenceReport(runDir: string, state: AnalysisState) {
  const { batchId, egoName, run, selection } = state;
  const { trialIds } = selection;
  if (trialIds.length < 1 || trialIds.length > MAX_TRIALS || selection.total !== trialIds.length) return null;
  const sections: string[] = [];
  const artifactHashes: Record<string, string> = {};
  for (const trialId of trialIds) {
    const evidence = trialEvidenceOverview(runDir, { ...state, actor: null, selection: { trialIds: [trialId], total: 1 } });
    const lines = [`## Trial ${trialId}`, "", ...evidence.answer.split("\n").map((line) => `- ${markdownText(line)}`)];
    if (evidence.evidenceSha256 && evidence.citations[0]) {
      const [annotation] = evidence.citations;
      const sources = [[annotation.label, evidence.evidenceSha256], ...Object.entries(evidence.artifactHashes ?? {})];
      for (const [source, digest] of sources) artifactHashes[source] = digest;
      lines.push("", "### Sources", "", ...sources.map(([source, digest]) =>
        `- ${markdownText(source)} · SHA-256 \`${digest}\``));
    }
    sections.push(lines.join("\n"));
  }
  if (!Object.keys(artifactHashes).length) return null;
  const markdown = [
    "# Selected trial evidence",
    "",
    `Batch ${batchId} · Ego ${markdownText(egoName)} · Run ${markdownText(run)}`,
    "",
    "This engineering summary uses existing indexed trial evidence. Actual detection, system intent, and liability require separate evidence. Illustrative assumptions are excluded. Zero model calls.",
    "",
    sections.join("\n\n"),
    "",
  ].join("\n");
  const reportSha256 = createHash("sha256").update(markdown).digest("hex");
  const target: EvidenceReportTarget = { batchId, egoName, run, trialIds, reportSha256 };
  return { target, markdown, artifactHashes };
}
