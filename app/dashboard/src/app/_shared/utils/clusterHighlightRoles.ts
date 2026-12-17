import type {
  ClusterAnalysisContext,
  ClusterHighlightRole,
} from "@/app/batch/[id]/_tabs/explore/redux/slices/batch";
import { boundaryPairKey } from "@/app/_shared/utils/clusterAnalysisMatch";

/** Visual legend for cluster highlight roles (Parameter / Projection space). */
export const CLUSTER_HIGHLIGHT_STYLE: Record<
  ClusterHighlightRole,
  {
    label: string;
    color: string;
    shape: "circle" | "diamond" | "square" | "triangle";
  }
> = {
  medoid: { label: "Medoid", color: "#FFD54F", shape: "circle" },
  boundary: { label: "Closest pair (trajectory projection)", color: "#0659cc", shape: "diamond" },
  param_boundary: {
    label: "Closest pair (parameter space)",
    color: "#186b1b",
    shape: "square",
  },
  outlier: { label: "Outlier", color: "#FF7043", shape: "triangle" },
};

/**
 * Distinct from medoid/outlier role markers: the trial the Replayer camera
 * follows after a right-click (double ring + crosshair).
 */
export const REPLAYER_TRACE_STYLE = {
  label: "Replayer camera follow",
  color: "#00ACC1",
  outerR: 14,
  innerR: 7,
} as const;

/** Square outline for trials in the batch collision store. */
export const COLLISION_ASSESSED_STYLE = {
  label: "Liability attribution",
  color: "#6A1B9A",
  half: 11,
  title: "Outline trials whose Liability attribution report is saved for this batch. A collision flag alone is not included. The list stays the same for every clustering result.",
} as const;

/** Circle outline for trials with a saved single-trial analysis in the selected clustering. */
export const SINGLE_TRIAL_ANALYSIS_STYLE = {
  label: "Single-trial analysis",
  color: "#E65100",
  radius: 14,
  title: "Outline trials in this clustering that already have a single-trial analysis, including analyzed medoids.",
} as const;

/** Trial ids from the batch collision store. Clustering membership is not included. */
export function collisionAssessedTrialIdSet(ids: readonly string[]): Set<string> {
  const assessed = new Set<string>();
  for (const id of ids) {
    if (id != null && String(id) !== "") assessed.add(String(id));
  }
  return assessed;
}

/** Scatterplot opacity slot for points outside the clusters of the current selection. */
export const OTHER_CLUSTER_OPACITY_INDEX = 3;
export const OTHER_CLUSTER_OPACITY = 0.22;

/** Cluster labels of the selected trials. Empty selection keeps every cluster at full color. */
export function focusedClusterLabels(
  data: Record<string, { label?: unknown }> | null | undefined,
  selectedTrialIds: readonly string[],
): Set<string> | null {
  if (!data || selectedTrialIds.length === 0) return null;
  const labels = new Set<string>();
  for (const id of selectedTrialIds) {
    const label = data[String(id)]?.label;
    if (label != null && String(label) !== "") labels.add(String(label));
  }
  return labels.size > 0 ? labels : null;
}

export function trialsForRole(
  ctx: ClusterAnalysisContext | null | undefined,
  role: ClusterHighlightRole,
): string[] {
  if (!ctx) return [];
  if (role === "medoid") {
    return Object.values(ctx.medoids ?? {});
  }
  if (role === "outlier") {
    return [...new Set(Object.values(ctx.outliers ?? {}))];
  }
  if (role === "param_boundary") {
    const ids: string[] = [];
    for (const bp of ctx.paramBoundaryPairs ?? []) {
      ids.push(String(bp.trial_a), String(bp.trial_b));
    }
    return [...new Set(ids)];
  }
  // One entry per unordered cluster pair (not unique trial count).
  const ids: string[] = [];
  for (const bp of ctx.boundaryPairs ?? []) {
    ids.push(String(bp.trial_a), String(bp.trial_b));
  }
  return [...new Set(ids)];
}

export function roleCount(
  ctx: ClusterAnalysisContext | null | undefined,
  role: ClusterHighlightRole,
): number {
  if (!ctx) return 0;
  if (role === "medoid") return Object.keys(ctx.medoids ?? {}).length;
  if (role === "outlier") return Object.keys(ctx.outliers ?? {}).length;
  if (role === "param_boundary") return (ctx.paramBoundaryPairs ?? []).length;
  return (ctx.boundaryPairs ?? []).length;
}

export function primaryRoleForTrial(
  ctx: ClusterAnalysisContext | null | undefined,
  trialId: string,
): ClusterHighlightRole | null {
  if (!ctx) return null;
  const id = String(trialId);
  if (Object.values(ctx.medoids ?? {}).includes(id)) return "medoid";
  const embBoundary = new Set<string>();
  for (const bp of ctx.boundaryPairs ?? []) {
    embBoundary.add(String(bp.trial_a));
    embBoundary.add(String(bp.trial_b));
  }
  for (const ids of Object.values(ctx.boundaryTrials ?? {})) {
    for (const t of ids) embBoundary.add(String(t));
  }
  if (embBoundary.has(id)) return "boundary";
  const paramBoundary = new Set<string>();
  for (const bp of ctx.paramBoundaryPairs ?? []) {
    paramBoundary.add(String(bp.trial_a));
    paramBoundary.add(String(bp.trial_b));
  }
  for (const ids of Object.values(ctx.paramBoundaryTrials ?? {})) {
    for (const t of ids) paramBoundary.add(String(t));
  }
  if (paramBoundary.has(id)) return "param_boundary";
  if (Object.values(ctx.outliers ?? {}).includes(id)) return "outlier";
  return null;
}

/** Roles keyed by trial from the user's highlight picks (not cluster membership). */
export function rolesFromHighlightSelection(
  ctx: ClusterAnalysisContext | null | undefined,
  selectedMedoidLabels: Set<string>,
  selectedPairKeys: Set<string>,
  selectedParamPairKeys: Set<string>,
  selectedOutlierLabels: Set<string>,
): Record<string, ClusterHighlightRole[]> {
  if (!ctx) return {};
  const map: Record<string, ClusterHighlightRole[]> = {};
  const add = (trialId: string, role: ClusterHighlightRole) => {
    const id = String(trialId);
    if (!map[id]) map[id] = [];
    if (!map[id].includes(role)) map[id].push(role);
  };

  for (const label of selectedMedoidLabels) {
    const tid = ctx.medoids?.[label];
    if (tid) add(tid, "medoid");
  }

  for (const bp of ctx.boundaryPairs ?? []) {
    const key = boundaryPairKey(bp.cluster_a, bp.cluster_b);
    if (!selectedPairKeys.has(key)) continue;
    add(String(bp.trial_a), "boundary");
    add(String(bp.trial_b), "boundary");
  }

  for (const bp of ctx.paramBoundaryPairs ?? []) {
    const key = boundaryPairKey(bp.cluster_a, bp.cluster_b);
    if (!selectedParamPairKeys.has(key)) continue;
    add(String(bp.trial_a), "param_boundary");
    add(String(bp.trial_b), "param_boundary");
  }

  for (const label of selectedOutlierLabels) {
    const tid = ctx.outliers?.[label];
    if (tid) add(tid, "outlier");
  }

  return map;
}

export function trialsFromHighlightSelection(
  ctx: ClusterAnalysisContext | null | undefined,
  selectedMedoidLabels: Set<string>,
  selectedPairKeys: Set<string>,
  selectedParamPairKeys: Set<string>,
  selectedOutlierLabels: Set<string>,
): string[] {
  return Object.keys(
    rolesFromHighlightSelection(
      ctx,
      selectedMedoidLabels,
      selectedPairKeys,
      selectedParamPairKeys,
      selectedOutlierLabels,
    ),
  );
}
