import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import type { AnalysisState } from "@/app/_shared/utils/analysisState";
import type { GuidedAnswer } from "@/app/_shared/utils/guidedQa";
import { runSourcePath } from "@/app/api/_lib/runArtifactPaths";

export function selectedEvidenceAnswer(runDir: string, state: AnalysisState): GuidedAnswer {
  const answer = (text: string, limitation: string): GuidedAnswer => ({
    scope: "data_grounded", answer: text, citations: [], limitations: [limitation], suggestions: [],
  });
  const trialId = state.actor?.trialId ?? (state.selection.total === 1 ? state.selection.trialIds[0] : null);
  const time = state.replayer.seconds;
  if (!trialId || time == null) {
    return answer("Select one trial and set the Replayer playhead in Time mode.", "A specific trial and time are required for this answer.");
  }
  try {
    const root = realpathSync(runDir);
    const manifest = JSON.parse(readFileSync(runSourcePath(root, ["manifest.json"]), "utf8"));
    const matches = (manifest.clusters ?? []).filter((cluster: { trial_id?: unknown }) => String(cluster.trial_id) === trialId);
    if (matches.length !== 1) throw new Error("Unmatched medoid");
    const cluster = matches[0];
    if (!/^\d+$/.test(String(cluster.label))) throw new Error("Invalid cluster");
    const relative = `cluster${cluster.label}/processed/action_annotations.yaml`;
    if (cluster.action_annotations?.path !== relative) throw new Error("Missing evidence index");
    const file = realpathSync(path.join(root, relative));
    if (file !== path.join(root, relative)) throw new Error("Unexpected evidence location");
    const bytes = readFileSync(file);
    if (createHash("sha256").update(bytes).digest("hex") !== cluster.action_annotations.sha256) {
      throw new Error("Evidence hash mismatch");
    }
    const document = parse(bytes.toString("utf8"));
    if (document?.schema_version !== "action-annotations/v1" || String(document.trial_id) !== trialId) throw new Error("Different trial");
    const rows = (document.annotations ?? []).filter((item: {
      actor?: { track_id?: unknown }; start_time: number; end_time: number;
    }) => (!state.actor || String(item.actor?.track_id) === state.actor.trackId) &&
      (item.start_time === item.end_time ? Math.abs(item.start_time - time) < 0.0005 :
        item.start_time <= time && time < item.end_time)).slice(0, 6);
    const lines = rows.map((item: {
      actor: { name: string }; short_label: string; start_time: number; end_time: number;
      measurements?: { key: string; value: number; unit: string }[];
    }) => {
      const span = item.start_time === item.end_time ? `at ${item.start_time} s` : `${item.start_time}–${item.end_time} s`;
      const values = (item.measurements ?? []).slice(0, 3).map(({ key, value, unit }) => `${key.replaceAll("_", " ")} ${value} ${unit}`);
      return `${item.actor.name}: ${item.short_label} (${span})${values.length ? ` · ${values.join(", ")}` : ""}`;
    });
    const query = new URLSearchParams({
      batch: state.batchId, ego: "ITRI", run: state.run, cluster: String(cluster.label), trial: trialId,
    });
    return {
      scope: "data_grounded",
      answer: lines.length ? lines.join("\n") : `No matching annotation for trial ${trialId} at ${time.toFixed(2)} s.`,
      citations: [{ label: `Trial ${trialId} · ${relative}`, href: `/api/replayer-evidence?${query}` }],
      limitations: ["Derived action evidence. Actual detection, driver intent, and causal responsibility are unavailable from these annotations."],
      suggestions: ["How do I use Replayer?"],
    };
  } catch {
    return answer(`Verified annotations are unavailable for trial ${trialId}.`, "Only a matching, indexed medoid artifact can answer this question.");
  }
}
