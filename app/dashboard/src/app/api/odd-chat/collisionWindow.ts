import type { AnalysisState } from "@/app/_shared/utils/analysisState";
import { readIndexedAnnotations } from "./selectedEvidence";

const motionVerbs = new Set([
  "accelerating", "decelerating", "changing_lane_left", "changing_lane_right", "turning_left", "turning_right", "stopped",
]);
const eventVerbs = new Set(["collision", "conflict"]);
const round = (value: number) => Number(value.toFixed(6));

type Span = { startSeconds: number; endSeconds: number };
type Motion = Span & { verb: string };
type EventLabel = { trackId: string; actor: string; verb: string; label: string };
type Actor = { trackId: string; name: string; motion: Motion[] };
type Annotation = {
  actor?: { track_id?: unknown; name?: unknown };
  verb?: unknown; short_label?: unknown; start_time?: unknown; end_time?: unknown;
  evidence?: { status?: unknown; source?: unknown };
};

export type CollisionWindowTarget = {
  batchId: string; egoName: string; run: string; trialId: string;
  markerSeconds: number; startSeconds: number; endSeconds: number; evidenceSha256: string;
};

export function isCollisionWindowMarker(row: Annotation | null, seconds: number) {
  return typeof row?.verb === "string" && eventVerbs.has(row.verb) && row.start_time === seconds &&
    row.end_time === seconds && row.evidence?.status === "derived" &&
    typeof row.evidence.source === "string" && Boolean(row.evidence.source.trim()) &&
    /^\d{1,16}$/.test(String(row.actor?.track_id ?? "")) &&
    typeof row.actor?.name === "string" && /^[^\x00-\x1f\x7f]{1,64}$/.test(row.actor.name) &&
    typeof row.short_label === "string" && /^[^\x00-\x1f\x7f]{1,96}$/.test(row.short_label);
}

export function readCollisionWindow(runDir: string, state: AnalysisState, markerSeconds: number) {
  const trialId = state.selection.total === 1 && state.selection.trialIds.length === 1
    ? state.selection.trialIds[0] : null;
  if (!trialId || !Number.isFinite(markerSeconds) || markerSeconds < 0 || markerSeconds > 999999.999 ||
      Number(markerSeconds.toFixed(3)) !== markerSeconds) return null;
  try {
    const { batchVerified, document, evidenceSha256, citation } =
      readIndexedAnnotations(runDir, state.batchId, state.run, trialId, state.egoName);
    const annotations: Annotation[] = document.annotations;
    if (!batchVerified || annotations.length > 4096 || !annotations.some((row) => isCollisionWindowMarker(row, markerSeconds))) return null;
    const target: CollisionWindowTarget = {
      batchId: state.batchId, egoName: state.egoName, run: state.run, trialId, markerSeconds, evidenceSha256,
      startSeconds: Math.max(0, Number((markerSeconds - 2).toFixed(3))),
      endSeconds: Number((markerSeconds + 2).toFixed(3)),
    };
    return { target, annotations, citation };
  } catch {
    return null;
  }
}

export function analyzeCollisionWindow(annotations: readonly Annotation[], window: Span) {
  const actors = new Map<string, Actor>();
  const events = new Map<number, EventLabel[]>();
  const { startSeconds, endSeconds } = window;
  let omittedRows = 0;
  for (const row of annotations) {
    const verb = row?.verb;
    const start = row?.start_time;
    const end = row?.end_time;
    const actor = row?.actor;
    const source = row?.evidence?.source;
    const trackId = String(actor?.track_id ?? "");
    const name = actor?.name;
    const label = row?.short_label;
    if (typeof verb !== "string" || typeof start !== "number" || typeof end !== "number" ||
        !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start ||
        row?.evidence?.status !== "derived" || typeof source !== "string" || !source.trim() ||
        !/^\d{1,16}$/.test(trackId) || typeof name !== "string" || !/^[^\x00-\x1f\x7f]{1,64}$/.test(name) ||
        (!motionVerbs.has(verb) && !eventVerbs.has(verb))) {
      omittedRows++;
      continue;
    }
    const actorResult = actors.get(trackId) ?? { trackId, name, motion: [] };
    if (actorResult.name !== name) {
      omittedRows++;
      continue;
    }
    actors.set(trackId, actorResult);
    if (eventVerbs.has(verb)) {
      if (start !== end || typeof label !== "string" || !/^[^\x00-\x1f\x7f]{1,96}$/.test(label)) {
        omittedRows++;
      } else if (start >= startSeconds && start <= endSeconds) {
        const group = events.get(start) ?? [];
        if (!group.some((item) => item.trackId === trackId && item.verb === verb && item.label === label)) {
          group.push({ trackId, actor: name, verb, label });
        }
        events.set(start, group);
      }
    } else if (start < end && start < endSeconds && end > startSeconds) {
      actorResult.motion.push({ verb, startSeconds: Math.max(startSeconds, start), endSeconds: Math.min(endSeconds, end) });
    }
  }

  return {
    actors: [...actors.values()].map((actor) => {
      actor.motion.sort((left, right) => left.startSeconds - right.startSeconds || left.endSeconds - right.endSeconds);
      const unknown: Span[] = [];
      let cursor = startSeconds;
      for (const interval of actor.motion) {
        if (interval.startSeconds > cursor) unknown.push({ startSeconds: cursor, endSeconds: interval.startSeconds });
        cursor = Math.max(cursor, interval.endSeconds);
      }
      if (cursor < endSeconds) unknown.push({ startSeconds: cursor, endSeconds });
      const gap = unknown.reduce((sum, span) => sum + span.endSeconds - span.startSeconds, 0);
      return { ...actor, unknown, uncoveredSeconds: round(gap), coveredSeconds: round(endSeconds - startSeconds - gap) };
    }),
    events: [...events].sort(([left], [right]) => left - right).map(([seconds, labels]) => ({ seconds, labels })),
    omittedRows,
  };
}
