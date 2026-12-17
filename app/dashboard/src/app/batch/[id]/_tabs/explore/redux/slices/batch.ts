import chroma from "chroma-js";
import { PayloadAction, createSlice } from "@reduxjs/toolkit";
import {
  ClusteringResult,
  TrajectoryAnalysisResponse,
} from "@/app/_shared/graphql/queries/clustering";
import { noiseColor } from "@/app/_shared/utils";
import { kdTree } from "kd-tree-javascript";
import { Trial } from "@/app/_shared/graphql/queries/trials";
import { Batch } from "@/app/_shared/graphql/queries/batches";
import { O } from "ts-toolbelt";
import { pickPreferredClustering } from "@/app/batch/[id]/_tabs/explore/utils/clusteringUniqueness";

export const viewerModes = ["pass/fail", "interaction-cluster"] as const;
export type ViewerMode = (typeof viewerModes)[number];

export const colorModes = [...viewerModes, "criticality"] as const;
export type ColorMode = (typeof colorModes)[number];

export type ClusterInfo = {
  [clusterLabel: string]: {
    count: number;
    color: string;
  };
};

export type CriticalityMetric = {
  threshold: number;
  kpi: {
    id: number;
    name: string;
    rule: "greaterThan" | "lessThan";
    unit: string;
  };
  min?: number;
  max?: number;
  gradMin?: number;
  gradMax?: number;
};

export type Bound = {
  [attribute: string]: {
    range: [number, number];
    colorscale: chroma.Scale;
    domain: number[];
    colorStops: { stop: number; color: string }[];
    alphaStops: { stop: number; alpha: number }[];
  };
} | null;

export function generateColors(numColors: number) {
  const colors = [
    chroma.brewer.Set2[2],
    chroma.brewer.Set2[0],
    chroma.brewer.Set2[3],
    chroma.brewer.Set2[4],
    // chroma.brewer.Set2[6],
    // chroma.brewer.Accent[0],
    chroma.brewer.Accent[4],
    chroma.brewer.Set1[3],
    // chroma.brewer.Set3[9],
    chroma.brewer.Set3[7],
    chroma.brewer.Set3[10],
    chroma.brewer.Accent[1],
    chroma.brewer.Accent[4],
    chroma.brewer.Set1[3],
    chroma.brewer.Set3[4],
    chroma.brewer.Dark2[0],
  ];
  // const colors = [...chroma.brewer.Dark2];
  // const colors = [
  //   chroma.brewer.Dark2[0],
  //   chroma.brewer.Dark2[2],
  //   chroma.brewer.Dark2[4],
  //   ...chroma.brewer.Set2,
  // ];

  // const colors = [
  //   chroma("darkturquoise").darken(0.4).hex(),
  //   chroma.brewer.Set1[1],
  //   chroma.brewer.Dark2[0],
  //   // chroma.brewer.Set2[3],
  //   // chroma("darkviolet").brighten(0.3).desaturate(0.3).hex(),
  //   // chroma(chroma.brewer.Set2[3]).desaturate(0.2).darken(0.4).hex(),
  //   // chroma(chroma.brewer.Set2[3]).desaturate(0.2).darken(0.4).hex(),
  //   // chroma.brewer.Accent[5],
  //   chroma(chroma.brewer.Dark2[2]).brighten(0.2).hex(),
  //   chroma.brewer.Dark2[3],
  //   ...chroma.brewer.Set2,
  // ];
  // const colors = [
  //   chroma("darkturquoise").darken(0.4).hex(),
  //   chroma.brewer.Set2[0],
  //   chroma.brewer.Set2[2],
  //   chroma.brewer.Set2[3],
  //   chroma.brewer.Set2[4],
  // ];
  // colors.splice(1, 1);
  // const colors = [...chroma.brewer.Set1];
  // colors.splice(0, 1);
  if (numColors > colors.length) {
    return chroma.scale(colors).mode("lab").colors(numColors);
  }
  return colors;
}

/**
 * Color and count map for one clustering. Uniqueness only materializes this
 * for the first twin of a duplicate partition, so the analyzed epsilon (batch
 * 8 index 415, `3_cluster_s=0.8032`) can land on an empty slot. Callers must
 * build from `result.data` in that case or the scatter falls back to the two
 * pass/fail colors.
 */
export function buildClusterInfoFromResult(
  result: Pick<ClusteringResult, "data"> | null | undefined,
): ClusterInfo {
  const built: ClusterInfo = {};
  for (const item of Object.values(result?.data ?? {})) {
    if (item == null) continue;
    const label = String(item.label);
    if (!(label in built)) {
      built[label] = { color: noiseColor, count: 0 };
    }
    built[label].count += 1;
  }
  let hasNoise = false;
  let uniqueClusterCount = Object.keys(built).length;
  if ("-1" in built) {
    uniqueClusterCount -= 1;
    hasNoise = true;
  }
  const palette = generateColors(uniqueClusterCount);
  const clusterLabels = Object.keys(built).sort();
  for (const [colorIndex, clusterLabel] of clusterLabels.entries()) {
    if (clusterLabel === "-1") {
      built[clusterLabel].color = noiseColor;
    } else {
      built[clusterLabel].color =
        palette[hasNoise ? colorIndex - 1 : colorIndex];
    }
  }
  return built;
}

/** Keep a precomputed map; rebuild when uniqueness left the slot empty. */
export function resolveClusterInfo(
  existing: ClusterInfo | null | undefined,
  result: ClusteringResult | null | undefined,
): ClusterInfo | null {
  if (existing != null && Object.keys(existing).length > 0) return existing;
  if (result == null) return null;
  const built = buildClusterInfoFromResult(result);
  return Object.keys(built).length > 0 ? built : null;
}

export interface ClusterInterpretationSummary {
  cluster_label?: string;
  ego_perspective_summary?: unknown;
  motive_summary?: string;
}

/** LLM contrast card fields for one Parameter-space pair folder (e.g. ``c0-c4``). */
export interface IcPairInterpretation {
  contrast_timeline?: unknown;
  contrast_explanation?: string;
  behavior_similarity?: string;
  behavior_similarity_reason?: string;
}

export type ClusterHighlightRole =
  | "medoid"
  | "boundary"
  | "param_boundary"
  | "outlier";

export interface ClusterBoundaryPair {
  cluster_a: number | string;
  trial_a: string;
  cluster_b: number | string;
  trial_b: string;
  embedding_dist?: number;
}

export interface ClusterParamBoundaryPair {
  cluster_a: number | string;
  trial_a: string;
  cluster_b: number | string;
  trial_b: string;
  param_dist?: number;
  param_names?: string[];
}

export interface ClusterAnalysisContext {
  folder: string;
  hasAnalysis: boolean;
  /** Medoid + closest-pair + outlier artifacts present under results/ */
  hasPreprocess: boolean;
  medoids: Record<string, string>;
  /** Primary (materialized) outlier trial_id per cluster label */
  outliers: Record<string, string>;
  /** Per-cluster closest-pair (embedding) trial IDs */
  boundaryTrials: Record<string, string[]>;
  boundaryPairs: ClusterBoundaryPair[];
  /** Per-cluster parameter-space (IC) closest-pair trial IDs */
  paramBoundaryTrials: Record<string, string[]>;
  paramBoundaryPairs: ClusterParamBoundaryPair[];
  /** Saved HDBSCAN task params for exact config matching */
  task: {
    method?: string;
    nClusters?: number;
    minClusterSize?: number;
    minSamples?: number;
    clusterSelectionEpsilon?: number;
    clusterSelectionMethod?: string;
  } | null;
  interpretations: Record<string, ClusterInterpretationSummary>;
  /** folder ``cA-cB`` → contrast card fields for Replayer IC timeline */
  icPairInterpretations: Record<string, IcPairInterpretation>;
}

export interface BatchState {
  batch: Batch;
  egos: string[];
  trials: { [ego: string]: Trial[] };
  selectedTrialId: string | null;
  selectedTrialIds: { by: string; value: string[] };
  /** Plot marker roles from Highlight trials picks (trialId → roles). */
  highlightRolesByTrialId: Record<string, ClusterHighlightRole[]>;
  /**
   * Per-cluster Replayer camera-follow targets (right-click on Parameter /
   * Projection). Key = cluster label (or "main" when unclustered).
   * Empty → fall back to medoid / role ladder / first selected.
   */
  replayerTraceByCluster: Record<string, string>;
  /** Most recently right-clicked follow trial (single-pane / last focus). */
  replayerTraceTrialId: string | null;
  /** When true, both plots outline trials from the batch collision store. */
  showCollisionAssessed: boolean;
  /** Trial ids with a saved Liability attribution report for the selected clustering run. */
  collisionAssessedTrialIds: string[];
  /** When true, both plots outline trials with a saved single-trial analysis. */
  showSingleTrialAnalysis: boolean;
  /** Trial ids by ego for the selected clustering run. */
  singleTrialAnalysisByEgo: Record<string, string[]>;
  hoveredTrialId: string | null;
  freeformTrialIds: string[];
  metrics: { [kpiName: string]: CriticalityMetric } | null;
  selectedMetric: CriticalityMetric | null;
  selectedSafetyBoundaryMetric: CriticalityMetric | null;
  shapeStrings: string[];
  viewerMode: ViewerMode;
  bound: Bound;
  attributes: string[];
  filteredAttributes: string[];
  replayerRedrawHandled: boolean;
  durationMode: string;
  gridMode: string;
  baselineMode: boolean;

  timeOrS: "s" | "time";

  heatmapGlobalScaleX: number;
  heatmapGlobalScaleY: number;
  heatmapLocalScaleY: { [windowName: string]: number };

  clusteringDurationMode: boolean;
  filteredTrialIds: string[];
  showFullHeatmap: boolean;

  trajectoryAnalysis: { [egoName: string]: TrajectoryAnalysisResponse } | null;
  clusterInfos: {
    [egoName: string]: { [durationMode: string]: ClusterInfo[] };
  };

  selectedClusteringResults: {
    [egoName: string]: ClusteringResult | null;
  } | null;
  selectedClusterInfos: { [egoName: string]: ClusterInfo | null } | null;

  /** LLM analysis + medoids for the currently selected clustering config per ego */
  clusterAnalysisByEgo: {
    [egoName: string]: ClusterAnalysisContext | null;
  } | null;

  selectedClusteringResult: ClusteringResult | null;
  selectedClusterInfo: ClusterInfo | null;
  selectedClusteringResult2: ClusteringResult | null;
  selectedClusterInfo2: ClusterInfo | null;

  clipTimeManualOverride: number | null;
  clipSeekRevision: number;
  replaySourceRevision: number;
  clipPaused: boolean;
  /**
   * Seconds to shift the Heatmap playhead so it matches analysis-stage clip
   * (clip_conditions.yaml). 0 = heatmap origin == Replayer t=0.
   */
  heatmapClipOffsetSec: number;

  tree: { [egoName: string]: kdTree<{ [key: string]: number }> };
  treePoints: {
    [egoName: string]: {
      trial: Trial;
      parameters: { [key: string]: number };
    }[];
  };

  heatmapSortedBy: string;
}

const initialState: BatchState = {
  heatmapSortedBy: "umap",
  timeOrS: "time",

  batch: null,
  egos: [],
  trials: {},

  selectedTrialId: null,
  selectedTrialIds: { by: "", value: [] },
  highlightRolesByTrialId: {},
  replayerTraceByCluster: {},
  replayerTraceTrialId: null,
  showCollisionAssessed: false,
  collisionAssessedTrialIds: [],
  showSingleTrialAnalysis: false,
  singleTrialAnalysisByEgo: {},
  freeformTrialIds: [],
  hoveredTrialId: null,
  metrics: null,
  selectedMetric: null,
  selectedSafetyBoundaryMetric: null,
  shapeStrings: [
    "circle",
    "triangle",
    "square",
    "star",
    "diamond",
    "cross",
    "wye",
  ],
  viewerMode: "interaction-cluster",
  bound: null,
  attributes: [],
  filteredAttributes: [],
  replayerRedrawHandled: true,
  durationMode: "full",
  gridMode: "prediction",
  baselineMode: false,

  heatmapGlobalScaleX: 0.1,
  heatmapGlobalScaleY: 0.05,
  heatmapLocalScaleY: {},

  clusteringDurationMode: false,
  showFullHeatmap: false,
  filteredTrialIds: [],

  trajectoryAnalysis: null,
  clusterInfos: {},
  selectedClusteringResult: null,
  selectedClusterInfo: null,
  selectedClusteringResults: null,
  selectedClusterInfos: null,
  clusterAnalysisByEgo: null,

  selectedClusteringResult2: null,
  selectedClusterInfo2: null,

  clipTimeManualOverride: null,
  clipSeekRevision: 0,
  replaySourceRevision: 0,
  clipPaused: true,
  heatmapClipOffsetSec: 0,

  tree: {},
  treePoints: {},
};

export const batchSlice = createSlice({
  name: "batch",
  initialState,
  reducers: {
    reset: (state: BatchState) => {
      state = initialState;
    },
    setHeamtapSortedBy: (
      state: BatchState,
      action: PayloadAction<typeof initialState.heatmapSortedBy>
    ) => {
      state.heatmapSortedBy = action.payload;
    },
    setBatch: (
      state: BatchState,
      action: PayloadAction<typeof initialState.batch>
    ) => {
      if (state.batch?.id !== action.payload?.id) {
        state.showCollisionAssessed = false;
        state.collisionAssessedTrialIds = [];
        state.showSingleTrialAnalysis = false;
        state.singleTrialAnalysisByEgo = {};
      }
      state.batch = action.payload;
      state.egos = state.batch?.egos?.map((e) => e.name) ?? [];
    },
    setEgos: (
      state: BatchState,
      action: PayloadAction<typeof initialState.egos>
    ) => {
      state.egos = action.payload;
    },
    setTimeOrS: (
      state: BatchState,
      action: PayloadAction<typeof initialState.timeOrS>
    ) => {
      state.timeOrS = action.payload;
    },
    setTrials: (
      state: BatchState,
      action: PayloadAction<typeof initialState.trials>
    ) => {
      state.trials = action.payload;
    },
    setMetrics: (
      state: BatchState,
      action: PayloadAction<typeof initialState.metrics>
    ) => {
      state.metrics = action.payload;
    },
    setViewerMode: (
      state: BatchState,
      action: PayloadAction<typeof initialState.viewerMode>
    ) => {
      state.viewerMode = action.payload;
    },
    setGridMode: (
      state: BatchState,
      action: PayloadAction<typeof initialState.gridMode>
    ) => {
      state.gridMode = action.payload;
    },
    setFilteredTrialIds: (
      state: BatchState,
      action: PayloadAction<typeof initialState.filteredTrialIds>
    ) => {
      state.filteredTrialIds = action.payload;
    },
    setFreeformTrialIds: (
      state: BatchState,
      action: PayloadAction<typeof initialState.freeformTrialIds>
    ) => {
      state.freeformTrialIds = action.payload;
    },
    setReplayerRedrawHandled: (
      state: BatchState,
      action: PayloadAction<typeof initialState.replayerRedrawHandled>
    ) => {
      state.replayerRedrawHandled = action.payload;
    },
    setClusteringDurationMode: (
      state: BatchState,
      action: PayloadAction<typeof initialState.clusteringDurationMode>
    ) => {
      state.clusteringDurationMode = action.payload;
    },
    setBaselineMode: (
      state: BatchState,
      action: PayloadAction<typeof initialState.baselineMode>
    ) => {
      state.baselineMode = action.payload;
    },
    setBound: (
      state: BatchState,
      action: PayloadAction<typeof initialState.bound>
    ) => {
      state.bound = action.payload;
    },
    setFilteredAttributes: (
      state: BatchState,
      action: PayloadAction<typeof initialState.filteredAttributes>
    ) => {
      state.filteredAttributes = action.payload;
    },
    setAttributes: (
      state: BatchState,
      action: PayloadAction<typeof initialState.attributes>
    ) => {
      state.attributes = action.payload;
    },
    setShowFullHeatmap: (
      state: BatchState,
      action: PayloadAction<typeof initialState.showFullHeatmap>
    ) => {
      state.showFullHeatmap = action.payload;
    },
    setHeatmapGlobalScaleX: (
      state: BatchState,
      action: PayloadAction<typeof initialState.heatmapGlobalScaleX>
    ) => {
      state.heatmapGlobalScaleX = action.payload;
    },
    setHeatmapGlobalScaleY: (
      state: BatchState,
      action: PayloadAction<typeof initialState.heatmapGlobalScaleY>
    ) => {
      state.heatmapGlobalScaleY = action.payload;
    },
    setHeatmapLocalScaleY: (
      state: BatchState,
      action: PayloadAction<typeof initialState.heatmapLocalScaleY>
    ) => {
      state.heatmapLocalScaleY = action.payload;
    },
    setTrajectoryAnalysis: (
      state: BatchState,
      action: PayloadAction<typeof initialState.trajectoryAnalysis>
    ) => {
      state.filteredTrialIds = [];
      state.trajectoryAnalysis = action.payload;
      state.clusterAnalysisByEgo = null;
      state.replaySourceRevision += 1;
      state.clipPaused = true;
      state.clipTimeManualOverride = 0;
      state.clipSeekRevision += 1;
      if (state.trajectoryAnalysis == null) {
        state.selectedClusteringResults = null;
        state.selectedClusteringResult = null;
        state.selectedClusteringResult2 = null;
        state.selectedClusterInfos = null;
        state.selectedClusterInfo = null;
        state.selectedClusterInfo2 = null;
        state.clusterInfos = {};
        return;
      }

      const updateClusterInfos = () => {
        if (state.trajectoryAnalysis == null) {
          return;
        }
        const newClusterInfos: typeof state.clusterInfos = {};
        for (const egoName of Object.keys(state.trajectoryAnalysis ?? {})) {
          newClusterInfos[egoName] = {};
          const trajectoryAnalysis = state.trajectoryAnalysis[egoName];
          for (const durationMode of Object.keys(
            trajectoryAnalysis.mfpca ?? {}
          )) {
            // Keep index alignment with mfpca.clustering (including null slots)
            // so findIndex(result) matches clusterInfos[index].
            const updated: Array<ClusterInfo | null> = [];
            const mfpca = trajectoryAnalysis.mfpca[durationMode];
            const target = mfpca.clustering;
            // With uniqueness already in the zip, only materialize colors/counts
            // for uniqueResultIndices (+ preferred pick). Scanning every HDBSCAN
            // candidate × all trials is what made "*.with-uniqueness.zip" loads
            // feel as slow as a raw recompute.
            const uniqueIdx = mfpca.uniqueResultIndices;
            const uniqueSet =
              Array.isArray(uniqueIdx) && uniqueIdx.length > 0
                ? new Set(uniqueIdx.map(Number))
                : null;
            const preferred = pickPreferredClustering(target ?? []);
            if (uniqueSet != null && preferred.index >= 0) {
              uniqueSet.add(preferred.index);
            }
            for (const [resultIndex, result] of (target ?? []).entries()) {
              if (result == null) {
                updated.push(null);
                continue;
              }
              if (uniqueSet != null && !uniqueSet.has(resultIndex)) {
                updated.push({});
                continue;
              }
              updated.push(buildClusterInfoFromResult(result));
            }
            newClusterInfos[egoName][durationMode] = updated as ClusterInfo[];
          }
        }

        state.clusterInfos = newClusterInfos;
      };
      updateClusterInfos();

      // Immediately pick the first clustering per ego so Heatmap / Projection /
      // Replayer have labels before ClusteringSelection finishes its expensive
      // unique-result filter (hundreds of HDBSCAN candidates).
      {
        const selectedResults: NonNullable<
          typeof state.selectedClusteringResults
        > = {};
        const selectedInfos: NonNullable<typeof state.selectedClusterInfos> = {};
        for (const egoName of Object.keys(state.trajectoryAnalysis ?? {})) {
          const durationMode = state.durationMode;
          const results =
            state.trajectoryAnalysis![egoName]?.mfpca?.[durationMode]
              ?.clustering ?? [];
          // Prefer k≤8 so Heatmap/Replayer do not open ~20 cluster panes on load.
          const { result: first, index: idx } = pickPreferredClustering(results);
          selectedResults[egoName] = first;
          selectedInfos[egoName] =
            idx >= 0
              ? state.clusterInfos?.[egoName]?.[durationMode]?.[idx] ?? null
              : null;
        }
        state.selectedClusteringResults = selectedResults;
        state.selectedClusterInfos = selectedInfos;
        if (selectedResults["ITRI"] != null) {
          state.selectedClusteringResult = selectedResults["ITRI"];
          state.selectedClusterInfo = selectedInfos["ITRI"] ?? null;
        }
      }

      state.tree = {};
      state.treePoints = {};
      state.metrics = null;

      const updated: { [kpiId: string]: CriticalityMetric } = {};
      for (const egoName of Object.keys(state.trajectoryAnalysis)) {
        const trajectoryAnalysis: TrajectoryAnalysisResponse =
          state.trajectoryAnalysis[egoName];
        const trials = trajectoryAnalysis.trials;
        const batches = state.trajectoryAnalysis[egoName].batches;
        if (
          trials == null ||
          batches == null ||
          Object.keys(batches).length === 0
        ) {
          continue;
        }
        const batch = Object.values(trajectoryAnalysis.batches ?? {})[0];
        if (batch == null) {
          return;
        }

        // kdtree
        const trialArray = Object.values(trials ?? {});
        const points: {
          trial: (typeof trialArray)[number];
          parameters: { [key: string]: number };
        }[] = [];
        if (batch != null && trials != null) {
          for (const [index, trial] of Object.values(trials ?? {}).entries()) {
            const point: (typeof points)[number] = {
              trial: trial,
              parameters: {},
            };
            point.parameters["treeIndex"] = index;
            for (const parameter of trial.parameters) {
              point.parameters[parameter.parameterId as string] =
                parameter.value as number;
            }
            points.push(point);
          }
          state.treePoints[egoName] = points;

          const calculateDistance = (
            a: { [key: string]: number },
            b: { [key: string]: number }
          ) => {
            let sum = 0;
            trialArray[0].parameters.forEach((usedParameter, paramIndex) => {
              const id = usedParameter.parameterId as string;
              // NOTE (2026-08-21 bugfix): trial.parameters[].parameterId is
              // a stale/orphaned Mongo id — it does NOT match
              // batch.scenario.parameters[].id for this dataset (different
              // ObjectId epochs; confirmed via direct GraphQL query). The
              // id-equality lookup this used to do (`p.id === id`) silently
              // failed for every parameter, so distances were effectively
              // *unnormalized* raw squared differences despite the min-max
              // branch below existing in the code. Both arrays are built in
              // the same scenario-parameter order, so match by position
              // instead — this actually enables the normalization.
              const parameter = batch.scenario.parameters[paramIndex];
              if (
                parameter == null ||
                parameter.min == null ||
                parameter.max == null
              ) {
                sum += Math.pow(a[id] - b[id], 2);
              } else {
                const bound = [parameter.min, parameter.max];
                const aValue = a[id] / (bound[1] - bound[0]);
                const bValue = b[id] / (bound[1] - bound[0]);
                sum += Math.pow(aValue - bValue, 2);
              }
            });

            return Math.sqrt(sum);
          };

          state.tree[egoName] = new kdTree<{ [key: string]: number }>(
            points.map((p, i) => ({ ...p.parameters, index: i })),
            calculateDistance,
            trialArray[0].parameters.map((p: any) => p.parameterId as string)
          );
        }

        const durationMode = state.durationMode;
        const usedTrials = Object.values(trials ?? {}).filter((t) =>
          trajectoryAnalysis.mfpca[durationMode].trialOrder.includes(
            String(t.id ?? "")
          )
        );

        for (const metric of batch.scenario.testObjectives
          ?.criticalityMetrics ?? []) {
          if (
            metric != null &&
            !Object.keys(trajectoryAnalysis.metricGradients ?? {}).includes(
              metric.keyPerformanceIndicator?.name ?? ""
            )
          ) {
            // console.log("continue")
            // console.log(metric);
            continue;
          }
          const values: number[] = [];
          for (const trial of usedTrials) {
            const trialMetric = trial.testObjectives?.criticalityMetrics.find(
              (m) =>
                m.keyPerformanceIndicator.id ===
                metric.keyPerformanceIndicator?.id
            );
            if (trialMetric == null) {
              continue;
            }
            values.push(trialMetric.value as number);
          }
          let min = undefined;
          let max = undefined;
          if (values.length > 0) {
            min = Math.min(...values);
            max = Math.max(...values);
            if (min - max === 0) {
              min = undefined;
              max = undefined;
            }
          }

          if (
            metric.keyPerformanceIndicator?.name === "spret_min" &&
            (max ?? 0) > 9
          ) {
            max = 9;
          }

          let gradMin = undefined;
          let gradMax = undefined;
          if (
            (metric.keyPerformanceIndicator?.name ?? "") in
            (trajectoryAnalysis.metricGradients ?? {})
          ) {
            const gradMags: number[] = [];
            let gradients =
              trajectoryAnalysis.metricGradients[
                metric?.keyPerformanceIndicator?.name ?? ""
              ];
            for (const trial of usedTrials) {
              let gradient =
                gradients != null && (trial.id ?? "") in gradients
                  ? gradients[trial.id ?? ""]
                  : [0, 0];
              const gradientMag = Math.sqrt(
                gradient[0] * gradient[0] + gradient[1] * gradient[1]
              );
              gradMags.push(gradientMag as number);
            }
            gradMin = Math.min(...gradMags);
            gradMax = Math.max(...gradMags);
          }

          const metricName = metric.keyPerformanceIndicator?.name ?? "unknown";
          updated[metric.keyPerformanceIndicator?.name ?? "unknown"] = {
            threshold: metric.threshold ?? 0,
            kpi: {
              rule: metric.keyPerformanceIndicator?.rule ?? "greaterThan",
              name: metric.keyPerformanceIndicator?.name ?? "unknown",
              unit: metric.keyPerformanceIndicator?.unit ?? "unknown",
              id: metric.keyPerformanceIndicator?.id ?? -1,
            },
            min,
            max,
            gradMin,
            gradMax,
          };
          if (updated != null && updated[metricName].min != null) {
            updated[metricName].min = Math.min(
              min ?? Infinity,
              updated[metricName].min
            );
          }
          if (updated != null && updated[metricName].max != null) {
            updated[metricName].max = Math.max(
              max ?? -Infinity,
              updated[metricName].max
            );
          }
          if (updated != null && updated[metricName].gradMax != null) {
            updated[metricName].gradMax = Math.max(
              gradMax ?? -Infinity,
              updated[metricName].gradMax
            );
          }
          if (updated != null && updated[metricName].gradMin != null) {
            updated[metricName].gradMin = Math.max(
              gradMin ?? Infinity,
              updated[metricName].gradMin
            );
          }
        }
      }

      state.metrics = updated;

      // const selectFirst = () => {
      //   if (state.trajectoryAnalysis == null) {
      //     return;
      //   }
      //   for (const egoName of Object.keys(state.trajectoryAnalysis)) {
      //     const trajectoryAnalysis = state.trajectoryAnalysis[egoName];
      //     const durationMode = state.durationMode;
      //     const results = trajectoryAnalysis.mfpca[durationMode].clustering;
      //     const clusterInfos = state.clusterInfos;
      //     if (
      //       results == null ||
      //       results.length === 0 ||
      //       clusterInfos == null ||
      //       clusterInfos[egoName][durationMode].length === 0
      //     ) {
      //       if (egoName === "ITRI") {
      //         state.selectedClusteringResult = null;
      //         state.selectedClusterInfo = null;
      //       } else {
      //         state.selectedClusteringResult2 = null;
      //         state.selectedClusterInfo2 = null;
      //       }
      //       return;
      //     }
      //     if (egoName === "ITRI") {
      //       state.selectedClusteringResult = results[0];
      //       state.selectedClusterInfo = clusterInfos[egoName][durationMode][0];
      //     } else {
      //       state.selectedClusteringResult2 = results[0];
      //       state.selectedClusterInfo2 = clusterInfos[egoName][durationMode][0];
      //     }
      //   }
      // };
      // selectFirst();

      console.log(state.metrics);
      if (state.metrics == null) {
        return;
      }

      const collisionIndex = Object.keys(state.metrics).findIndex(
        (key) => key === "collision"
      );
      const spretMinIndex = Object.keys(state.metrics).findIndex(
        (key) => key === "spret_min"
      );
      const ttcMinIndex = Object.keys(state.metrics).findIndex(
        (key) => key === "ttc_min"
      );

      if (ttcMinIndex >= 0) {
        state.selectedMetric = Object.values(state.metrics)[ttcMinIndex];
      } else if (spretMinIndex >= 0) {
        state.selectedMetric = Object.values(state.metrics)[spretMinIndex];
      } else {
        state.selectedMetric = Object.values(state.metrics)[1];
      }
      state.selectedSafetyBoundaryMetric =
        collisionIndex === -1
          ? Object.values(state.metrics)[0]
          : Object.values(state.metrics)[collisionIndex];
    },
    // setDurationMode: (
    //   state: BatchState,
    //   action: PayloadAction<typeof initialState.durationMode>,
    // ) => {
    //   const durationMode = action.payload;
    //   state.durationMode = durationMode;
    //   state.selectedClusteringResult = null;
    //   // state.selectedClusteringResult =
    //   //   state.trajectoryAnalysis?.mfpca[durationMode].clustering[0] ?? null;
    //   state.selectedClusterInfo = state.clusterInfos[durationMode][0];
    // },
    setSelectedClusteringResults: (
      state: BatchState,
      action: PayloadAction<typeof initialState.selectedClusteringResults>
    ) => {
      state.selectedClusteringResults = action.payload;
    },
    /** Restore Create New → save `selected.json` after the analysis zip is in state. */
    selectSavedClustering: (
      state: BatchState,
      action: PayloadAction<
        Record<
          string,
          {
            durationMode?: string;
            clusteringIndex?: number | null;
            task?: ClusteringResult["task"] | null;
          }
        >
      >
    ) => {
      if (state.trajectoryAnalysis == null) return;
      const selectedResults: NonNullable<typeof state.selectedClusteringResults> =
        { ...(state.selectedClusteringResults ?? {}) };
      const selectedInfos: NonNullable<typeof state.selectedClusterInfos> = {
        ...(state.selectedClusterInfos ?? {}),
      };
      for (const [egoName, entry] of Object.entries(action.payload ?? {})) {
        const mode = entry?.durationMode || state.durationMode;
        const clustering: Array<ClusteringResult | null> =
          state.trajectoryAnalysis[egoName]?.mfpca?.[mode]?.clustering ?? [];
        let idx = entry?.clusteringIndex ?? -1;
        if (idx < 0 || idx >= clustering.length || clustering[idx] == null) {
          const taskKey =
            entry?.task != null ? JSON.stringify(entry.task) : null;
          idx = taskKey
            ? clustering.findIndex(
                (c) => c != null && JSON.stringify(c.task) === taskKey,
              )
            : -1;
        }
        if (idx < 0 || clustering[idx] == null) continue;
        selectedResults[egoName] = clustering[idx];
        const existingInfo = state.clusterInfos?.[egoName]?.[mode]?.[idx];
        let info = resolveClusterInfo(existingInfo, clustering[idx]);
        if (
          info != null &&
          (existingInfo == null || Object.keys(existingInfo).length === 0) &&
          state.clusterInfos?.[egoName]?.[mode] != null
        ) {
          state.clusterInfos[egoName][mode][idx] = info;
        }
        selectedInfos[egoName] = info;
        if (egoName === "ITRI") {
          state.selectedClusteringResult = clustering[idx];
          state.selectedClusterInfo = info;
        }
      }
      state.selectedClusteringResults = selectedResults;
      state.selectedClusterInfos = selectedInfos;
    },
    setSelectedClusterInfos: (
      state: BatchState,
      action: PayloadAction<typeof initialState.selectedClusterInfos>
    ) => {
      state.selectedClusterInfos = action.payload;
    },
    /** Fill a uniqueness placeholder `{}` so list bars and later clicks keep colors. */
    rememberClusterInfo: (
      state: BatchState,
      action: PayloadAction<{
        egoName: string;
        durationMode: string;
        index: number;
        info: ClusterInfo;
      }>
    ) => {
      const { egoName, durationMode, index, info } = action.payload;
      const row = state.clusterInfos?.[egoName]?.[durationMode];
      if (row == null || index < 0 || index >= row.length) return;
      const existing = row[index];
      if (existing != null && Object.keys(existing).length > 0) return;
      row[index] = info;
    },
    setClusterAnalysisByEgo: (
      state: BatchState,
      action: PayloadAction<typeof initialState.clusterAnalysisByEgo>
    ) => {
      state.clusterAnalysisByEgo = action.payload;
    },
    setShowCollisionAssessed: (
      state: BatchState,
      action: PayloadAction<boolean>,
    ) => {
      state.showCollisionAssessed = action.payload;
    },
    mergeCollisionAssessedTrialIds: (
      state: BatchState,
      action: PayloadAction<{ batchId: string; trialIds: string[] }>,
    ) => {
      const { batchId, trialIds } = action.payload;
      if (String(state.batch?.id) !== batchId) return;
      const validIds = trialIds.filter((id) => /^\d{1,15}$/.test(id));
      state.collisionAssessedTrialIds = [...new Set([...state.collisionAssessedTrialIds, ...validIds])];
    },
    setShowSingleTrialAnalysis: (
      state: BatchState,
      action: PayloadAction<boolean>,
    ) => {
      state.showSingleTrialAnalysis = action.payload;
    },
    setSingleTrialAnalysisByEgo: (
      state: BatchState,
      action: PayloadAction<Record<string, string[]>>,
    ) => {
      state.singleTrialAnalysisByEgo = action.payload;
    },
    mergeSingleTrialAnalysisTrialId: (
      state: BatchState,
      action: PayloadAction<{ ego: string; trialId: string }>,
    ) => {
      const { ego, trialId } = action.payload;
      if (!/^\d{1,15}$/.test(trialId)) return;
      const current = state.singleTrialAnalysisByEgo[ego] ?? [];
      if (current.includes(trialId)) return;
      state.singleTrialAnalysisByEgo[ego] = [...current, trialId];
    },
    setSelectedClusteringResult: (
      state: BatchState,
      action: PayloadAction<typeof initialState.selectedClusteringResult>
    ) => {
      state.selectedClusteringResult = action.payload;
    },
    setSelectedClusterInfo: (
      state: BatchState,
      action: PayloadAction<typeof initialState.selectedClusterInfo>
    ) => {
      state.selectedClusterInfo = action.payload;
    },
    setSelectedClusteringResult2: (
      state: BatchState,
      action: PayloadAction<typeof initialState.selectedClusteringResult2>
    ) => {
      state.selectedClusteringResult2 = action.payload;
    },
    setSelectedClusterInfo2: (
      state: BatchState,
      action: PayloadAction<typeof initialState.selectedClusterInfo2>
    ) => {
      state.selectedClusterInfo2 = action.payload;
    },
    setSelectedSafetyBoundaryMetric: (
      state: BatchState,
      action: PayloadAction<typeof initialState.selectedSafetyBoundaryMetric>
    ) => {
      state.selectedSafetyBoundaryMetric = action.payload;
    },
    setSelectedMetric: (
      state: BatchState,
      action: PayloadAction<typeof initialState.selectedMetric>
    ) => {
      state.selectedMetric = action.payload;
    },
    setSelectedTrialId: (
      state: BatchState,
      action: PayloadAction<typeof initialState.selectedTrialId>
    ) => {
      state.selectedTrialId = action.payload;
    },
    /** Background click / explicit clear — sync Parameter, Projection, Replayer. */
    clearTrialSelection: (state: BatchState) => {
      state.selectedTrialId = null;
      state.selectedTrialIds = { by: "", value: [] };
      state.highlightRolesByTrialId = {};
      state.replayerTraceByCluster = {};
      state.replayerTraceTrialId = null;
    },
    setReplayerTraceTrialId: (
      state: BatchState,
      action: PayloadAction<string | null>,
    ) => {
      const next =
        action.payload == null || action.payload === ""
          ? null
          : String(action.payload);
      if (state.replayerTraceTrialId === next) return;
      state.replayerTraceTrialId = next;
    },
    /**
     * Set camera-follow for one cluster (right-click). Keeps other clusters'
     * follow targets so multi-cluster selection can trace each pane.
     */
    setReplayerTraceForCluster: (
      state: BatchState,
      action: PayloadAction<{ clusterLabel: string; trialId: string }>,
    ) => {
      const label = String(action.payload.clusterLabel || "main");
      const trialId = String(action.payload.trialId);
      if (!trialId) return;
      // Re-insert so this cluster is last in key order (main-view fallback).
      const { [label]: _removed, ...rest } = state.replayerTraceByCluster;
      state.replayerTraceByCluster = { ...rest, [label]: trialId };
      state.replayerTraceTrialId = trialId;
    },
    setSelectedTrialIds: (
      state: BatchState,
      action: PayloadAction<typeof state.selectedTrialIds>
    ) => {
      const prev = state.selectedTrialIds;
      const next = action.payload;

      const sameIdSet = (a: string[], b: string[]) => {
        if (a.length !== b.length) return false;
        const setB = new Set(b.map(String));
        return a.every((id) => setB.has(String(id)));
      };

      const pruneTraces = (ids: string[]) => {
        const set = new Set(ids.map(String));
        const nextMap: Record<string, string> = {};
        for (const [label, tid] of Object.entries(state.replayerTraceByCluster)) {
          if (set.has(String(tid))) nextMap[label] = String(tid);
        }
        state.replayerTraceByCluster = nextMap;
        if (
          state.replayerTraceTrialId != null &&
          !set.has(String(state.replayerTraceTrialId))
        ) {
          const remaining = Object.values(nextMap);
          state.replayerTraceTrialId =
            remaining.length > 0 ? remaining[remaining.length - 1] : null;
        }
      };

      if (next.by === "highlight") {
        if (
          prev.by === "highlight" &&
          sameIdSet(prev.value, next.value.map(String))
        ) {
          return;
        }
        state.selectedTrialIds = {
          by: "highlight",
          value: next.value.map(String),
        };
        pruneTraces(state.selectedTrialIds.value);
        return;
      }

      const roleIds = Object.keys(state.highlightRolesByTrialId);

      // Scatterplot.draw() fires deselect/select echoes. During Highlight-trial
      // mode keep the full role set and avoid Redux updates that re-trigger
      // draw → select → dispatch loops. Empty value is an intentional clear
      // (background click) — handled by clearTrialSelection; still honor it here
      // if dispatched via setSelectedTrialIds({ by:"", value:[] }).
      if (roleIds.length > 0) {
        if (next.value.length === 0) {
          state.selectedTrialId = null;
          state.selectedTrialIds = { by: "", value: [] };
          state.highlightRolesByTrialId = {};
          pruneTraces([]);
          return;
        }
        const nextSet = new Set(next.value.map(String));
        const nextHasAllRoles = roleIds.every((id) => nextSet.has(id));

        // Ctrl+merge / select echoes often arrive as by:"parameterSpace" with
        // role trials + extras. Keep highlight roles + markers whenever every
        // role trial is still present in the new selection.
        if (prev.by === "highlight" && nextHasAllRoles) {
          if (sameIdSet(prev.value, next.value.map(String))) {
            return;
          }
          state.selectedTrialIds = {
            by: "highlight",
            value: next.value.map(String),
          };
          pruneTraces(state.selectedTrialIds.value);
          return;
        }

        const echoIsSubsetOfRoles = [...nextSet].every((id) =>
          roleIds.includes(id),
        );
        if (
          echoIsSubsetOfRoles &&
          (prev.by === "highlight" || prev.value.length === 0)
        ) {
          if (prev.by === "highlight" && sameIdSet(prev.value, roleIds)) {
            return;
          }
          state.selectedTrialIds = {
            by: "highlight",
            value: roleIds,
          };
          pruneTraces(state.selectedTrialIds.value);
          return;
        }
        state.selectedTrialIds = {
          by: next.by,
          value: next.value.map(String),
        };
        state.highlightRolesByTrialId = {};
        pruneTraces(state.selectedTrialIds.value);
        return;
      }

      if (
        prev.by === next.by &&
        sameIdSet(prev.value, next.value.map(String))
      ) {
        return;
      }

      state.selectedTrialIds = {
        by: next.by,
        value: next.value.map(String),
      };
      pruneTraces(state.selectedTrialIds.value);
    },
    setHighlightRolesByTrialId: (
      state: BatchState,
      action: PayloadAction<Record<string, ClusterHighlightRole[]>>,
    ) => {
      const next = action.payload;
      const prev = state.highlightRolesByTrialId;
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (prevKeys.length === nextKeys.length) {
        const same = nextKeys.every((tid) => {
          const a = prev[tid] ?? [];
          const b = next[tid] ?? [];
          return (
            a.length === b.length && a.every((role, i) => role === b[i])
          );
        });
        if (same) return;
      }
      state.highlightRolesByTrialId = next;
    },
    setHoveredTrialId: (
      state: BatchState,
      action: PayloadAction<typeof initialState.hoveredTrialId>
    ) => {
      state.hoveredTrialId = action.payload;
    },
    setClipTimeManualOverride: (
      state: BatchState,
      action: PayloadAction<typeof initialState.clipTimeManualOverride>
    ) => {
      state.clipTimeManualOverride = action.payload;
      state.clipSeekRevision += 1;
    },
    setClipPaused: (
      state: BatchState,
      action: PayloadAction<typeof initialState.clipPaused>
    ) => {
      state.clipPaused = action.payload;
    },
    setHeatmapClipOffsetSec: (
      state: BatchState,
      action: PayloadAction<number>
    ) => {
      const v = Number(action.payload);
      state.heatmapClipOffsetSec =
        Number.isFinite(v) && v > 0 ? v : 0;
    },
  },
});

export const batchActions = batchSlice.actions;
export default batchSlice.reducer;
