"use client";

import chroma from "chroma-js";
import _ from "lodash";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";

import { AxisLeft, AxisBottom } from "@visx/axis";
import { Group } from "@visx/group";
import { useTheme } from "@mui/material/styles";
import {
  Box,
  Menu,
  MenuItem,
  Stack,
  Typography,
  ToggleButton,
  ToggleButtonGroup,
  Select,
  Button,
  Tooltip,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import { toggleButtonGroupClasses } from "@mui/material/ToggleButtonGroup";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { scaleLinear } from "@visx/scale";
import { scaleLinear as d3ScaleLinear } from "d3-scale";
import { useParentSize } from "@visx/responsive";
import {
  ClusterInfo,
  CriticalityMetric,
  batchSlice,
} from "../../../../../redux/slices/batch";
import {
  ClusteringResult,
  TrajectoryAnalysisResponse,
} from "@/app/_shared/graphql/queries/clustering";
import { colorModes, ColorMode } from "../../../../../redux/slices/batch";
import { useAppDispatch, useAppSelector } from "../../../../../redux/hooks";
import createScatterplot from "regl-scatterplot";
import { AvoidabilityMarkers, AvoidabilityToggle } from "../../../AvoidabilityHighlights";
import { noiseColor } from "@/app/_shared/utils";
import {
  CLUSTER_HIGHLIGHT_STYLE,
  COLLISION_ASSESSED_STYLE,
  SINGLE_TRIAL_ANALYSIS_STYLE,
  OTHER_CLUSTER_OPACITY,
  OTHER_CLUSTER_OPACITY_INDEX,
  REPLAYER_TRACE_STYLE,
  collisionAssessedTrialIdSet,
  focusedClusterLabels,
} from "@/app/_shared/utils/clusterHighlightRoles";
import { createRightClickTraceHandlers } from "@/app/_shared/utils/rightClickTrace";
import { clusterLabelForTrial } from "@/app/_shared/utils/replayerFocusTrial";
import { addTrialIds, removeTrialId } from "@/app/_shared/utils/scatterSelectionMerge";
import { Settings } from "@mui/icons-material";
import { interactionSlice } from "../../../../../redux/slices/interaction";

export const plotModes = ["UMAP", "FPCs"] as const;
export type PlotMode = (typeof plotModes)[number];

// Helper function to compute the Fisher score for one component axis
// Function to compute the F-statistic for one component axis for multiple groups
function fScoreMultiple(scores: number[], labels: string[]) {
  // Identify the unique groups
  const groups = [...new Set(labels)];
  const nGroups = groups.length;
  const N = scores.length;

  // Compute overall mean for the component
  const overallMean = scores.reduce((sum, v) => sum + v, 0) / N;

  // For each group, compute the group mean and sum of squares within that group
  const groupStats = groups.map((g) => {
    const groupScores = scores.filter((_, i) => labels[i] === g);
    const n = groupScores.length;
    const mean = groupScores.reduce((sum: number, v: number) => sum + v, 0) / n;
    // Sum of squared deviations within the group (not divided by n, to get the sum)
    const ssWithinGroup = groupScores.reduce(
      (sum, v) => sum + (v - mean) ** 2,
      0
    );
    return { group: g, mean, n, ssWithinGroup };
  });

  // Calculate between-group sum of squares (SS_between)
  const ssBetween = groupStats.reduce(
    (sum, stat) => sum + stat.n * (stat.mean - overallMean) ** 2,
    0
  );
  const msBetween = ssBetween / (nGroups - 1);

  // Calculate within-group sum of squares (SS_within)
  const ssWithin = groupStats.reduce(
    (sum, stat) => sum + stat.ssWithinGroup,
    0
  );
  const msWithin = ssWithin / (N - nGroups);

  // F-statistic: ratio of between-group variance to within-group variance
  return msBetween / msWithin;
}

const StyledToggleButtonGroup = styled(ToggleButtonGroup)(({ theme }) => ({
  [`& .${toggleButtonGroupClasses.grouped}`]: {
    margin: theme.spacing(0.5),
    border: 0,
    borderRadius: theme.shape.borderRadius,
    [`&.${toggleButtonGroupClasses.disabled}`]: {
      border: 0,
    },
  },
  [`& .${toggleButtonGroupClasses.middleButton},& .${toggleButtonGroupClasses.lastButton}`]:
    {
      marginLeft: -1,
      borderLeft: "1px solid transparent",
    },
}));

const globalStorage: {
  scaleX: ReturnType<typeof d3ScaleLinear>;
  scaleY: ReturnType<typeof d3ScaleLinear>;
  trialOrder: { [egoName: string]: string[] };
} = {
  scaleX: d3ScaleLinear().domain([0, 1]),
  scaleY: d3ScaleLinear().domain([0, 1]),
  trialOrder: {},
};
let lastDistance = 1;
let lastTarget = [0, 0];

export default function Plot({ egoName = "ITRI" }: { egoName?: string }) {
  const panelName = "projection_space";
  const theme = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dispatch = useAppDispatch();

  const axisSvgRef = useRef<SVGSVGElement>(null);
  const axisSvgParentSize = useParentSize({ debounceTime: 150 });

  const svgParentSize = useParentSize({ debounceTime: 150 });

  const trajectoryAnalysis = useAppSelector((state) => {
    if (state.batch.trajectoryAnalysis == null) {
      return;
    }
    return state.batch.trajectoryAnalysis[egoName];
  });
  const durationMode = useAppSelector((state) => state.batch.durationMode);
  const mfpca = useMemo(() => {
    return trajectoryAnalysis?.mfpca[durationMode];
  }, [trajectoryAnalysis, durationMode]);
  const clusteringResult = useAppSelector((state) =>
    state.batch.selectedClusteringResults != null &&
    egoName in state.batch.selectedClusteringResults
      ? state.batch.selectedClusteringResults[egoName]
      : null
  );
  const clusterInfo = useAppSelector((state) =>
    state.batch.selectedClusterInfos != null &&
    egoName in state.batch.selectedClusterInfos
      ? state.batch.selectedClusterInfos[egoName]
      : null
  );
  const selectedSafetyBoundaryMetric = useAppSelector(
    (state) => state.batch.selectedSafetyBoundaryMetric
  );
  const filteredTrialIds = useAppSelector(
    (state) => state.batch.filteredTrialIds
  );
  const selectedTrialIds = useAppSelector(
    (state) => state.batch.selectedTrialIds
  );
  const highlightRolesByTrialId = useAppSelector(
    (state) => state.batch.highlightRolesByTrialId,
  );
  const replayerTraceTrialId = useAppSelector(
    (state) => state.batch.replayerTraceTrialId,
  );
  const replayerTraceByCluster = useAppSelector(
    (state) => state.batch.replayerTraceByCluster,
  );
  const clusterAnalysis = useAppSelector(
    (state) => state.batch.clusterAnalysisByEgo?.[egoName] ?? null,
  );
  const medoidTrialIds = useMemo(
    () => new Set(Object.values(clusterAnalysis?.medoids ?? {})),
    [clusterAnalysis],
  );
  const showCollisionAssessed = useAppSelector(
    (state) => state.batch.showCollisionAssessed,
  );
  const collisionAssessedTrialIds = useAppSelector(
    (state) => state.batch.collisionAssessedTrialIds,
  );
  const assessedTrialIds = useMemo(
    () => collisionAssessedTrialIdSet(collisionAssessedTrialIds),
    [collisionAssessedTrialIds],
  );
  const showSingleTrialAnalysis = useAppSelector(
    (state) => state.batch.showSingleTrialAnalysis,
  );
  const singleTrialAnalysisIds = useAppSelector(
    (state) => state.batch.singleTrialAnalysisByEgo[egoName] ?? [],
  );
  const singleTrialIds = useMemo(
    () => collisionAssessedTrialIdSet(singleTrialAnalysisIds),
    [singleTrialAnalysisIds],
  );
  const shapeStrings = useAppSelector((state) => state.batch.shapeStrings);
  const selectedMetric = useAppSelector((state) => state.batch.selectedMetric);

  const [plotMode, setPlotMode] = useState<PlotMode>("FPCs");
  const [colorMode, setColorMode] = useState<ColorMode>("interaction-cluster");
  const [axes, setAxes] = useState<string[]>(["FPC0", "FPC1"]);
  const [umapIndex, setUmapIndex] = useState(0);

  const [showLegend, setShowLegend] = useState(true);
  const [showGradient, setShowGradient] = useState(false);
  const [showPoints, setShowPoints] = useState(true);

  const [scales, setScales] = useState<{
    x: ReturnType<typeof scaleLinear<number>>;
    y: ReturnType<typeof scaleLinear<number>>;
  } | null>(null);
  const [bound, setBound] = useState<{ x: number[]; y: number[] } | null>(null);
  const [scatterplot, setScatterPlot] = useState<ReturnType<
    typeof createScatterplot
  > | null>(null);
  const livePlotRef = useRef<ReturnType<typeof createScatterplot> | null>(null);
  const ctrlHeldRef = useRef(false);
  const ctrlHighlightGestureRef = useRef(false);
  const suppressDeselectRef = useRef(false);
  const clickGestureRef = useRef(false);
  const clickGestureTokenRef = useRef(0);
  const ctrlRemovePendingRef = useRef(false);
  const pointOrderRef = useRef<string[]>([]);
  const highlightRolesRef = useRef(highlightRolesByTrialId);
  highlightRolesRef.current = highlightRolesByTrialId;
  const selectedTrialIdsRef = useRef(selectedTrialIds);
  selectedTrialIdsRef.current = selectedTrialIds;
  const clusteringResultRef = useRef(clusteringResult);
  clusteringResultRef.current = clusteringResult;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey) ctrlHeldRef.current = true;
    };
    const onKeyUp = (event: KeyboardEvent) => {
      ctrlHeldRef.current = event.ctrlKey || event.metaKey;
    };
    const onBlur = () => {
      ctrlHeldRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const safeScatterplotSet = useCallback(
    async (props: Record<string, unknown>) => {
      if (scatterplot == null || livePlotRef.current !== scatterplot) return;
      try {
        await scatterplot.set(props);
      } catch (error) {
        if (livePlotRef.current === scatterplot) console.error("Scatterplot settings failed", error);
      }
    },
    [scatterplot],
  );

  const [points, setPoints] = useState<number[][]>([]);
  // Bumped after every scatterplot.draw so SVG role markers re-query
  // getScreenPosition once points exist (avoids empty first highlight click).
  const [pointsDrawnEpoch, setPointsDrawnEpoch] = useState(0);
  const highlightMarkers = useMemo(() => {
    const order = globalStorage.trialOrder[egoName] ?? [];
    const selected = new Set(selectedTrialIds.value.map(String));
    const markers: Array<{
      index: number;
      role: "medoid" | "boundary" | "param_boundary" | "outlier";
    }> = [];
    const roleEntries = Object.entries(highlightRolesByTrialId);
    if (roleEntries.length === 0) return markers;

    const showAllRoles = selectedTrialIds.by === "highlight";

    for (let i = 0; i < order.length; i++) {
      const tid = String(order[i]);
      const roles = highlightRolesByTrialId[tid];
      if (roles == null) continue;
      if (!showAllRoles && !selected.has(tid)) continue;
      for (const role of roles) {
        markers.push({ index: i, role });
      }
    }
    return markers;
  }, [points, egoName, selectedTrialIds, highlightRolesByTrialId, pointsDrawnEpoch]);
  const assessedMarkerIndices = useMemo(() => {
    if (!showCollisionAssessed || assessedTrialIds.size === 0) return [] as number[];
    const order = globalStorage.trialOrder[egoName] ?? [];
    const indices: number[] = [];
    for (let i = 0; i < order.length; i++) {
      if (assessedTrialIds.has(String(order[i]))) indices.push(i);
    }
    return indices;
  }, [points, egoName, showCollisionAssessed, assessedTrialIds, pointsDrawnEpoch]);
  const singleTrialMarkerIndices = useMemo(() => {
    if (!showSingleTrialAnalysis || singleTrialIds.size === 0) return [] as number[];
    const order = globalStorage.trialOrder[egoName] ?? [];
    const indices: number[] = [];
    for (let i = 0; i < order.length; i++) {
      if (singleTrialIds.has(String(order[i]))) indices.push(i);
    }
    return indices;
  }, [points, egoName, showSingleTrialAnalysis, singleTrialIds, pointsDrawnEpoch]);
  const traceMarkerIndices = useMemo(() => {
    const ids = new Set(
      Object.values(replayerTraceByCluster ?? {}).map(String),
    );
    if (replayerTraceTrialId != null) ids.add(String(replayerTraceTrialId));
    if (ids.size === 0) return [] as number[];
    const order = globalStorage.trialOrder[egoName] ?? [];
    const indices: number[] = [];
    for (let i = 0; i < order.length; i++) {
      if (ids.has(String(order[i]))) indices.push(i);
    }
    return indices;
  }, [
    points,
    egoName,
    replayerTraceByCluster,
    replayerTraceTrialId,
    pointsDrawnEpoch,
  ]);
  const [mfpcaScores, setMfpcaScores] = useState<[string, number[]][]>([]);

  const [isReady, setIsReady] = useState(false);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [menuOpened, setMenuOpened] = useState<string | null>(null);
  const handleMenuAnchorClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };
  const handleMenuClose = () => {
    setAnchorEl(null);
    setMenuOpened(null);
  };

  useEffect(() => {
    lastDistance = 0;
    lastTarget[0] = 0;
    lastTarget[1] = 0;
  }, []);

  useEffect(() => {
    if (plotMode === "FPCs") {
      setAxes(["FPC0", "FPC1"]);
    } else {
      setAxes(["UMAP0", "UMAP1"]);
    }
  }, [plotMode]);

  const fpcNames = useMemo(() => {
    if (mfpca == null) {
      return [];
    }
    const scores = Object.values(mfpca.scores);
    if (scores.length === 0) {
      return [];
    }
    return scores[0].map((v, i) => `FPC${i}`);
  }, [trajectoryAnalysis]);
  const nonSelectedAxes: string[] = [];
  for (const fpcName of fpcNames) {
    if ((axes ?? []).includes(fpcName)) {
      continue;
    }
    nonSelectedAxes.push(fpcName);
  }

  const resizeObserver = useMemo(() => {
    return new ResizeObserver((entries) => {
      for (let entry of entries) {
        entry.target.dispatchEvent(new Event("resize"));
        const { width, height } = entry.contentRect;
      }
    });
  }, []);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }
    resizeObserver.observe(containerRef.current);
    return () => {
      if (!containerRef.current) {
        return;
      }
      resizeObserver.unobserve(containerRef.current);
    };
  }, [containerRef.current]);

  useEffect(() => {}, [trajectoryAnalysis]);

  const index0 = Number(axes[0].split("FPC")[1]);
  const index1 = Number(axes[1].split("FPC")[1]);

  useEffect(() => {
    if (!axes[0].includes("FPC") || mfpca == null) {
      return;
    }
    const scores = Object.entries(mfpca.scores).map(([_trialId, scores]) => {
      return {
        x: scores[index0],
        y: scores[index1],
      };
    });
    const xx = scores.map((d) => d.x);
    const xMax = Math.max(...xx);
    const xMin = Math.min(...xx);

    const yy = scores.map((d) => d.y);
    const yMax = Math.max(...yy);
    const yMin = Math.min(...yy);

    const scaleX = scaleLinear<number>({
      domain: [xMin, xMax],
      range: [0, svgParentSize.width],
      nice: true,
    });
    const scaleY = scaleLinear<number>({
      domain: [yMax, yMin],
      range: [0, svgParentSize.height],
      nice: true,
    });
    setScales({ x: scaleX, y: scaleY });
    setBound({ x: [xMin, xMax], y: [yMin, yMax] });

    globalStorage.scaleX.domain([xMin, xMax]);
    globalStorage.scaleY.domain([yMin, yMax]);
    setIsReady(true);
  }, [axes, trajectoryAnalysis, mfpca]);

  useEffect(() => {
    setScales((prev) => {
      if (prev == null) {
        return null;
      }
      const newScales = { ...prev };
      newScales.x.range([0, svgParentSize.width]);
      newScales.y.range([0, svgParentSize.height]);
      return newScales;
    });
  }, [svgParentSize.width, svgParentSize.height]);

  // create scatter plot
  useEffect(() => {
    if (canvasRef.current == null || trajectoryAnalysis == null || !isReady) {
      return;
    }

    let sizeFactor = 5.5;
    let sizes = [1, 1, 1, 1];
    // let sizes = [1, 1.5, 1.5, 1];
    const plot = createScatterplot({
      canvas: canvasRef.current,
      // pointSize: [10, 12, 10, 10, 10, 10, 10, 10, 10],
      // pointSize: [5, 5 * 1.2, 5 * 1.2, 5, 5, 5, 5, 5, 5],
      pointSize: [...sizes, ...sizes].map((v) => v * sizeFactor),
      pointSizeSelected: sizeFactor * 1.5,

      showReticle: true,
      reticleColor: [0, 0, 0, 0.33],

      lassoMinDelay: 10,
      lassoMinDist: 2,
      lassoInitiator: false,
      // Left click adds a trial. Ctrl+left click removes one trial. Left-drag
      // lasso adds trials. Panning uses the middle mouse button.
      mouseMode: "lasso",
      ...({
        actionKeyMap: {
          lasso: "shift",
          rotate: "alt",
          remove: "alt",
        },
      } as any),

      sizeBy: "value1",
      colorBy: "value1",
      opacityBy: "value2",
      opacity: [1.0, 1.0, 1.0, OTHER_CLUSTER_OPACITY, 1.0, 1.0, 1.0],

      xScale: globalStorage.scaleX as any,
      yScale: globalStorage.scaleY as any,
    });

    plot.subscribe("view", ({ xScale, yScale, camera }) => {
      if (xScale == null || yScale == null) {
        return;
      }
      setScales((prev) => {
        if (prev == null) {
          return null;
        }
        const newScales = { ...prev };
        newScales.x?.domain([...xScale.domain()]);
        newScales.y?.domain([yScale.domain()[1], yScale.domain()[0]]);
        return newScales;
      });

      // const { distance, target } = camera;
      // if (distance[0] !== lastDistance) {
      //   lastDistance = distance[0];
      //   dispatch(interactionSlice.actions.record(panelName + ".zoom"));
      // } else if (target[0] !== lastTarget[0] || target[1] !== lastTarget[1]) {
      //   lastTarget[0] = target[0];
      //   lastTarget[1] = target[1];
      //   dispatch(interactionSlice.actions.record(panelName + ".pan"));
      // }
      dispatch(interactionSlice.actions.record(panelName + ".camera"));
    });

    plot.subscribe("select", ({ points }) => {
      const currentSelection = selectedTrialIdsRef.current;
      const isHighlight = currentSelection.by === "highlight";
      const trialOrder = pointOrderRef.current.length
        ? pointOrderRef.current
        : globalStorage.trialOrder[egoName] ?? [];
      const reported = points
        .map((index) => trialOrder[index])
        .filter((id): id is string => id != null && id !== "");

      if (reported.length === 0) return;
      if (ctrlRemovePendingRef.current) {
        ctrlRemovePendingRef.current = false;
        const roleIds = isHighlight ? Object.keys(highlightRolesRef.current) : [];
        let merged = currentSelection.value.map(String);
        for (const id of reported) {
          merged = removeTrialId({ currentIds: merged, trialId: id, lockedRoleIds: roleIds });
        }
        const by = isHighlight ? "highlight" : currentSelection.by || "mfpca";
        selectedTrialIdsRef.current = { by, value: merged };
        dispatch(batchSlice.actions.setSelectedTrialIds({ by, value: merged }));
        if (merged.length === 1) dispatch(batchSlice.actions.setSelectedTrialId(merged[0]));
        else if (merged.length === 0) dispatch(batchSlice.actions.setSelectedTrialId(null));
        dispatch(interactionSlice.actions.record(panelName + ".select"));
        paintSelection(merged);
        return;
      }
      if (clickGestureRef.current) return;

      const currentSet = new Set(currentSelection.value.map(String));
      if (
        reported.length > 1 &&
        reported.every((id) => currentSet.has(String(id))) &&
        reported.length === currentSelection.value.length
      ) {
        return;
      }

      const roleIds = isHighlight
        ? Object.keys(highlightRolesRef.current)
        : [];
      const merged = addTrialIds({
        currentIds: currentSelection.value,
        reportedIds: reported,
        lockedRoleIds: roleIds,
      });

      if (
        merged.length === currentSelection.value.length &&
        merged.every((id) => currentSet.has(id))
      ) {
        return;
      }

      dispatch(
        batchSlice.actions.setSelectedTrialIds({
          by: isHighlight ? "highlight" : currentSelection.by || "mfpca",
          value: merged,
        }),
      );
      if (merged.length === 1) {
        dispatch(batchSlice.actions.setSelectedTrialId(merged[0]));
      } else if (merged.length === 0) {
        dispatch(batchSlice.actions.setSelectedTrialId(null));
      }
      dispatch(interactionSlice.actions.record(panelName + ".select"));
    });

    plot.subscribe("deselect", () => {
      if (suppressDeselectRef.current || clickGestureRef.current) return;
      dispatch(batchSlice.actions.clearTrialSelection());
      dispatch(interactionSlice.actions.record(panelName + ".deselect"));
    });

    plot.subscribe("lassoEnd", () => {
      if (clickGestureRef.current) return;
      const currentSelection = selectedTrialIdsRef.current;
      const isHighlight = currentSelection.by === "highlight";

      const selectedIndexes = (plot as any).get?.("selectedPoints") as
        | number[]
        | undefined;
      const trialOrder = globalStorage.trialOrder[egoName] ?? [];
      const reported = (selectedIndexes ?? [])
        .map((index) => trialOrder[index])
        .filter((id): id is string => id != null && id !== "");
      if (reported.length === 0) return;

      const roleIds = isHighlight
        ? Object.keys(highlightRolesRef.current)
        : [];
      const merged = addTrialIds({
        currentIds: currentSelection.value,
        reportedIds: reported,
        lockedRoleIds: roleIds,
      });
      dispatch(
        batchSlice.actions.setSelectedTrialIds({
          by: isHighlight ? "highlight" : currentSelection.by || "mfpca",
          value: merged,
        }),
      );
      dispatch(interactionSlice.actions.record(panelName + ".select"));
    });

    setScatterPlot(plot);
    livePlotRef.current = plot;
    suppressDeselectRef.current = false;

    // --- Middle-mouse-button panning ---------------------------------------
    // The left mouse button is reserved for selection (mouseMode "lasso"), so
    // we disable the camera's built-in left-drag pan and instead pan when the
    // user drags with the middle mouse button (the scroll wheel button).
    const anyPlot = plot as any;
    const cameraController = anyPlot.get("camera");
    cameraController?.config?.({ isPan: false });

    const panCanvas = canvasRef.current;
    let midPanning = false;
    let lastPanX = 0;
    let lastPanY = 0;
    let ctrlHighlightDown: { x: number; y: number; ctrl: boolean } | null = null;

    const plotTrialOrder = () => pointOrderRef.current.length
      ? pointOrderRef.current
      : globalStorage.trialOrder[egoName] ?? [];
    const findNearestTrialId = (clientX: number, clientY: number) => {
      if (panCanvas == null || livePlotRef.current !== plot) return null;
      const trialOrder = plotTrialOrder();
      const rect = panCanvas.getBoundingClientRect();
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const selectedSize = Number(plot.get?.("pointSizeSelected")) || 16;
      const zoom = Math.max(1, Number(cameraController?.scaling?.[0]) || 1);
      const growth = zoom > 1 ? Math.asinh(zoom) / Math.asinh(1) : 1;
      let bestIdx = -1;
      let bestDist = Math.max(24, (selectedSize * growth) / 2 + 10);
      for (let i = 0; i < trialOrder.length; i++) {
        try {
          const pos = plot.getScreenPosition(i);
          if (!pos) continue;
          const d = Math.hypot(pos[0] - localX, pos[1] - localY);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        } catch {
          /* filtered */
        }
      }
      return bestIdx >= 0 ? String(trialOrder[bestIdx]) : null;
    };
    const hoveredTrialId = () => {
      const hovered = Number(plot.get?.("hoveredPoint"));
      if (!Number.isInteger(hovered) || hovered < 0) return null;
      const id = plotTrialOrder()[hovered];
      return id != null && id !== "" ? String(id) : null;
    };

    const paintSelection = (ids: string[]) => {
      const trialOrder = pointOrderRef.current.length
        ? pointOrderRef.current
        : globalStorage.trialOrder[egoName] ?? [];
      const want = new Set(ids.map(String));
      const indices: number[] = [];
      for (let i = 0; i < trialOrder.length; i++) {
        if (want.has(String(trialOrder[i]))) indices.push(i);
      }
      try {
        (plot as { select?: (points: number[], options: { preventEvent: boolean }) => void })
          .select?.(indices, { preventEvent: true });
      } catch {
        /* The plot may be drawing. */
      }
    };

    const onPanMouseDown = (event: globalThis.MouseEvent) => {
      if (event.button !== 1) return; // middle mouse button only
      event.preventDefault();
      midPanning = true;
      lastPanX = event.clientX;
      lastPanY = event.clientY;
    };
    const onPanMouseMove = (event: globalThis.MouseEvent) => {
      if (!midPanning || panCanvas == null) return;
      const rect = panCanvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const aspect = rect.width / rect.height;
      const panX = ((event.clientX - lastPanX) / rect.width) * 2 * aspect;
      const panY = ((lastPanY - event.clientY) / rect.height) * 2;
      lastPanX = event.clientX;
      lastPanY = event.clientY;
      cameraController?.pan?.([panX, panY]);
      anyPlot.redraw?.();
    };
    const onPanMouseUp = (event: globalThis.MouseEvent) => {
      if (event.button === 1) midPanning = false;
    };
    // Prevent the browser's middle-click autoscroll cursor on the canvas.
    const onAuxClick = (event: globalThis.MouseEvent) => {
      if (event.button === 1) event.preventDefault();
    };
    const onSelectMouseDown = (event: globalThis.MouseEvent) => {
      const ctrl = event.ctrlKey || event.metaKey;
      // Linux delivers Ctrl+left click as button 2. That gesture still removes.
      if (event.button !== 0 && !(ctrl && event.button === 2)) return;
      ctrlHighlightGestureRef.current = selectedTrialIdsRef.current.by === "highlight";
      ctrlHeldRef.current = ctrl;
      ctrlHighlightDown = { x: event.clientX, y: event.clientY, ctrl };
    };
    const onSelectMouseUp = (event: globalThis.MouseEvent) => {
      if (ctrlHighlightDown == null) return;
      const removeOnly = ctrlHighlightDown.ctrl || event.ctrlKey || event.metaKey;
      if (event.button !== 0 && !(removeOnly && event.button === 2)) {
        ctrlHighlightDown = null;
        return;
      }
      const dx = event.clientX - ctrlHighlightDown.x;
      const dy = event.clientY - ctrlHighlightDown.y;
      const isClick = dx * dx + dy * dy < 36;
      ctrlHighlightDown = null;
      if (!isClick) return;
      const trialId = hoveredTrialId() ?? findNearestTrialId(event.clientX, event.clientY);
      if (trialId == null && !removeOnly) return;
      const gesture = ++clickGestureTokenRef.current;
      clickGestureRef.current = true;
      ctrlRemovePendingRef.current = removeOnly && trialId == null;
      if (trialId == null) {
        setTimeout(() => {
          if (clickGestureTokenRef.current !== gesture) return;
          ctrlHighlightGestureRef.current = false;
          clickGestureRef.current = false;
          ctrlRemovePendingRef.current = false;
        }, 400);
        return;
      }
      const current = selectedTrialIdsRef.current;
      const isHighlight = current.by === "highlight";
      const roleIds = isHighlight ? Object.keys(highlightRolesRef.current) : [];
      const merged = removeOnly
        ? removeTrialId({ currentIds: current.value, trialId, lockedRoleIds: roleIds })
        : addTrialIds({ currentIds: current.value, reportedIds: [trialId], lockedRoleIds: roleIds });
      const by = isHighlight ? "highlight" : current.by || "mfpca";
      selectedTrialIdsRef.current = { by, value: merged };
      dispatch(
        batchSlice.actions.setSelectedTrialIds({
          by,
          value: merged,
        }),
      );
      if (merged.length === 1) {
        dispatch(batchSlice.actions.setSelectedTrialId(merged[0]));
      } else if (merged.length === 0) {
        dispatch(batchSlice.actions.setSelectedTrialId(null));
      }
      dispatch(interactionSlice.actions.record(panelName + ".select"));
      const restoreHighlight = () => {
        if (clickGestureTokenRef.current !== gesture) return;
        paintSelection(merged);
      };
      requestAnimationFrame(restoreHighlight);
      setTimeout(restoreHighlight, 0);
      setTimeout(() => {
        if (clickGestureTokenRef.current !== gesture) return;
        ctrlHighlightGestureRef.current = false;
        clickGestureRef.current = false;
      }, 400);
    };
    panCanvas?.addEventListener("mousedown", onPanMouseDown, { passive: false });
    panCanvas?.addEventListener("mousedown", onSelectMouseDown, true);
    window.addEventListener("mousemove", onPanMouseMove, { passive: true });
    window.addEventListener("mouseup", onPanMouseUp, { passive: true });
    window.addEventListener("mouseup", onSelectMouseUp, true);
    panCanvas?.addEventListener("auxclick", onAuxClick);

    const removeRightClickTrace = createRightClickTraceHandlers({
      canvas: panCanvas,
      findNearestTrialId,
      isTrialSelected: (trialId) =>
        selectedTrialIdsRef.current.value.map(String).includes(String(trialId)),
      onTrace: (trialId) => {
        const label = clusterLabelForTrial(
          clusteringResultRef.current,
          trialId,
        );
        dispatch(
          batchSlice.actions.setReplayerTraceForCluster({
            clusterLabel: label,
            trialId,
          }),
        );
        dispatch(interactionSlice.actions.record(panelName + ".trace"));
      },
      onSelectUnselected: (trialId) => {
        const current = selectedTrialIdsRef.current;
        if (current.by === "highlight") {
          const roleIds = Object.keys(highlightRolesRef.current);
          const next = new Set([
            ...current.value.map(String),
            ...roleIds,
            String(trialId),
          ]);
          dispatch(
            batchSlice.actions.setSelectedTrialIds({
              by: "highlight",
              value: [...next],
            }),
          );
        } else {
          // Right click adds this trial without clearing the current selection.
          const next = [
            ...new Set([...current.value.map(String), String(trialId)]),
          ];
          dispatch(batchSlice.actions.setSelectedTrialId(trialId));
          dispatch(
            batchSlice.actions.setSelectedTrialIds({
              by: current.by || "mfpca",
              value: next,
            }),
          );
        }
        dispatch(interactionSlice.actions.record(panelName + ".select"));
      },
    });

    return () => {
      if (livePlotRef.current === plot) livePlotRef.current = null;
      removeRightClickTrace();
      panCanvas?.removeEventListener("mousedown", onPanMouseDown);
      panCanvas?.removeEventListener("mousedown", onSelectMouseDown, true);
      window.removeEventListener("mousemove", onPanMouseMove);
      window.removeEventListener("mouseup", onPanMouseUp);
      window.removeEventListener("mouseup", onSelectMouseUp, true);
      panCanvas?.removeEventListener("auxclick", onAuxClick);
      try {
        plot.destroy();
      } catch {
        /* already destroyed */
      }
      setScatterPlot((prev) => (prev === plot ? null : prev));
    };
    // Do NOT depend on selectedTrialIds.by — entering Highlight mode used to
    // destroy/recreate the scatterplot, so the first medoid click rendered
    // markers against an empty plot. Handlers already read selectedTrialIdsRef.
  }, [isReady, canvasRef.current, trajectoryAnalysis]);

  // useEffect(() => {
  //   if (scatterplot == null) {
  //     return;
  //   }
  //   const selectedIndices = [...globalStorage.trialOrder.entries()]
  //     .filter(([index, trialId]) => {
  //       return selectedTrialIds.value.includes(trialId);
  //     })
  //     .map(([index, _trialId]) => index);
  //   const spatialIndex = scatterplot.get("spatialIndex");
  //   scatterplot.draw(points, { spatialIndex, select: selectedIndices });
  // }, [selectedTrialIds]);

  useEffect(() => {
    if (scatterplot == null) {
      return;
    }
    console.log("change point color");
    if (colorMode === "criticality") {
      let color = chroma.scale("OrRd").padding([0.2, 0]).domain([0, 1]);
      const colors = color.colors(20, "hex");
      if (selectedMetric && selectedMetric.kpi.rule === "greaterThan") {
        colors.reverse();
      }
      safeScatterplotSet({
        pointColor: colors,
      });
    } else if (clusterInfo == null) {
      safeScatterplotSet({
        pointColor: [
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
          chroma("black").rgba(),
        ],
      });
    } else {
      const clusterLabels = Object.keys(clusterInfo)
        .filter((key) => key !== "-1")
        .sort((a, b) => Number(a) - Number(b));
      let colors = [
        ...clusterLabels.map((key) => chroma(clusterInfo[key].color).rgba()),
        chroma(theme.palette.error.light).rgba(),
        chroma(theme.palette.success.light).rgba(),
        chroma(theme.palette.error.light).rgba(),
        // chroma(theme.palette.warning.light).rgba(),
      ];
      if (Object.keys(clusterInfo ?? {}).includes("-1")) {
        colors = [chroma(noiseColor).rgba(), ...colors];
      }
      safeScatterplotSet({
        pointColor: colors,
      });
    }
  }, [clusterInfo, scatterplot, colorMode, selectedMetric, safeScatterplotSet]);

  const drawPoints = useCallback(
    _.debounce(
      async (
        trajectoryAnalysis: TrajectoryAnalysisResponse | null,
        scatterplot: ReturnType<typeof createScatterplot>,
        points: number[][],
        colorMode: ColorMode,
        filteredTrialIds: string[],
        selectedTrialIds: { by: string; value: string[] },
        clusteringResult: ClusteringResult | null,
        clusterInfo: ClusterInfo | null,
        spatialIndex?: ArrayBuffer,
        selectedMetric?: CriticalityMetric | null,
        selectedSafetyBoundaryMetric?: CriticalityMetric | null,
        medoidTrialIds: Set<string> = new Set(),
      ) => {
        if (livePlotRef.current !== scatterplot) return;
        const newPoints = points;
        const filteredIndices = [];
        const selectedIndices = [];
        const medoidIndices: number[] = [];
        const focusLabels = focusedClusterLabels(clusteringResult?.data, selectedTrialIds.value);
        for (let i = 0; i < newPoints.length; i++) {
          const trialId = globalStorage.trialOrder[egoName][i];
          const trial = trajectoryAnalysis?.trials[trialId];

          if (selectedTrialIds.value.length > 0) {
            let selected = selectedTrialIds.value.includes(trialId);
            if (selected) {
              selectedIndices.push(i);
            }
          }
          if (medoidTrialIds.has(trialId)) {
            medoidIndices.push(i);
          }

          const filtered =
            (filteredTrialIds.length > 0 &&
              filteredTrialIds.includes(trialId)) ||
            filteredTrialIds.length == 0;
          if (filtered) {
            filteredIndices.push(i);
          }
          // if (selectedPairTrialId != null) {
          // }

          const label = clusteringResult?.data?.[trialId]?.label ?? 0;
          let labelNumber = Number(label);
          if (
            clusteringResult?.task.method.includes("dbscan") &&
            Object.keys(clusterInfo ?? {}).includes("-1")
          ) {
            labelNumber += 1;
          }
          if (clusteringResult?.task.method.includes("hierarchy")) {
            labelNumber -= 1;
          }
          newPoints[i][2] = labelNumber;

          const passed = Number(
            trial?.testObjectives?.criticalityMetrics.find(
              (m) =>
                m.keyPerformanceIndicator.id ===
                selectedSafetyBoundaryMetric?.kpi?.id
            )?.passed
          );
          newPoints[i][3] = passed ? 0 : 1;
          // if (
          //   selectedSafetyBoundaryMetric != null &&
          //   selectedSafetyBoundaryMetric.kpi.name === "collision" &&
          //   trajectoryAnalysis != null &&
          //   trialId in trajectoryAnalysis.trials &&
          //   "collision_type" in trajectoryAnalysis.trials[trialId] &&
          //   trajectoryAnalysis.trials[trialId]["collision_type"] == 2
          // ) {
          //   newPoints[i][3] = 2;
          // }

          if (colorMode == "pass/fail") {
            // newPoints[i][2] =
            //   Object.keys(clusterInfo ?? {}).length +
            //   passed +
            //   (newPoints[i][3] === 2 && passed === 0 ? 2 : 0);
            newPoints[i][2] =
              Object.keys(clusterInfo ?? {}).length + passed + 0;
          }
          if (
            colorMode == "criticality" &&
            selectedMetric != null &&
            trial != null
          ) {
            let metricValue = trial.testObjectives?.criticalityMetrics.find(
              (m) => m.keyPerformanceIndicator.id === selectedMetric.kpi?.id
            )?.value;

            metricValue =
              ((metricValue ?? 0) - (selectedMetric.min ?? 0)) /
              ((selectedMetric.max ?? 0) - (selectedMetric.min ?? 0));

            newPoints[i][2] = metricValue;
          }
          if (focusLabels && !focusLabels.has(String(label))) {
            newPoints[i][3] = OTHER_CLUSTER_OPACITY_INDEX;
          }
        }
        try {
          suppressDeselectRef.current = true;
          await scatterplot.draw(newPoints, {
            spatialIndex,
            filter: filteredIndices,
            select: selectedIndices,
          });
          if (livePlotRef.current === scatterplot) setPointsDrawnEpoch((n) => n + 1);
        } catch (error) {
          if (livePlotRef.current === scatterplot &&
              !(error instanceof Error && error.message.startsWith("Ignoring draw call"))) {
            console.error("Scatterplot draw failed", error);
          }
        } finally {
          if (livePlotRef.current === scatterplot) suppressDeselectRef.current = false;
        }
      },
      100
    ),
    []
  );

  useEffect(() => () => {
    drawPoints.cancel();
  }, [drawPoints, scatterplot]);

  // create and draw points
  useEffect(() => {
    if (
      scatterplot == null ||
      trajectoryAnalysis == null ||
      bound == null ||
      mfpca == null
    ) {
      return;
    }

    const trialOrder: string[] = [];
    let points: number[][] = [];
    if (plotMode === "FPCs") {
      const mfpcaScores = Object.entries(mfpca.scores ?? {});
      points = mfpcaScores.map(([trialId, scores]) => {
        // if (clusteringResult == null || clusterInfo == null || scales == null) {
        //   return [];
        // }
        trialOrder.push(trialId);
        const label = clusteringResult?.data[trialId].label ?? "0";
        let labelNumber = Number(label);
        if (clusteringResult?.task.method.includes("hierarchy")) {
          labelNumber -= 1;
        }
        return [
          ((scores[index0] - bound.x[0]) / (bound.x[1] - bound.x[0])) * 2 - 1.0,
          ((scores[index1] - bound.y[0]) / (bound.y[1] - bound.y[0])) * 2 - 1.0,
          0,
          0,
        ];
      });
    } else {
      let projections = mfpca.umapProjections[umapIndex].data;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [_trialId, projection] of Object.entries(projections)) {
        const x = projection[0];
        const y = projection[1];
        minX = Math.min(x, minX);
        maxX = Math.max(x, maxX);
        minY = Math.min(y, minY);
        maxY = Math.max(y, maxY);
      }
      for (const [trialId, projection] of Object.entries(projections)) {
        const x = projection[0];
        const y = projection[1];
        trialOrder.push(trialId);
        points.push([
          (x - minX) / (maxX - minX),
          (y - minY) / (maxY - minY),
          0,
          0,
        ]);
      }
    }

    globalStorage.trialOrder[egoName] = trialOrder;
    pointOrderRef.current = trialOrder;

    drawPoints(
      trajectoryAnalysis,
      scatterplot,
      points,
      colorMode,
      filteredTrialIds,
      selectedTrialIds,
      clusteringResult,
      clusterInfo,
      undefined,
      selectedMetric,
      selectedSafetyBoundaryMetric,
      medoidTrialIds,
    );

    setPoints(points);

    return () => {
      // scatterplot.clearPoints();
    };
  }, [scatterplot, bound, plotMode, umapIndex]);

  // update points
  useEffect(() => {
    if (scatterplot == null || livePlotRef.current !== scatterplot) {
      return;
    }
    console.log("UPDATE POINTS MFPCA");
    setPoints((prev) => {
      const newPoints = [...prev];
      drawPoints(
        trajectoryAnalysis ?? null,
        scatterplot,
        newPoints,
        colorMode,
        filteredTrialIds,
        selectedTrialIds,
        clusteringResult,
        clusterInfo,
        scatterplot.get("spatialIndex"),
        selectedMetric,
        selectedSafetyBoundaryMetric,
        medoidTrialIds,
      );
      return newPoints;
    });
  }, [
    clusterInfo,
    colorMode,
    filteredTrialIds,
    selectedTrialIds,
    selectedMetric,
    selectedSafetyBoundaryMetric,
    medoidTrialIds,
  ]);

  const margin = {
    top: 40,
    right: 20,
    left: 60,
    bottom: 60,
  };

  const isBaseline = useAppSelector((state) => state.batch.baselineMode);
  if (isBaseline) {
    return null;
  }

  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        overflow: "hidden",
        position: "relative",
      }}
      component="div"
      onMouseEnter={() => {
        if (!trajectoryAnalysis) {
          return;
        }
        dispatch(interactionSlice.actions.record(panelName + ".mouse_in"));
      }}
      onMouseLeave={() => {
        if (!trajectoryAnalysis) {
          return;
        }
        dispatch(interactionSlice.actions.record(panelName + ".mouse_leave"));
      }}
    >
      <Box
        component="div"
        id="parent-wrapper"
        ref={axisSvgParentSize.parentRef}
        sx={{
          width: "100%",
          height: "100%",
          position: "absolute",
          top: 0,
          overflow: "hidden",
        }}
      >
        <Typography
          sx={{
            position: "absolute",
            bottom: 5,
            right: margin.right,
            fontSize: 18,
          }}
        >
          {`${axes[0]}`}{" "}
          {plotMode == "UMAP"
            ? ""
            : `(${(
                (mfpca?.explainedVarianceRatio[
                  Number(axes[0].split("FPC")[1])
                ] ?? 0) * 100
              ).toFixed(1)}%)`}
        </Typography>
        <Typography
          sx={{
            position: "absolute",
            left: 5,
            fontSize: 18,
            top: margin.top,
            writingMode: "vertical-rl",
            transform: "rotate(180deg)",
          }}
        >
          {`${axes[1]}`}{" "}
          {plotMode == "UMAP"
            ? ""
            : `(${(
                (mfpca?.explainedVarianceRatio[
                  Number(axes[1].split("FPC")[1])
                ] ?? 0) * 100
              ).toFixed(1)}%)`}
        </Typography>

        {trajectoryAnalysis == null ? null : (
          <svg
            ref={axisSvgRef}
            width={axisSvgParentSize.width}
            height={axisSvgParentSize.height}
            style={{ display: plotMode !== "FPCs" ? "none" : "inherit" }}
          >
            <Group top={margin.top} left={margin.left}>
              <AxisBottom
                top={svgParentSize.height}
                scale={scales?.x ?? scaleLinear<number>()}
                numTicks={5}
                tickLabelProps={{ fontSize: 16 }}
              />
              <AxisLeft
                tickLabelProps={{ fontSize: 16 }}
                scale={scales?.y ?? scaleLinear<number>()}
                numTicks={5}
              />
            </Group>
          </svg>
        )}
      </Box>

      <Box
        component="div"
        ref={svgParentSize.parentRef}
        sx={{
          overflow: "hidden",
          width: `calc(100% - ${margin.left}px - ${margin.right}px)`,
          height: `calc(100% - ${margin.top}px - ${margin.bottom}px)`,
          margin: `${margin.top}px ${margin.right}px ${margin.bottom}px ${margin.left}px`,
          position: "relative",
          top: 0,
        }}
      >
        {/* SVG under the WebGL canvas (same as ParameterSpace): transparent
            regl pixels let role markers show through. A sibling SVG *after*
            the canvas is often composited underneath WebGL and looks missing. */}
        {trajectoryAnalysis != null && (
          <svg
            style={{ position: "absolute", top: 0, left: 0, pointerEvents: "none" }}
            width={svgParentSize.width}
            height={svgParentSize.height}
          >
            {pointsDrawnEpoch === 0 || highlightMarkers.length === 0
              ? null
              : highlightMarkers.map(({ index: pointIdx, role }) => {
                  try {
                    const point = scatterplot?.getScreenPosition(pointIdx);
                    if (!point) return null;
                    const style = CLUSTER_HIGHLIGHT_STYLE[role];
                    const [cx, cy] = point;
                    if (role === "medoid") {
                      return (
                        <circle
                          key={`hl-${role}-${pointIdx}`}
                          cx={cx}
                          cy={cy}
                          r={10}
                          fill="none"
                          stroke={style.color}
                          strokeWidth={3}
                          style={{ pointerEvents: "none" }}
                        />
                      );
                    }
                    if (role === "boundary") {
                      const s = 9;
                      return (
                        <polygon
                          key={`hl-${role}-${pointIdx}`}
                          points={`${cx},${cy - s} ${cx + s},${cy} ${cx},${cy + s} ${cx - s},${cy}`}
                          fill="none"
                          stroke={style.color}
                          strokeWidth={2.5}
                          style={{ pointerEvents: "none" }}
                        />
                      );
                    }
                    if (role === "param_boundary") {
                      const s = 8;
                      return (
                        <rect
                          key={`hl-${role}-${pointIdx}`}
                          x={cx - s}
                          y={cy - s}
                          width={s * 2}
                          height={s * 2}
                          fill="none"
                          stroke={style.color}
                          strokeWidth={2.5}
                          style={{ pointerEvents: "none" }}
                        />
                      );
                    }
                    const s = 10;
                    return (
                      <polygon
                        key={`hl-${role}-${pointIdx}`}
                        points={`${cx},${cy - s} ${cx + s},${cy + s * 0.7} ${cx - s},${cy + s * 0.7}`}
                        fill="none"
                        stroke={style.color}
                        strokeWidth={2.5}
                        style={{ pointerEvents: "none" }}
                      />
                    );
                  } catch {
                    return null;
                  }
                })}
            {pointsDrawnEpoch > 0 &&
              assessedMarkerIndices.map((markerIndex) => {
                try {
                  const point = scatterplot?.getScreenPosition(markerIndex);
                  if (!point) return null;
                  const [cx, cy] = point;
                  const half = COLLISION_ASSESSED_STYLE.half;
                  return (
                    <rect
                      key={`assessed-${markerIndex}`}
                      x={cx - half}
                      y={cy - half}
                      width={half * 2}
                      height={half * 2}
                      fill="none"
                      stroke={COLLISION_ASSESSED_STYLE.color}
                      strokeWidth={2.5}
                      style={{ pointerEvents: "none" }}
                    />
                  );
                } catch {
                  return null;
                }
              })}
            {pointsDrawnEpoch > 0 &&
              singleTrialMarkerIndices.map((markerIndex) => {
                try {
                  const point = scatterplot?.getScreenPosition(markerIndex);
                  if (!point) return null;
                  const [cx, cy] = point;
                  return (
                    <circle
                      key={`single-trial-${markerIndex}`}
                      cx={cx}
                      cy={cy}
                      r={SINGLE_TRIAL_ANALYSIS_STYLE.radius}
                      fill="none"
                      stroke={SINGLE_TRIAL_ANALYSIS_STYLE.color}
                      strokeWidth={2.5}
                      style={{ pointerEvents: "none" }}
                    />
                  );
                } catch {
                  return null;
                }
              })}
            {pointsDrawnEpoch > 0 && showPoints && (
              <AvoidabilityMarkers egoName={egoName} order={globalStorage.trialOrder[egoName] ?? []}
                filteredTrialIds={filteredTrialIds} scatterplot={scatterplot} />
            )}
            {pointsDrawnEpoch > 0 &&
              traceMarkerIndices.map((traceMarkerIndex) => {
                try {
                  const point =
                    scatterplot?.getScreenPosition(traceMarkerIndex);
                  if (!point) return null;
                  const [cx, cy] = point;
                  const c = REPLAYER_TRACE_STYLE.color;
                  return (
                    <g
                      key={`trace-${traceMarkerIndex}`}
                      style={{ pointerEvents: "none" }}
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={REPLAYER_TRACE_STYLE.outerR}
                        fill="none"
                        stroke={c}
                        strokeWidth={2.5}
                        strokeDasharray="4 3"
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={REPLAYER_TRACE_STYLE.innerR}
                        fill="none"
                        stroke={c}
                        strokeWidth={2}
                      />
                      <line
                        x1={cx - 16}
                        y1={cy}
                        x2={cx - 10}
                        y2={cy}
                        stroke={c}
                        strokeWidth={2}
                      />
                      <line
                        x1={cx + 10}
                        y1={cy}
                        x2={cx + 16}
                        y2={cy}
                        stroke={c}
                        strokeWidth={2}
                      />
                      <line
                        x1={cx}
                        y1={cy - 16}
                        x2={cx}
                        y2={cy - 10}
                        stroke={c}
                        strokeWidth={2}
                      />
                      <line
                        x1={cx}
                        y1={cy + 10}
                        x2={cx}
                        y2={cy + 16}
                        stroke={c}
                        strokeWidth={2}
                      />
                    </g>
                  );
                } catch {
                  return null;
                }
              })}
          </svg>
        )}
        {trajectoryAnalysis == null ? null : <canvas ref={canvasRef} />}
      </Box>

      <Stack
        direction="row"
        // columnGap={1}
        sx={{
          position: "absolute",
          top: "-10px",
          overflowX: "scroll",
          scrollbarWidth: "none",
          width: "100%",
        }}
      >
        <Menu
          id="color-menu"
          anchorEl={anchorEl}
          open={menuOpened === "color"}
          onClose={handleMenuClose}
          slotProps={{
            paper: {
              style: {
                width: "20ch",
              },
            },
          }}
        >
          {colorModes.map((option) => {
            return (
              <MenuItem
                key={option}
                selected={option === colorMode}
                onClick={(event) => {
                  handleMenuClose();
                  setColorMode(option);
                  if (colorMode !== option) {
                    dispatch(
                      interactionSlice.actions.record(
                        panelName + ".change_points_color"
                      )
                    );
                  }
                }}
              >
                {option}
              </MenuItem>
            );
          })}
        </Menu>

        <StyledToggleButtonGroup>
          {/* <ToggleButton */}
          {/*   value="colormode" */}
          {/*   size="small" */}
          {/*   selected={false} */}
          {/*   onChange={(event) => { */}
          {/*     handleMenuAnchorClick(event); */}
          {/*     setMenuOpened("color"); */}
          {/*   }} */}
          {/*   sx={{ */}
          {/*     textWrap: "nowrap", */}
          {/*   }} */}
          {/* > */}
          {/*   ColorLensIcon /> */}
          {/*   {"Point Color"} */}
          {/*   <ArrowDropDownIcon /> */}
          {/* </ToggleButton> */}
          {/* <ClusterSelection */}
          {/*   opened={menuOpened === "cluster"} */}
          {/*   setOpened={() => setMenuOpened("cluster")} */}
          {/*   handleClose={handleMenuClose} */}
          {/* /> */}
          <ToggleButton
            id="select-axis-button"
            value="select-axis"
            size="small"
            selected={false}
            onChange={(event) => {
              if (event.currentTarget === anchorEl) {
                setAnchorEl(null);
              } else {
                setAnchorEl(event.currentTarget);
              }
            }}
            sx={{
              textWrap: "nowrap",
            }}
          >
            {/* <Settings /> */}
            {"Axes"}
            <ArrowDropDownIcon />
          </ToggleButton>
          <Tooltip describeChild
            title={COLLISION_ASSESSED_STYLE.title}
          >
            <ToggleButton
              value="collision-assessed"
              size="small"
              selected={showCollisionAssessed}
              aria-pressed={showCollisionAssessed}
              onChange={() => {
                dispatch(
                  batchSlice.actions.setShowCollisionAssessed(!showCollisionAssessed),
                );
              }}
              sx={{ textWrap: "nowrap" }}
            >
              {`Liability attribution${assessedTrialIds.size ? ` (${assessedTrialIds.size})` : ""}`}
            </ToggleButton>
          </Tooltip>
          <Tooltip describeChild title={SINGLE_TRIAL_ANALYSIS_STYLE.title}>
            <ToggleButton
              value="single-trial-analysis"
              size="small"
              selected={showSingleTrialAnalysis}
              aria-pressed={showSingleTrialAnalysis}
              onChange={() => {
                dispatch(batchSlice.actions.setShowSingleTrialAnalysis(!showSingleTrialAnalysis));
              }}
              sx={{ textWrap: "nowrap" }}
            >
              {`Single-trial analysis${singleTrialIds.size ? ` (${singleTrialIds.size})` : ""}`}
            </ToggleButton>
          </Tooltip>
          <AvoidabilityToggle egoName={egoName} />
          {/* <Select */}
          {/*   sx={{ maxHeight: "35px", fontSize: 14 }} */}
          {/*   value={umapIndex} */}
          {/*   size="small" */}
          {/*   onChange={(event) => { */}
          {/*     setUmapIndex(event.target.value as number); */}
          {/*   }} */}
          {/* > */}
          {/*   {mfpca?.umapProjections.map((_, i) => ( */}
          {/*     <MenuItem key={i} value={i}> */}
          {/*       <Typography> */}
          {/*         minDist: {mfpca?.umapProjections[i].parameters.minDist} */}
          {/*       </Typography> */}
          {/*       <Typography> */}
          {/*         nNeighbors: {mfpca?.umapProjections[i].parameters.nNeighbors} */}
          {/*       </Typography> */}
          {/*     </MenuItem> */}
          {/*   ))} */}
          {/* </Select> */}
          {/* <ToggleButton */}
          {/*   id="show-functional-button" */}
          {/*   value="show-functional" */}
          {/*   size="small" */}
          {/*   selected={false} */}
          {/*   onChange={(event) => { */}
          {/*     if (event.currentTarget === anchorEl) { */}
          {/*       setAnchorEl(null); */}
          {/*     } else { */}
          {/*       setAnchorEl(event.currentTarget); */}
          {/*     } */}
          {/*   }} */}
          {/*   sx={{ */}
          {/*     textWrap: "nowrap", */}
          {/*   }} */}
          {/* > */}
          {/*   <LineAxisIcon /> */}
          {/*   {"Functional Curves"} */}
          {/*   <ArrowDropDownIcon /> */}
          {/* </ToggleButton> */}
          {/* <ToggleButton */}
          {/*   value="select-to-filter" */}
          {/*   size="small" */}
          {/*   selected={false} */}
          {/*   onChange={(_event) => { */}
          {/*     dispatch( */}
          {/*       batchSlice.actions.setFilteredTrialIds(selectedTrialIds.value) */}
          {/*     ); */}
          {/*     dispatch( */}
          {/*       batchSlice.actions.setFreeformTrialIds(selectedTrialIds.value) */}
          {/*     ); */}
          {/*     dispatch( */}
          {/*       batchSlice.actions.setSelectedTrialIds({ by: "", value: [] }) */}
          {/*     ); */}
          {/*     dispatch(batchSlice.actions.setSelectedTrialId(null)); */}
          {/*   }} */}
          {/* > */}
          {/*   <FilterTiltShiftIcon /> */}
          {/* </ToggleButton> */}
        </StyledToggleButtonGroup>
      </Stack>

      <Menu
        // hideBackdrop
        anchorEl={anchorEl}
        open={anchorEl?.id === "select-axis-button"}
        onClose={() => {
          setAnchorEl(null);
        }}
        // sx={{ height: 0 }}
      >
        <Stack sx={{ p: 1 }} rowGap={1}>
          {/* <Stack direction="row" justifyContent="flex-end" alignItems="center"> */}
          {/*   <IconButton onClick={() => setAnchorEl(null)}> */}
          {/*     <CloseIcon /> */}
          {/*   </IconButton> */}
          {/* </Stack> */}
          <ToggleButtonGroup
            sx={{ mr: 2 }}
            size="small"
            color="primary"
            value={plotMode}
            defaultValue={plotMode}
            exclusive
            onChange={(_event, value) => {
              setPlotMode(value as PlotMode);

              dispatch(
                interactionSlice.actions.record(
                  panelName +
                    ((value as PlotMode) === "UMAP"
                      ? ".change_to_umap"
                      : ".change_to_mfpca")
                )
              );
            }}
          >
            {plotModes.map((mode) => (
              <ToggleButton value={mode}>{mode}</ToggleButton>
            ))}
          </ToggleButtonGroup>
          {/* <Stack> */}
          {/*   <Button */}
          {/*     onClick={() => { */}
          {/*       if ( */}
          {/*         !trajectoryAnalysis || */}
          {/*         clusteringResult == null || */}
          {/*         mfpca == null */}
          {/*       ) { */}
          {/*         return; */}
          {/*       } */}
          {/*       const scores = mfpca.scores ?? {}; */}
          {/*       if (Object.keys(scores).length === 0) { */}
          {/*         return; */}
          {/*       } */}
          {/*       const filteredScores = Object.entries(scores).filter( */}
          {/*         ([trialId, scores]) => { */}
          {/*           return filteredTrialIds.includes(trialId); */}
          {/*         } */}
          {/*       ); */}
          {/*       const scoresByComponent: { axis: number; fScore: number }[] = */}
          {/*         []; */}
          {/*       const nComponents = Object.values(scores)[0].length; */}
          {/*       for (let j = 0; j < nComponents; j++) { */}
          {/*         // Extract scores for the j-th component across all samples */}
          {/*         const componentScores = filteredScores.map( */}
          {/*           (row) => row[1][j] */}
          {/*         ); */}
          {/*         const labels = filteredScores.map((row) => { */}
          {/*           const trialId = row[0]; */}
          {/*           const trial = trajectoryAnalysis.trials[trialId]; */}
          {/*           if (colorMode === "interaction-cluster") { */}
          {/*             return clusteringResult.data[row[0]].label; */}
          {/*           } else { */}
          {/*             const passed = Number( */}
          {/*               trial.testObjectives?.criticalityMetrics.find( */}
          {/*                 (m) => */}
          {/*                   m.keyPerformanceIndicator.id === */}
          {/*                   selectedSafetyBoundaryMetric?.kpi?.id */}
          {/*               )?.passed */}
          {/*             ); */}
          {/*             return passed.toString(); */}
          {/*           } */}
          {/*         }); */}
          {/*         const fScore = fScoreMultiple(componentScores, labels); */}
          {/*         scoresByComponent.push({ axis: j, fScore }); */}
          {/*       } */}
          {/*       // Sort components by F-score in descending order */}
          {/*       scoresByComponent.sort((a, b) => b.fScore - a.fScore); */}
          {/**/}
          {/*       // Choose the two best components for group separation */}
          {/*       const bestAxes = scoresByComponent */}
          {/*         .slice(0, 2) */}
          {/*         .map((item) => item.axis); */}
          {/*       console.log("Best axes for group separation:", bestAxes); */}
          {/**/}
          {/*       setAxes([`FPC${bestAxes[0]}`, `FPC${bestAxes[1]}`]); */}
          {/*     }} */}
          {/*   > */}
          {/*     Auto Select */}
          {/*   </Button> */}
          {/* </Stack> */}
          <Stack direction="row" flexWrap="wrap" rowGap={2} columnGap={2}>
            {(axes ?? []).map((axis, index) => {
              return (
                <Stack
                  spacing={1}
                  direction="row"
                  alignItems="center"
                  key={index}
                  sx={{ display: plotMode === "UMAP" ? "none" : "flex" }}
                >
                  <Typography fontSize={14} color="text.disabled">{`${
                    index === 0 ? "x" : "y"
                  } axis`}</Typography>
                  <Select
                    sx={{ maxHeight: "35px", fontSize: 14 }}
                    value={axis}
                    size="small"
                    onChange={(event) => {
                      dispatch(
                        interactionSlice.actions.record(
                          panelName + ".change_fpc_axis"
                        )
                      );
                      setAxes((prev) => {
                        if (prev === null) {
                          return prev;
                        }
                        prev = [...prev];
                        prev[index] = event.target.value as string;
                        return prev;
                      });
                    }}
                  >
                    {fpcNames.map((fpcName, i) => (
                      <MenuItem
                        disabled={!nonSelectedAxes.includes(fpcName)}
                        key={i}
                        value={fpcName}
                      >
                        {fpcName}
                      </MenuItem>
                    ))}
                  </Select>
                </Stack>
              );
            })}
          </Stack>
        </Stack>
      </Menu>
    </Box>
  );
}
