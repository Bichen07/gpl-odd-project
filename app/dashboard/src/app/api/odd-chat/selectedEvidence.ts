import { indexedMedoidAnnotations } from "../_lib/clusterPaths";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import type { AnalysisState } from "@/app/_shared/utils/analysisState";
import { requestedReplayerTime, type GuidedAnswer } from "@/app/_shared/utils/guidedQa";
import { readClusteringSnapshot } from "@/app/api/_lib/clusteringSnapshot";
import { readConditionalTrialEvidence, readEvidenceFile, readSupportingTrialEvidence } from "@/app/api/_lib/trialEvidenceFiles";

export function readIndexedAnnotations(runDir: string, batchId: string, run: string, trialId: string, egoName: string) {
  const root = realpathSync(runDir);
  if (root !== path.resolve(runDir)) throw new Error("Unexpected run location");
  const { manifest } = readClusteringSnapshot(root);
  if (!manifest || !Array.isArray(manifest.clusters)) throw new Error("Missing cluster manifest");
  if (manifest.ego_name !== undefined && manifest.ego_name !== egoName) throw new Error("Different Ego");
  const batchVerified = String(manifest.batch_id) === batchId;
  if (manifest.batch_id != null && !batchVerified) throw new Error("Different batch");
  const matches = (manifest.clusters ?? []).filter((cluster: { trial_id?: unknown }) => String(cluster.trial_id) === trialId);
  if (matches.length !== 1) throw new Error("Unmatched medoid");
  const cluster = matches[0];
  if (!/^\d+$/.test(String(cluster.label))) throw new Error("Invalid cluster");
  const file = indexedMedoidAnnotations(root, String(cluster.label), trialId, cluster.action_annotations?.path);
  const relative = path.relative(root, file);
  const bytes = readEvidenceFile(root, file);
  const evidenceSha256 = createHash("sha256").update(bytes).digest("hex");
  if (evidenceSha256 !== cluster.action_annotations.sha256) {
    throw new Error("Evidence hash mismatch");
  }
  const document = parse(bytes.toString("utf8"));
  if (document?.schema_version !== "action-annotations/v1" || String(document.trial_id) !== trialId || !Array.isArray(document.annotations)) throw new Error("Different trial");
  const query = new URLSearchParams({
    batch: batchId, ego: egoName, run, cluster: String(cluster.label), trial: trialId,
  });
  return {
    root, cluster: String(cluster.label),
    document,
    batchVerified,
    evidenceSha256,
    citation: { label: `Trial ${trialId} · ${relative}`, href: `/api/replayer-evidence?${query}` },
  };
}

const evidenceStatuses = new Set(["recorded", "derived", "configured", "assumed", "unavailable"]);
const status = (entry: { status?: string; source?: string } | null | undefined) =>
  entry?.status && evidenceStatuses.has(entry.status) && typeof entry.source === "string" && entry.source.trim()
    ? entry.status : "unavailable";
const verdicts = new Set(["unavoidable_under_stated_assumptions", "may_be_system_issue",
  "depends_on_capability_limit", "insufficient_data"]);

export function wantsTrialEvidenceOverview(question: string) {
  return /^(?:summari[sz]e (?:the )?(?:selected )?trial evidence|what evidence is available for the selected trial|show capability evidence for the selected trial)[.?!]?$/i
    .test(question.trim());
}

export function wantsTrialSensitivity(question: string) {
  return /^(?:compare (?:the )?(?:selected )?trial assumptions|show (?:the )?(?:selected )?trial sensitivity|比較(?:所選)?試驗的假設)[.?!。？]?$/i
    .test(question.trim());
}

export function wantsTrialTimeline(question: string) {
  return /^(?:show (?:the )?(?:collision|conflict) timeline|列出(?:碰撞|衝突)時序)[.?!。？]?$/i.test(question.trim());
}

export function trialTimelineAnswer(runDir: string, state: AnalysisState): ReturnType<typeof trialEvidenceOverview> {
  const trialId = state.selection.total === 1 ? state.selection.trialIds[0] : null;
  const base = { scope: "data_grounded" as const, citations: [], limitations: [], suggestions: [] };
  if (!trialId) return { ...base, answer: "Select one trial to inspect its collision and conflict timeline." };
  try {
    const { document, evidenceSha256, citation } = readIndexedAnnotations(runDir, state.batchId, state.run, trialId, state.egoName);
    const timestamps = new Map<number, Set<string>>();
    for (const item of document.annotations) {
      if ((item?.verb !== "collision" && item?.verb !== "conflict") ||
          status(item.evidence) !== "derived" || !Number.isFinite(item.start_time) ||
          item.start_time < 0 || item.start_time !== item.end_time ||
          typeof item.actor?.name !== "string" || !/^[^\x00-\x1f\x7f]{1,64}$/.test(item.actor.name) ||
          typeof item.short_label !== "string" || !/^[^\x00-\x1f\x7f]{1,96}$/.test(item.short_label)) continue;
      const labels = timestamps.get(item.start_time) ?? new Set<string>();
      labels.add(`${item.actor.name}: ${item.short_label}`);
      timestamps.set(item.start_time, labels);
    }
    const sorted = [...timestamps].sort(([left], [right]) => left - right);
    const shown = sorted.slice(0, 12);
    const lines = shown.map(([seconds, labels]) => {
      const text = [...labels].slice(0, 6).join(" · ");
      return `${seconds} s · ${text}${labels.size > 6 ? ` · ${labels.size - 6} more labels in source` : ""}`;
    });
    const jumpQuestion = shown.map(([seconds]) => `Jump to ${seconds} s`)
      .find((question) => requestedReplayerTime(question) != null);
    return {
      ...base,
      answer: lines.length ? [`Trial ${trialId} · derived collision and conflict annotations`, ...lines,
        ...(sorted.length > shown.length ? [`${sorted.length - shown.length} later timestamps are available in the source.`] : []),
      ].join("\n") : `No indexed derived collision or conflict markers for trial ${trialId}.`,
      citations: [citation], evidenceSha256,
      limitations: ["Actor labels at the same time are grouped. This timeline reports annotations and does not establish actual detection, intent, or the absence of a collision."],
      suggestions: [...(jumpQuestion ? [jumpQuestion] : []), "Summarize trial evidence"],
    };
  } catch {
    return { ...base, answer: `Verified collision and conflict annotations are unavailable for trial ${trialId}.` };
  }
}

export function trialSensitivityAnswer(runDir: string, state: AnalysisState): ReturnType<typeof trialEvidenceOverview> {
  const trialId = state.selection.total === 1 ? state.selection.trialIds[0] : null;
  const base = { scope: "data_grounded" as const, citations: [], limitations: [], suggestions: [] };
  if (!trialId) return { ...base, answer: "Select one trial to compare its illustrative assumptions." };
  try {
    const { root, cluster, citation, evidenceSha256 } = readIndexedAnnotations(runDir, state.batchId, state.run, trialId, state.egoName);
    try {
      const conditional = readConditionalTrialEvidence(root, cluster, trialId);
      const lines = conditional.artifacts.map(({ document }) => {
        const entry = document.fov_range_opportunity;
        const opportunity = Number.isFinite(entry?.time_s)
          ? `${entry.time_s} s${entry.left_censored ? " (first recorded frame; earlier entry unknown)" : ""}` : "unavailable";
        const scenarios = Array.isArray(document.scenarios) ? document.scenarios.map((row: { id?: string; sampled_overlap?: boolean }) =>
          `${row.id}: ${row.sampled_overlap === true ? "sampled overlap" : row.sampled_overlap === false ? "no sampled overlap" : "unavailable"}`).join(", ") : "unavailable";
        return `${document.profile.profile_id} (assumed): range candidate ${opportunity}; assumed response ${document.assumed_response_s ?? "unavailable"} s; ${scenarios}.`;
      });
      return {
        ...base,
        answer: [`Trial ${trialId} · conditional sampled counterfactuals (assumed profiles)`, ...lines].join("\n"),
        citations: [{ label: `Trial ${trialId} · conditional profiles and input sources`, href: `${citation.href}&kind=conditional` }],
        evidenceSha256,
        artifactHashes: { [conditional.relative]: conditional.indexSha256, ...Object.fromEntries(conditional.artifacts.map((a) => [a.relative, a.sha256])) },
        limitations: ["Actual detection and occlusion are unavailable. Profiles and vehicle dimensions are assumed; actor reference points are treated as rectangle centers. The other actor follows its archived trajectory; sampled overlap is not a legal or unconditional avoidability conclusion."],
        suggestions: ["Summarize trial evidence"],
      };
    } catch { /* Existing packs may only have the legacy stopping-distance sensitivity. */ }
    const card = readSupportingTrialEvidence(root, cluster, trialId, "capability");
    const profile = card.document.illustrative_assumptions;
    const sensitivity = profile?.sensitivity;
    if (profile?.profile_version !== "phase-a-illustrative-assumptions/v1" ||
        profile.primary_verdict_unchanged !== true || sensitivity?.status !== "illustrative_only" ||
        sensitivity.method !== "straight_line_stop_distance_at_collision_speed") {
      throw new Error("Missing supported sensitivity profile");
    }
    const inputs: { key?: string; unit?: string; status?: string; value?: number; source?: string; rationale?: string }[] =
      Array.isArray(profile.assumptions) ? profile.assumptions : [];
    const assumptions = (unit: string, prefix: string) => inputs.filter((input) =>
      input?.status === "assumed" && input.unit === unit && typeof input.key === "string" &&
      input.key.startsWith("illustrative_") && input.key.includes(prefix) && Number.isFinite(input.value) &&
      typeof input.source === "string" && input.source.trim() &&
      typeof input.rationale === "string" && input.rationale.trim());
    const delays = assumptions("s", "response_time");
    const brakes = assumptions("m/s^2", "brake");
    const rows = sensitivity.rows;
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > 8) throw new Error("Unsupported sensitivity rows");
    const lines = rows.map((row) => {
      if (!row || !Number.isFinite(row.straight_line_stop_distance_m) || row.straight_line_stop_distance_m < 0 ||
          row.response_time_s < 0 || row.brake_deceleration_mps2 <= 0 ||
          !delays.some((input) => input.value === row.response_time_s) ||
          !brakes.some((input) => input.value === row.brake_deceleration_mps2)) {
        throw new Error("Sensitivity row missing assumed inputs");
      }
      return `${row.response_time_s} s delay + ${row.brake_deceleration_mps2} m/s² braking → ${row.straight_line_stop_distance_m} m stopping distance`;
    });
    return {
      ...base,
      answer: [`Trial ${trialId} · illustrative stopping-distance comparison (assumed inputs)`, ...lines].join("\n"),
      citations: [{ label: `Trial ${trialId} · ${card.relative} · input sources and rationale`, href: `${citation.href}&kind=capability` }],
      evidenceSha256,
      artifactHashes: { [card.relative]: card.sha256 },
      limitations: ["Uses the archived profile's straight-line estimates at collision speed. Actual detection, braking capability and collision avoidability remain unresolved by this comparison. The primary verdict is unchanged."],
      suggestions: ["Summarize trial evidence"],
    };
  } catch {
    return { ...base, answer: `No verified illustrative sensitivity profile is available for trial ${trialId}.` };
  }
}

export function trialEvidenceOverview(runDir: string, state: AnalysisState): GuidedAnswer & {
  evidenceSha256?: string; artifactHashes?: Record<string, string>;
} {
  const trialId = state.actor?.trialId ?? (state.selection.total === 1 ? state.selection.trialIds[0] : null);
  const base = { scope: "data_grounded" as const, citations: [], limitations: [], suggestions: [] };
  if (!trialId) return { ...base, answer: "Select one trial to inspect its indexed evidence." };
  try {
    const { root, cluster, document, evidenceSha256, citation } = readIndexedAnnotations(runDir, state.batchId, state.run, trialId, state.egoName);
    const citations = [citation];
    const artifactHashes: Record<string, string> = {};
    const read = (kind: "capability" | "visibility") => {
      try {
        const result = readSupportingTrialEvidence(root, cluster, trialId, kind);
        artifactHashes[result.relative] = result.sha256;
        citations.push({ label: `Trial ${trialId} · ${result.relative}`, href: `${citation.href}&kind=${kind}` });
        return result.document;
      } catch {
        return null;
      }
    };
    const capability = read("capability");
    const visibility = read("visibility");
    const time = capability?.collision?.time;
    const actor = capability?.collision?.actor;
    const counterpart = typeof actor === "string" && /^[\w .-]{1,64}$/.test(actor) ? ` Counterpart: ${actor}.` : "";
    const collision = typeof time?.value === "number" && Number.isFinite(time.value) && time.value >= 0 &&
      time.unit === "s" && ["derived", "recorded"].includes(status(time))
      ? `Collision time: ${time.value} s (${status(time)}).${counterpart}`
      : `Indexed collision markers: ${document.annotations.filter((item: { verb?: string }) => item?.verb === "collision").length}. Capability-card collision time unavailable.`;
    const inputs = Array.isArray(capability?.inputs) ? capability.inputs : [];
    const inputStatus = (key: string) => status(inputs.find((input: { key?: string }) => input?.key === key));
    const verdict = capability?.verdict?.label;
    return {
      ...base,
      answer: [
        `Trial ${trialId} · ${document.annotations.length} indexed actor annotations.`,
        collision,
        `First detection: ${status(capability?.perception?.first_detected ?? visibility?.perception?.first_detected)}. Visibility opportunity: ${status(visibility?.visibility_opportunity ?? capability?.visibility?.opportunity)}.`,
        `Response delay: ${inputStatus("response_delay_s")}. Emergency braking capability: ${inputStatus("emergency_brake_mps2")}. Lateral limit: ${inputStatus("lateral_limit_mps2")}.`,
        `Capability verdict: ${verdicts.has(verdict) ? verdict : "unavailable"}.`,
      ].join("\n"),
      citations, evidenceSha256, artifactHashes,
      limitations: ["Detection and visibility opportunity are separate fields. Illustrative assumptions are excluded from this evidence summary. The result provides engineering evidence within this trial's scope."],
      suggestions: ["Show collision timeline", ...(capability?.illustrative_assumptions?.sensitivity?.status === "illustrative_only"
        ? ["Compare trial assumptions"] : [])],
    };
  } catch {
    return { ...base, answer: `Verified trial evidence is unavailable for trial ${trialId}.`,
      limitations: ["A matching indexed medoid artifact is required."] };
  }
}

export function selectedEvidenceAnswer(runDir: string, state: AnalysisState): GuidedAnswer & { evidenceSha256?: string } {
  const answer = (text: string, limitation: string): GuidedAnswer => ({
    scope: "data_grounded", answer: text, citations: [], limitations: [limitation], suggestions: [],
  });
  const trialId = state.actor?.trialId ?? (state.selection.total === 1 ? state.selection.trialIds[0] : null);
  const time = state.replayer.seconds;
  if (!trialId || time == null) {
    return answer("Select one trial and set the Replayer playhead in Time mode.", "A specific trial and time are required for this answer.");
  }
  try {
    const { document, evidenceSha256, citation } = readIndexedAnnotations(runDir, state.batchId, state.run, trialId, state.egoName);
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
    return {
      scope: "data_grounded",
      answer: lines.length ? lines.join("\n") : `No matching annotation for trial ${trialId} at ${time.toFixed(2)} s.`,
      citations: [citation],
      evidenceSha256,
      limitations: ["Derived action evidence. Actual detection, driver intent, and causal responsibility are unavailable from these annotations."],
      suggestions: ["How do I use Replayer?"],
    };
  } catch {
    return answer(`Verified annotations are unavailable for trial ${trialId}.`, "Only a matching, indexed medoid artifact can answer this question.");
  }
}
