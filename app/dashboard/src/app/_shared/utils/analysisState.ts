export type AnalysisState = {
  version: "analysis_state/v1";
  batchId: string;
  run: string;
  egoName: string;
  selection: { trialIds: string[]; total: number };
  filter: { matchingTrialCount: number | null };
  replayer: { mode: "time" | "s"; seconds: number | null; paused: boolean };
  actor: { trialId: string; trackId: string } | null;
  view?: { grouping: "interaction-cluster" | "pass/fail"; metricId: number | null; fullHeatmap: boolean };
};

export const isResultEgo = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,64}$/.test(value);

const MAX_TRIAL_IDS = 32;
const isId = (value: unknown): value is string => typeof value === "string" && /^\d{1,16}$/.test(value);

export function buildAnalysisState(input: {
  batchId: string; run: string; egoName?: string; trialIds: string[]; filteredCount: number;
  mode: "time" | "s"; seconds: number | null; paused: boolean;
  actor?: AnalysisState["actor"];
  view?: AnalysisState["view"];
}): AnalysisState {
  const ids = [...new Set(input.trialIds.filter(isId))].sort();
  return {
    version: "analysis_state/v1",
    batchId: input.batchId,
    run: input.run,
    egoName: input.egoName ?? "ITRI",
    selection: { trialIds: ids.slice(0, MAX_TRIAL_IDS), total: ids.length },
    filter: { matchingTrialCount: input.filteredCount || null },
    replayer: {
      mode: input.mode,
      seconds: input.mode === "time" && input.seconds != null && Number.isFinite(input.seconds) && input.seconds >= 0
        ? Number(input.seconds.toFixed(3)) : null,
      paused: input.paused,
    },
    actor: input.actor && ids.slice(0, MAX_TRIAL_IDS).includes(input.actor.trialId) && isId(input.actor.trackId)
      ? { trialId: input.actor.trialId, trackId: input.actor.trackId } : null,
    ...(input.view ? { view: {
      grouping: input.view.grouping, metricId: input.view.metricId, fullHeatmap: input.view.fullHeatmap,
    } } : {}),
  };
}

export function validateAnalysisState(value: unknown, batchId: string, run: string, egoName = "ITRI"): AnalysisState {
  const state = value as Partial<AnalysisState> | null;
  if (!state || state.version !== "analysis_state/v1" || state.batchId !== batchId || state.run !== run ||
      !isResultEgo(egoName) || (state.egoName === undefined ? "ITRI" : state.egoName) !== egoName) {
    throw new Error("Dashboard context belongs to a different batch or run.");
  }
  const { selection, filter, replayer } = state;
  if (!selection || !Array.isArray(selection.trialIds) ||
      selection.trialIds.length > MAX_TRIAL_IDS || !selection.trialIds.every(isId) ||
      !Number.isSafeInteger(selection.total) || selection.total < selection.trialIds.length ||
      !filter || (filter.matchingTrialCount !== null &&
        (!Number.isSafeInteger(filter.matchingTrialCount) || filter.matchingTrialCount < 0)) ||
      !replayer || (replayer.mode !== "time" && replayer.mode !== "s") ||
      typeof replayer.paused !== "boolean" || (replayer.seconds !== null &&
        (replayer.mode !== "time" || typeof replayer.seconds !== "number" ||
          !Number.isFinite(replayer.seconds) || replayer.seconds < 0)) ||
      (state.actor != null && (!isId(state.actor.trialId) || !isId(state.actor.trackId) ||
        !selection.trialIds.includes(state.actor.trialId))) ||
      (state.view !== undefined && (!state.view ||
        (state.view.grouping !== "interaction-cluster" && state.view.grouping !== "pass/fail") ||
        (state.view.metricId !== null && (!Number.isSafeInteger(state.view.metricId) || state.view.metricId < 0)) ||
        typeof state.view.fullHeatmap !== "boolean"))) {
    throw new Error("Invalid Dashboard context.");
  }
  const canonical = buildAnalysisState({
    batchId, run, egoName, trialIds: selection.trialIds, filteredCount: filter.matchingTrialCount ?? 0,
    mode: replayer.mode, seconds: replayer.seconds, paused: replayer.paused,
    actor: state.actor,
    view: state.view,
  });
  canonical.selection.total = selection.total;
  return canonical;
}
