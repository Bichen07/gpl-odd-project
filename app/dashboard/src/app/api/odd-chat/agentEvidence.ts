import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import path from "node:path";
import type { AnalysisState } from "@/app/_shared/utils/analysisState";
import type { GuidedAnswer } from "@/app/_shared/utils/guidedQa";
import { readClusteringSnapshot } from "../_lib/clusteringSnapshot";
import { runArtifactPath } from "../_lib/runArtifactPaths";
import { readEvidenceFile } from "../_lib/trialEvidenceFiles";

const catalog = [
  { key: "oddAllTrials", title: "All-trials export" },
  { key: "oddBoundaryExport", title: "Native boundary export" },
  { key: "oddBriefing", title: "ODD briefing" },
] as const;

type EvidenceAnswer = GuidedAnswer & { evidenceSha256?: string; artifactHashes?: Record<string, string> };

function checkedRoot(runDir: string, { batchId, egoName }: AnalysisState) {
  const root = realpathSync(runDir);
  if (root !== path.resolve(runDir)) throw new Error("Unexpected run location");
  const { manifest } = readClusteringSnapshot(root);
  if (manifest?.batch_id != null && String(manifest.batch_id) !== batchId) throw new Error("Different batch");
  if (manifest?.ego_name !== undefined && manifest.ego_name !== egoName) throw new Error("Different Ego");
  return root;
}

function readArtifact(root: string, state: AnalysisState, entry: typeof catalog[number]) {
  const file = runArtifactPath(root, entry.key);
  const bytes = readEvidenceFile(root, file);
  const document = JSON.parse(bytes.toString("utf8"));
  const identity = entry.key === "oddBriefing" ? document?.run : document;
  if (String(identity?.batch_id) !== state.batchId || identity?.folder !== state.run ||
      (identity.ego_name !== undefined && identity.ego_name !== state.egoName) ||
      (entry.key === "oddAllTrials" && !Array.isArray(document.trials))) throw new Error("Unverified export identity");
  const relative = path.relative(root, file);
  const query = new URLSearchParams({ batchId: state.batchId, folder: state.run, egoName: state.egoName });
  const citation = {
    label: `${entry.title} · ${relative}`,
    ...(entry.key === "oddBoundaryExport" ? { href: `/api/odd-boundary-export?${query}` } : {}),
  };
  return { document, citation, relative, sha256: createHash("sha256").update(bytes).digest("hex") };
}

const base = { scope: "data_grounded" as const, citations: [], limitations: [], suggestions: [] };

export function summarizeSelection(runDir: string, state: AnalysisState): EvidenceAnswer {
  const ids = new Set(state.selection.trialIds);
  if (!ids.size) return { ...base, answer: "Select trials in the Dashboard to summarize their exported outcomes." };
  try {
    const { document, citation, sha256 } = readArtifact(checkedRoot(runDir, state), state, catalog[0]);
    const outcomes = new Map<string, boolean | null>();
    for (const row of document.trials) {
      const id = String(row?.trial_id);
      if (!ids.has(id)) continue;
      outcomes.set(id, !outcomes.has(id) && typeof row.passed === "boolean" ? row.passed : null);
    }
    const values = [...outcomes.values()];
    const passed = values.filter((value) => value === true).length;
    const failed = values.filter((value) => value === false).length;
    return {
      ...base,
      answer: `Across ${ids.size} supplied trial IDs: ${passed} passed, ${failed} failed, ${ids.size - passed - failed} unavailable.`,
      citations: [citation],
      evidenceSha256: sha256,
      limitations: [
        "Outcomes reflect the saved export. Missing or duplicate trial rows are unavailable.",
        ...(state.selection.total > ids.size
          ? [`${state.selection.total - ids.size} additional selected IDs were outside the supplied context.`] : []),
      ],
    };
  } catch {
    return { ...base, answer: "No verified all-trials export is available for this selection.",
      limitations: ["A readable export with the same batch and run is required."] };
  }
}

export function searchRunArtifacts(runDir: string, state: AnalysisState): EvidenceAnswer {
  const citations: GuidedAnswer["citations"] = [];
  const artifactHashes: Record<string, string> = {};
  let root: string | null = null;
  try {
    root = checkedRoot(runDir, state);
  } catch {
    // All registered artifacts are unavailable when the active run cannot be verified.
  }
  const availability = catalog.map((entry) => {
    if (!root) return `${entry.title}: unavailable`;
    try {
      const { citation, relative, sha256 } = readArtifact(root, state, entry);
      citations.push(citation);
      artifactHashes[relative] = sha256;
      return `${entry.title}: available`;
    } catch {
      return `${entry.title}: unavailable`;
    }
  });
  return { ...base, answer: availability.join("\n"), citations, artifactHashes,
    limitations: ["Availability refers to the three registered run artifacts. It does not establish a safety certification."] };
}
