"use client";
import chroma from "chroma-js";
import _, { isNaN } from "lodash";
import { polygonArea, polygonHull } from "d3-polygon";
import concaveman from "concaveman";
// import from "point-in-polygon"
import pointInPolygon from "point-in-polygon";

import { PatternLines } from "@visx/pattern";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";

import { AreaClosed, Line, Bar } from "@visx/shape";

import { styled } from "@mui/material/styles";
import { toggleButtonGroupClasses } from "@mui/material/ToggleButtonGroup";
import { useTheme } from "@mui/material/styles";

import {
  Stack,
  Box,
  Typography,
  ToggleButton,
  ToggleButtonGroup,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
import { Group } from "@visx/group";
import { useParentSize } from "@visx/responsive";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAppDispatch, useAppSelector } from "../../../../../redux/hooks";
import { AxisLeft, AxisBottom } from "@visx/axis";
import { scaleLinear } from "@visx/scale";
import { scaleLinear as d3ScaleLinear } from "d3-scale";
import {
  batchSlice,
  ClusterInfo,
  CriticalityMetric,
} from "../../../../../redux/slices/batch";
import {
  ClusteringResult,
  TrajectoryAnalysisResponse,
} from "@/app/_shared/graphql/queries/clustering";
import createScatterplot from "regl-scatterplot";
import { AvoidabilityMarkers, AvoidabilityToggle } from "../../../AvoidabilityHighlights";
import Contour from "../Contour";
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
import { interactionSlice } from "../../../../../redux/slices/interaction";
import { Trial } from "@/app/_shared/graphql/queries/trials";

const StyledToggleButtonGroup = styled(ToggleButtonGroup)(({ theme }) => ({
  flexWrap: "wrap",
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

export const glyphModes = ["pass/fail", "interaction-cluster"] as const;
export type GlyphMode = (typeof glyphModes)[number];

export const colorModes = [
  "criticality change",
  "criticality",
  "pass/fail",
  "interaction-cluster",
] as const;
export type ColorMode = (typeof colorModes)[number];

const margin = {
  top: 16,
  right: 20,
  left: 80,
  bottom: 60,
};

const globalStorage: {
  scaleX: ReturnType<typeof d3ScaleLinear>;
  scaleY: ReturnType<typeof d3ScaleLinear>;
  trialOrder: { [egoName: string]: string[] };
  camera: { distance: number; x: number; y: number } | null;
  mouseOnPanel: string;
  bound: { x: number[]; y: number[] } | null;
  points: { [egoName: string]: number[][] };
  showPoints: Set<string>;
  allEgos: string[];
} = {
  scaleX: d3ScaleLinear().domain([0, 1]),
  scaleY: d3ScaleLinear().domain([0, 1]),
  trialOrder: {},
  camera: null,
  mouseOnPanel: "",
  bound: null,
  points: {},
  showPoints: new Set(),
  allEgos: [],
};
let lastDistance = 1;
let lastTarget = [0, 0];

function DisplayChoices({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Box
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      sx={{ position: "relative", display: "inline-flex", alignSelf: "center" }}
    >
      <ToggleButton value="display" size="small" selected={open} aria-expanded={open} aria-haspopup="true">
        Display
      </ToggleButton>
      {open && (
        <Stack
          role="group"
          aria-label="Display options"
          onMouseDown={(event) => event.stopPropagation()}
          sx={{
            position: "absolute",
            top: "100%",
            left: 0,
            zIndex: 6,
            minWidth: 250,
            p: 0.5,
            gap: 0.5,
            bgcolor: "background.paper",
            border: 1,
            borderColor: "divider",
            borderRadius: 1,
            boxShadow: 3,
            "& .MuiToggleButton-root": { width: "100%", textTransform: "none" },
          }}
        >
          {children}
        </Stack>
      )}
    </Box>
  );
}

export default function Plot({ egoName = "ITRI" }: { egoName?: string }) {
  const panelName = "parameter_space";

  const theme = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // const backgroundImgRef = useRef<HTMLImageElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const axisSvgRef = useRef<SVGSVGElement>(null);
  const axisSvgParentSize = useParentSize({ debounceTime: 150 });
  const svgParentSize = useParentSize({ debounceTime: 150 });
  const dispatch = useAppDispatch();
  const isBaseline = useAppSelector((state) => state.batch.baselineMode);
  const batchTrials = useAppSelector((state) => state.batch.trials);
  const batch = useAppSelector((state) => state.batch.batch);
  const mouseOnPanel = useAppSelector(
    (state) => state.interaction.currentPanel,
  );

  useEffect(() => {
    // globalStorage.allEgos = batch?.egos?.map((e) => e.name) ?? [];
    globalStorage.allEgos = ["ITRI", "ITRILatest"];
  }, [batch]);

  // const resizeObserver = useMemo(() => {
  //   return new ResizeObserver((entries) => {
  //     for (let entry of entries) {
  //       entry.target.dispatchEvent(new Event("resize"));
  //       const { width, height } = entry.contentRect;
  //     }
  //   });
  // }, []);

  // useEffect(() => {
  //   if (!svgParentSize.parentRef.current) {
  //     return;
  //   }
  //   resizeObserver.observe(svgParentSize.parentRef.current);
  //   return () => {
  //     if (!svgParentSize.parentRef.current) {
  //       return;
  //     }
  //     resizeObserver.unobserve(svgParentSize.parentRef.current);
  //   };
  // }, [svgParentSize.parentRef.current, resizeObserver]);

  useEffect(() => {
    globalStorage.mouseOnPanel = mouseOnPanel;
  }, [mouseOnPanel]);

  const interactionRecords = useAppSelector(
    (state) => state.interaction.records,
  );
  const interactionCamera = useAppSelector((state) => state.interaction.camera);
  const trajectoryAnalysisAll = useAppSelector((state) => {
    return state.batch.trajectoryAnalysis;
  });
  const trajectoryAnalysis = useAppSelector((state) => {
    if (state.batch.trajectoryAnalysis == null) {
      return;
    }
    return state.batch.trajectoryAnalysis[egoName];
  });
  const durationMode = useAppSelector((state) => state.batch.durationMode);
  const mfpca = useMemo(() => {
    if (trajectoryAnalysis == null) {
      return;
    }
    return trajectoryAnalysis.mfpca[durationMode];
  }, [trajectoryAnalysis, durationMode]);
  const clusteringResult = useAppSelector((state) =>
    state.batch.selectedClusteringResults != null &&
      egoName in state.batch.selectedClusteringResults
      ? state.batch.selectedClusteringResults[egoName]
      : null,
  );
  const clusterInfo = useAppSelector((state) =>
    state.batch.selectedClusterInfos != null &&
      egoName in state.batch.selectedClusterInfos
      ? state.batch.selectedClusterInfos[egoName]
      : null,
  );
  const metrics = useAppSelector((state) => state.batch.metrics);
  const selectedMetric = useAppSelector((state) => state.batch.selectedMetric);
  const selectedSafetyBoundaryMetric = useAppSelector(
    (state) => state.batch.selectedSafetyBoundaryMetric,
  );
  const filteredTrialIds = useAppSelector(
    (state) => state.batch.filteredTrialIds,
  );
  const selectedTrialIds = useAppSelector(
    (state) => state.batch.selectedTrialIds,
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
  const gridMode = useAppSelector((state) => state.batch.gridMode);

  // useEffect(() => {
  //   if (selectedTrialIds.value.length === 1) {
  //   }
  // }, [selectedTrialIds]);

  const [showLegend, setShowLegend] = useState(true);
  const [showBg, setShowBg] = useState(true);
  const [showGradient, setShowGradient] = useState(gridMode === "gradient");
  const [showPoints, setShowPoints] = useState(true);

  useEffect(() => {
    if (showPoints) {
      globalStorage.showPoints.add(egoName);
    } else {
      globalStorage.showPoints.delete(egoName);
    }
  }, [showPoints]);

  useEffect(() => {
    dispatch(
      batchSlice.actions.setGridMode(showGradient ? "gradient" : "prediction"),
    );
  }, [showGradient]);

  const [showPolygons, setShowPolygons] = useState(false);
  const [pointsDrawn, setPointsDrawn] = useState(false);

  const [metricImages, setMetricImages] = useState<{
    [metricName: string]: {
      [gridMode: string]: HTMLImageElement;
    };
  }>({});

  const [clusterHulls, setClusterHulls] = useState<{
    [label: string]: number[];
  }>({});
  const [clusterFailHulls, setClusterFailHulls] = useState<{
    [label: string]: number[];
  }>({});
  const [glyphMode, setGlyphMode] = useState<GlyphMode>("interaction-cluster");
  const [colorMode, setColorMode] = useState<ColorMode>("interaction-cluster");
  const [gradientDirectionMode, setGradientDirectionMode] = useState(false);
  const [scatterplot, setScatterPlot] = useState<ReturnType<
    typeof createScatterplot
  > | null>(null);
  const livePlotRef = useRef<ReturnType<typeof createScatterplot> | null>(null);
  const ctrlMergeRef = useRef(false);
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
  const filteredTrialIdsRef = useRef(filteredTrialIds);
  filteredTrialIdsRef.current = filteredTrialIds;
  const clusteringResultRef = useRef(clusteringResult);
  clusteringResultRef.current = clusteringResult;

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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey) {
        ctrlMergeRef.current = true;
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      ctrlMergeRef.current = event.ctrlKey || event.metaKey;
    };
    const onWindowBlur = () => {
      ctrlMergeRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, []);

  const [points, setPoints] = useState<number[][]>([]);
  const highlightMarkers = useMemo(() => {
    const order = globalStorage.trialOrder[egoName] ?? [];
    const selected = new Set(selectedTrialIds.value.map(String));
    const markers: Array<{
      index: number;
      role: "medoid" | "boundary" | "param_boundary" | "outlier";
    }> = [];
    const roleEntries = Object.entries(highlightRolesByTrialId);
    if (roleEntries.length === 0) return markers;

    // While Highlight mode is active, always draw role shapes for every
    // highlight-role trial (medoid circle, etc.), even if Ctrl+merge added
    // extra normal selections alongside them.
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
  }, [points, egoName, selectedTrialIds, highlightRolesByTrialId]);
  const assessedMarkerIndices = useMemo(() => {
    if (!showCollisionAssessed || assessedTrialIds.size === 0) return [] as number[];
    const order = globalStorage.trialOrder[egoName] ?? [];
    const indices: number[] = [];
    for (let i = 0; i < order.length; i++) {
      if (assessedTrialIds.has(String(order[i]))) indices.push(i);
    }
    return indices;
  }, [points, egoName, showCollisionAssessed, assessedTrialIds, pointsDrawn]);
  const singleTrialMarkerIndices = useMemo(() => {
    if (!showSingleTrialAnalysis || singleTrialIds.size === 0) return [] as number[];
    const order = globalStorage.trialOrder[egoName] ?? [];
    const indices: number[] = [];
    for (let i = 0; i < order.length; i++) {
      if (singleTrialIds.has(String(order[i]))) indices.push(i);
    }
    return indices;
  }, [points, egoName, showSingleTrialAnalysis, singleTrialIds, pointsDrawn]);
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
  }, [points, egoName, replayerTraceByCluster, replayerTraceTrialId, pointsDrawn]);
  const [scales, setScales] = useState<{
    x: ReturnType<typeof scaleLinear<number>>;
    y: ReturnType<typeof scaleLinear<number>>;
  } | null>(null);
  const [bound, setBound] = useState<{ x: number[]; y: number[] } | null>(null);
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
    if (batch == null) {
      console.log("batch is null");
      return;
    }
    // Prefer saved-analysis ODD bounds when Explore has loaded a save.
    // Paper case studies often use a different range than the lab scenario
    // stub attached to the batch (e.g. StartDelay 11–14 vs scenario 6–14).
    const parameters =
      trajectoryAnalysis?.parameters ?? batch.scenario.parameters;
    if (parameters == null || parameters.length < 2) {
      console.log("parameter is null");
      return;
    }
    const xMin = parameters[0].min ?? 0;
    const xMax = parameters[0].max ?? 1;
    const yMin = parameters[1].min ?? 0;
    const yMax = parameters[1].max ?? 1;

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
    console.log("UPDATE BOUND", {
      source: trajectoryAnalysis?.parameters != null ? "analysis" : "scenario",
      x: [xMin, xMax],
      y: [yMin, yMax],
    });
    setBound({ x: [xMin, xMax], y: [yMin, yMax] });

    globalStorage.scaleX.domain([xMin, xMax]);
    globalStorage.scaleY.domain([yMin, yMax]);
    setIsReady(true);
    // if (globalStorage.scaleX == null) {
    //   globalStorage.scaleX = d3ScaleLinear().domain([xMin, xMax]);
    // }
    // if (globalStorage.scaleY == null) {
    //   globalStorage.scaleY = d3ScaleLinear().domain([yMin, yMax]);
    // }
    // if (globalStorage.bound == null) {
    //   globalStorage.bound = { x: [xMin, xMax], y: [yMin, yMax] };
    // }
  }, [batch, trajectoryAnalysis?.parameters, svgParentSize.width, svgParentSize.height]);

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

  // Keep the scatterplot's data aspect ratio equal to the canvas aspect ratio.
  // regl-scatterplot otherwise forces the data into a centered SQUARE region
  // (letterboxing), so widening/narrowing the panel leaves the points fixed in
  // a square while the axes span the full panel — the points end up on the
  // wrong horizontal position. Syncing aspectRatio = width / height makes the
  // points + background image stretch to fill the panel and stay aligned with
  // the axes. The two parameter axes are independent physical quantities, so
  // stretching each axis to fill is correct here (unlike the distance-preserving
  // projection plot, which is intentionally left square).
  //
  // We measure the canvas element directly (getBoundingClientRect) rather than
  // reusing svgParentSize, because regl-scatterplot computes its own
  // viewAspectRatio from `canvas.getBoundingClientRect()`. If our aspectRatio is
  // taken from a slightly different measurement (svgParentSize is debounced and
  // reports the content-box, which can lag), the X data domain no longer maps
  // exactly onto [xMin, xMax] and the horizontal axis labels drift (e.g. showing
  // ~-0.3..9 instead of 1..8). Reading the same element regl reads keeps them in
  // lockstep.
  useEffect(() => {
    if (scatterplot == null || canvasRef.current == null) {
      return;
    }
    const rect = canvasRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return;
    }
    void safeScatterplotSet({
      aspectRatio: rect.width / rect.height,
    });
  }, [scatterplot, safeScatterplotSet, svgParentSize.width, svgParentSize.height]);

  useEffect(() => {
    if (
      globalStorage.camera != null &&
      scatterplot != null && livePlotRef.current === scatterplot &&
      globalStorage["mouseOnPanel"].split("_")[0] !== egoName
    ) {
      void scatterplot.zoomToLocation(
        [globalStorage.camera.x, globalStorage.camera.y],
        globalStorage.camera.distance,
      ).catch((error) => {
        if (livePlotRef.current === scatterplot) console.error("Scatterplot zoom failed", error);
      });
    }
  }, [globalStorage.camera]);

  useEffect(() => {
    if (
      canvasRef.current == null ||
      globalStorage.scaleX == null ||
      globalStorage.scaleY == null ||
      !isReady
    ) {
      console.log("CREATE SCATTER PLOT RETURN");
      return;
    }

    if (batch == null) {
      console.log("batch is null");
      return;
    }
    const parameters =
      trajectoryAnalysis?.parameters ?? batch.scenario.parameters;
    if (parameters == null || parameters.length < 2) {
      console.log("parameter is null");
      return;
    }
    const xMin = parameters[0].min ?? 0;
    const xMax = parameters[0].max ?? 1;
    const yMin = parameters[1].min ?? 0;
    const yMax = parameters[1].max ?? 1;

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

    let sizeFactor = 6.5;
    let sizes = [1, 1.2, 1.5, 1];
    // let sizes = [0.7, 1.5, 1.5, 0.7];
    // let sizes = [1, 1, 1, 1];
    const plot = createScatterplot({
      canvas: canvasRef.current,

      pointSize: [...sizes, ...sizes].map((v) => v * sizeFactor),
      // pointSize: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      // pointSize: [20, 22, 20, 20, 20, 20, 20, 20, 20],
      // pointSize: [size, size + 2, size, size, size, size, size, size, size],
      pointSizeSelected: sizeFactor * 2.5,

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

      sizeBy: "value2",
      colorBy: "value1",
      opacityBy: "value2",
      opacity: [1.0, 1.0, 1.0, OTHER_CLUSTER_OPACITY, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.0],

      xScale: globalStorage.scaleX as any,
      yScale: globalStorage.scaleY as any,

      backgroundImage: null,
    });

    plot.subscribe("view", ({ xScale, yScale, camera }) => {
      if (xScale == null || yScale == null) {
        return;
      }

      if (globalStorage.mouseOnPanel.includes(egoName)) {
        globalStorage.camera = {
          x: camera.target[0],
          y: camera.target[1],
          // x: -camera.viewCenter[0],
          // y: -camera.viewCenter[1],
          distance: camera.distance[0],
        };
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
      // setScales((prev) => {
      //   if (prev == null) {
      //     return null;
      //   }
      //   const newScales = { ...prev };
      //   newScales.x?.domain([xScale.domain()[0], xScale.domain()[1]]);
      //   newScales.y?.domain([yScale.domain()[1], yScale.domain()[0]]);
      //   return newScales;
      // });

      dispatch(interactionSlice.actions.record(panelName + ".camera"));
    });

    plot.subscribe("select", ({ points }) => {
      const currentSelection = selectedTrialIdsRef.current;
      const isHighlight = currentSelection.by === "highlight";
      const trialOrder = pointOrderRef.current.length
        ? pointOrderRef.current
        : globalStorage.trialOrder[egoName] ?? [];
      const visible = new Set((filteredTrialIdsRef.current ?? []).map(String));
      const reported = points
        .map((index) => trialOrder[index])
        .filter((id): id is string => id != null && id !== "")
        .filter((id) => visible.size === 0 || visible.has(String(id)));

      if (reported.length === 0) return;
      if (ctrlRemovePendingRef.current) {
        ctrlRemovePendingRef.current = false;
        const roleIds = isHighlight ? Object.keys(highlightRolesRef.current) : [];
        let merged = currentSelection.value.map(String);
        for (const id of reported) {
          merged = removeTrialId({ currentIds: merged, trialId: id, lockedRoleIds: roleIds });
        }
        const by = isHighlight ? "highlight" : currentSelection.by || "parameterSpace";
        selectedTrialIdsRef.current = { by, value: merged };
        dispatch(batchSlice.actions.setSelectedTrialIds({ by, value: merged }));
        if (merged.length === 1) dispatch(batchSlice.actions.setSelectedTrialId(merged[0]));
        else if (merged.length === 0) dispatch(batchSlice.actions.setSelectedTrialId(null));
        dispatch(interactionSlice.actions.record(panelName + ".select"));
        paintSelection(merged);
        return;
      }
      if (clickGestureRef.current) return;

      // draw() re-selects and echoes select — ignore if already covered.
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

      // Same set after toggle of a locked role — no-op.
      if (
        merged.length === currentSelection.value.length &&
        merged.every((id) => currentSet.has(id))
      ) {
        return;
      }

      dispatch(
        batchSlice.actions.setSelectedTrialIds({
          by: isHighlight
            ? "highlight"
            : currentSelection.by || "parameterSpace",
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
      // Ignore programmatic deselect from scatterplot.draw(), and the
      // library echo that follows a point click we already handled.
      if (suppressDeselectRef.current || clickGestureRef.current) return;
      dispatch(batchSlice.actions.clearTrialSelection());
      dispatch(interactionSlice.actions.record(panelName + ".deselect"));
    });

    console.log("SET NEW SCATTER PLOT");
    livePlotRef.current = plot;
    suppressDeselectRef.current = false;
    setScatterPlot(plot);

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
    let ctrlHighlightDown: {
      x: number;
      y: number;
      ctrl: boolean;
    } | null = null;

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
          /* point may be filtered out */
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

    // Runs in the capture phase, before the plot turns the click into a lasso.
    const onSelectMouseDown = (event: globalThis.MouseEvent) => {
      const ctrl = event.ctrlKey || event.metaKey;
      // Linux delivers Ctrl+left click as button 2. That gesture still removes.
      if (event.button !== 0 && !(ctrl && event.button === 2)) return;
      ctrlHighlightGestureRef.current = selectedTrialIdsRef.current.by === "highlight";
      ctrlMergeRef.current = ctrl;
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
      const by = isHighlight ? "highlight" : current.by || "parameterSpace";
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
              by: current.by || "parameterSpace",
              value: next,
            }),
          );
        }
        dispatch(interactionSlice.actions.record(panelName + ".select"));
      },
    });

    return () => {
      console.log("plot destoryed");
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
  }, [
    isReady,
    canvasRef.current,
    globalStorage.scaleX,
    globalStorage.scaleY,
    trajectoryAnalysis,
    selectedTrialIds.by,
  ]);

  useEffect(() => {
    if (scatterplot == null || selectedMetric == null) {
      console.log(selectedMetric);
      console.log("COLORCHANGENULLRETURE");
      return;
    }
    console.log(clusterInfo);
    try {
      if (colorMode === "criticality change") {
        const inferno = [
          "#000004",
          "#1b0c41",
          "#4a0c6b",
          "#781c6d",
          "#a52c60",
          "#cf4446",
          "#ed6925",
          "#fb9b06",
          "#f7d13d",
          "#fcffa4",
        ];
        inferno.reverse();
        let color = chroma.scale(inferno).domain([0, 1]);
        const colors = color.colors(20, "hex");
        if (selectedMetric && selectedMetric.kpi.rule === "greaterThan") {
          colors.reverse();
        }
        safeScatterplotSet({
          pointColor: colors,
        });
      } else if (colorMode === "criticality") {
        let color = chroma.scale("OrRd").padding([0.2, 0]).domain([0, 1]);
        const colors = color.colors(20, "hex");
        if (selectedMetric && selectedMetric.kpi.rule === "greaterThan") {
          colors.reverse();
        }
        safeScatterplotSet({
          pointColor: colors,
        });
      } else if (clusterInfo == null || isBaseline) {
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
        // console.log(clusterInfo);
        // let alpha = showPoints ? 1 : 0;
        let alpha = 1;
        const clusterLabels = Object.keys(clusterInfo)
          .filter((key) => key !== "-1")
          .sort((a, b) => Number(a) - Number(b));
        let colors = [
          ...clusterLabels.map((key) =>
            chroma(clusterInfo[key].color).alpha(alpha).rgba(),
          ),
          chroma(theme.palette.error.light).alpha(alpha).rgba(),
          chroma(theme.palette.success.light).alpha(alpha).rgba(),
          chroma(theme.palette.error.light).alpha(alpha).rgba(),
          // chroma(theme.palette.warning.light).rgba(),
        ];
        console.log(colors);
        if (Object.keys(clusterInfo ?? {}).includes("-1")) {
          colors = [chroma(noiseColor).rgba(), ...colors];
        }
        // console.log(clusterInfo);
        // console.log(Object.keys(clusterInfo));
        // console.log(colors);
        safeScatterplotSet({
          pointColor: colors,
        });
      }
    } catch {
      console.error();
    }

    // safeScatterplotSet({
    //   pointColor: [
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //     chroma("black").rgba(),
    //   ],
    // });
  }, [
    clusterInfo,
    scatterplot,
    colorMode,
    selectedMetric,
    isBaseline,
    safeScatterplotSet,
    // showPoints,
  ]);

  const drawPoints = useCallback(
    _.debounce(
      async (
        trajectoryAnalysis: TrajectoryAnalysisResponse | undefined | null,
        trials: Trial[],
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
        showPoints: boolean = true,
        medoidTrialIds: Set<string> = new Set(),
      ) => {
        if (livePlotRef.current !== scatterplot) return;
        console.log("DRAW POINTS PARAMERTER SPACE");

        const newPoints = points;
        const selectedIndices = [];
        const medoidIndices: number[] = [];
        const filteredIndices = [];
        const focusLabels = focusedClusterLabels(clusteringResult?.data, selectedTrialIds.value);
        for (const [i, trial] of trials.entries()) {
          const trialId = String(trial?.id) ?? "";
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
          const label =
            clusteringResult && trialId in (clusteringResult?.data ?? {})
              ? clusteringResult?.data?.[trialId]?.label
              : 0;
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
                selectedSafetyBoundaryMetric?.kpi?.id,
            )?.passed,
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
          if (colorMode == "criticality change" && trajectoryAnalysis != null) {
            let gradients =
              trajectoryAnalysis.metricGradients[
              selectedMetric?.kpi?.name ?? ""
              ];
            let gradient =
              gradients != null && (trialId ?? "") in gradients
                ? gradients[trialId ?? ""]
                : [0, 0];
            let mag = Math.sqrt(
              gradient[0] * gradient[0] + gradient[1] * gradient[1],
            );
            let value =
              (mag - (selectedMetric?.gradMin ?? 0)) /
              ((selectedMetric?.gradMax ?? 1) - (selectedMetric?.gradMin ?? 0));
            newPoints[i][2] = value;
          }
          if (
            colorMode == "criticality" &&
            selectedMetric != null &&
            trial != null
          ) {
            let metricValue = trial.testObjectives?.criticalityMetrics.find(
              (m) => m.keyPerformanceIndicator.id === selectedMetric.kpi?.id,
            )?.value;

            metricValue =
              ((metricValue ?? 0) - (selectedMetric.min ?? 0)) /
              ((selectedMetric.max ?? 0) - (selectedMetric.min ?? 0));

            newPoints[i][2] = metricValue;
          }

          if (focusLabels && !focusLabels.has(String(label))) {
            newPoints[i][3] = OTHER_CLUSTER_OPACITY_INDEX;
          }
          if (!showPoints) {
            newPoints[i][3] = 10;
          }
        }
        try {
          suppressDeselectRef.current = true;
          await scatterplot.draw(points, {
            spatialIndex,
            filter: filteredIndices,
            select: selectedIndices,
          });
          if (livePlotRef.current === scatterplot) setPointsDrawn(true);
        } catch (error) {
          if (livePlotRef.current === scatterplot &&
              !(error instanceof Error && error.message.startsWith("Ignoring draw call"))) {
            console.error("Scatterplot draw failed", error);
          }
        } finally {
          if (livePlotRef.current === scatterplot) suppressDeselectRef.current = false;
        }
      },
      100,
    ),
    [],
  );

  useEffect(() => () => {
    drawPoints.cancel();
  }, [drawPoints, scatterplot]);

  // create and draw points
  useEffect(() => {
    if (scatterplot == null || bound == null) {
      console.log("CREATE NULL RETURN");
      return;
    }
    console.log("Create and draw parameter space");

    let trials = batchTrials[egoName];
    if (trajectoryAnalysis != null) {
      trials = [];
      for (const trialId of Object.keys(mfpca?.scores ?? {})) {
        trials.push(trajectoryAnalysis.trials[trialId]);
      }
    }

    const trialParameterPoints: number[][] = [];
    const points: number[][] = [];
    for (const trial of trials ?? []) {
      const point = trial!.parameters.map((p) => p.value ?? 0);
      trialParameterPoints.push(point);
      points.push([
        ((point[0] - bound.x[0]) / (bound.x[1] - bound.x[0])) * 2 - 1.0,
        ((point[1] - bound.y[0]) / (bound.y[1] - bound.y[0])) * 2 - 1.0,
        0,
        0,
      ]);
    }
    const plottedOrder = (trials ?? []).map((t) => String(t?.id) ?? "unknown");
    globalStorage.trialOrder[egoName] = plottedOrder;
    pointOrderRef.current = plottedOrder;

    drawPoints(
      trajectoryAnalysis,
      trials ?? [],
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
      true,
      medoidTrialIds,
    );

    globalStorage.points[egoName] = points;
    setPoints(points);

    if (scatterplot == null || Object.keys(globalStorage.points).length < 1) {
      return;
    }

    scatterplot.subscribe("lassoEnd", ({ coordinates }) => {
      if (clickGestureRef.current) return;
      const currentSelection = selectedTrialIdsRef.current;
      const isHighlight = currentSelection.by === "highlight";

      if (!trajectoryAnalysisAll || !trajectoryAnalysis) {
        return;
      }

      let coords = coordinates as any;

      const visible = new Set((filteredTrialIdsRef.current ?? []).map(String));
      const addedSelected: string[] = [];

      for (const ego of Object.keys(globalStorage.points)) {
        let trials = batchTrials[ego];
        if (trajectoryAnalysis != null && trajectoryAnalysisAll != null) {
          trials = [];
          for (const trialId of Object.keys(
            trajectoryAnalysisAll[ego].mfpca[durationMode]?.scores ?? {},
          )) {
            trials.push(trajectoryAnalysisAll[ego].trials[trialId]);
          }
        }

        for (const [i, point] of globalStorage.points[ego].entries()) {
          const isPointInPolygon = pointInPolygon([point[0], point[1]], coords);
          if (isPointInPolygon) {
            // @ts-ignore
            const trialId = String(trials[i].id ?? "unknown");
            if (visible.size > 0 && !visible.has(trialId)) continue;
            addedSelected.push(trialId);
          }
        }
      }

      // Empty lasso (often fired on plain click) — ignore; deselect handles clear.
      if (addedSelected.length === 0) {
        return;
      }

      const roleIds = isHighlight
        ? Object.keys(highlightRolesRef.current)
        : [];
      const merged = addTrialIds({
        currentIds: currentSelection.value,
        reportedIds: addedSelected,
        lockedRoleIds: roleIds,
      });
      dispatch(
        batchSlice.actions.setSelectedTrialIds({
          by: isHighlight
            ? "highlight"
            : currentSelection.by || "parameter_space",
          value: merged,
        }),
      );
    });
  }, [scatterplot, bound, selectedTrialIds.by]);

  // update points
  useEffect(() => {
    if (scatterplot == null || livePlotRef.current !== scatterplot || points.length === 0) {
      return;
    }
    console.log("UPDATE PARAM");
    let trials = batchTrials[egoName];
    if (trajectoryAnalysis != null) {
      trials = [];
      for (const trialId of Object.keys(mfpca?.scores ?? {})) {
        trials.push(trajectoryAnalysis.trials[trialId]);
      }
    }
    setPoints((prev) => {
      const newPoints = [...prev];

      try {
        drawPoints(
          trajectoryAnalysis,
          trials ?? [],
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
          showPoints,
          medoidTrialIds,
        );
      } catch {
        // Scatterplot may already be destroyed during dock remount / StrictMode.
        return prev;
      }

      globalStorage.points[egoName] = newPoints;
      return newPoints;
    });
  }, [
    batchTrials,
    filteredTrialIds,
    clusterInfo,
    colorMode,
    selectedTrialIds,
    showPoints,
    medoidTrialIds,
  ]);

  useEffect(() => {
    if (scatterplot == null || selectedMetric == null) {
      return;
    }
    try {
      const names = [
        selectedMetric.kpi.name,
        selectedSafetyBoundaryMetric?.kpi?.name,
      ];
      let src: string | null = null;
      if (showBg) {
        for (const name of names) {
          const image = name ? metricImages[name]?.[gridMode] : null;
          if (image) {
            src = image.src;
            break;
          }
        }
      }
      if (src || !showBg || Object.keys(metricImages).length > 0) {
        safeScatterplotSet({ backgroundImage: src });
      }
    } catch {
      // Instance already destroyed.
    }
  }, [
    scatterplot,
    showBg,
    metricImages,
    selectedMetric,
    selectedSafetyBoundaryMetric,
    gridMode,
    safeScatterplotSet,
  ]);

  return (
    <Box
      component="div"
      sx={{
        width: "100%",
        height: "100%",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
      onMouseEnter={() => {
        dispatch(
          interactionSlice.actions.setCurrentPanel(egoName + "_parameterSpace"),
        );
        if (!trajectoryAnalysis) {
          return;
        }
        dispatch(interactionSlice.actions.record(panelName + ".mouse_in"));
      }}
      onMouseLeave={() => {
        dispatch(interactionSlice.actions.setCurrentPanel(""));
        if (!trajectoryAnalysis) {
          return;
        }
        dispatch(interactionSlice.actions.record(panelName + ".mouse_leave"));
      }}
    >
      <Box sx={{ flex: 1, minHeight: 0, position: "relative" }}>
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
            textWrap: "nowrap",
          }}
        >
          {`OncomingStartDelay [s]`}
          {/* {`${ */}
          {/*   batch?.scenario?.parameters */}
          {/*     ? batch?.scenario?.parameters[0].name + */}
          {/*       ` [${batch?.scenario?.parameters[0].unit}]` */}
          {/*     : "x" */}
          {/* }`} */}
        </Typography>
        <Typography
          sx={{
            fontSize: 18,
            position: "absolute",
            left: 1.5,
            top: margin.top,
            writingMode: "vertical-rl",
            transform: "rotate(180deg)",
            textWrap: "nowrap",
          }}
        >
          {`OncomingSpeed [m/s]`}
          {/* {`${ */}
          {/*   batch?.scenario?.parameters */}
          {/*     ? batch?.scenario.parameters[1].name + */}
          {/*       ` [${ */}
          {/*         batch?.scenario.parameters[1].unit === "kph" || */}
          {/*         batch?.scenario.parameters[1].unit === "seconds" */}
          {/*           ? "m/s" */}
          {/*           : batch?.scenario.parameters[1].unit */}
          {/*       }]` */}
          {/*     : "y" */}
          {/* }`} */}
        </Typography>

        <svg
          ref={axisSvgRef}
          width={axisSvgParentSize.width}
          height={axisSvgParentSize.height}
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
        <svg
          style={{ position: "absolute" }}
          ref={svgRef}
          width={svgParentSize.width}
          height={svgParentSize.height}
          pointerEvents="none"
        >
          <Group>
            {!pointsDrawn
              ? null
              : Object.entries(clusterHulls)
                .sort((a, b) => {
                  let aPoints: [number, number][] = [];
                  for (const pointIdx of a[1]) {
                    try {
                      const point = scatterplot?.getScreenPosition(pointIdx);
                      if (point) {
                        aPoints.push(point);
                      }
                    } catch (error) {
                      // console.error(error);
                    }
                  }
                  let bPoints: [number, number][] = [];
                  for (const pointIdx of b[1]) {
                    try {
                      const point = scatterplot?.getScreenPosition(pointIdx);
                      if (point) {
                        bPoints.push(point);
                      }
                    } catch (error) {
                      // console.error(error);
                    }
                  }
                  const aArea = polygonArea(aPoints);
                  const bArea = polygonArea(bPoints);
                  return aArea - bArea;
                })
                .map(([label, hull]) => {
                  if (label == "-1") {
                    return null;
                  }
                  let points: [number, number][] = [];
                  let pointsStr = "";
                  for (const pointIdx of hull) {
                    try {
                      const point = scatterplot?.getScreenPosition(pointIdx);
                      if (point) {
                        pointsStr += `${point[0]},${point[1]} `;
                        points.push(point);
                      }
                    } catch (error) {
                      // console.error(error);
                      // console.log(pointIdx);
                    }
                  }
                  // points = points.slice(0, -1);
                  pointsStr.trim();
                  let color = "black";
                  if (clusterInfo && clusterInfo[label]) {
                    color = clusterInfo[label].color;
                  }

                  let failHull = clusterFailHulls[label];
                  let failPoints: [number, number][] = [];
                  if (failHull) {
                    for (const pointIdx of failHull) {
                      try {
                        const point =
                          scatterplot?.getScreenPosition(pointIdx);
                        if (point) {
                          failPoints.push(point);
                        }
                      } catch (error) {
                        // console.error(error);
                        // console.log(pointIdx);
                      }
                    }
                  }
                  return (
                    <Box key={label}>
                      <PatternLines
                        id={`lines-${label}`}
                        height={7}
                        width={7}
                        stroke={color}
                        strokeWidth={1}
                        orientation={["diagonal"]}
                      />
                      <polygon
                        style={{ display: showPolygons ? "inherit" : "none" }}
                        points={pointsStr}
                        fill={color}
                        fillOpacity={0.3}
                        stroke={color}
                        strokeWidth={3}
                      />
                      <AreaClosed
                        style={{ display: showPolygons ? "inherit" : "none" }}
                        data={failPoints}
                        x={(p) => p[0]}
                        y={(p) => p[1]}
                        fill={`url(#lines-${label})`}
                        yScale={scaleLinear()}
                      />
                    </Box>
                  );
                })}
              {!pointsDrawn || highlightMarkers.length === 0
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
              {pointsDrawn &&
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
              {pointsDrawn &&
                singleTrialMarkerIndices.map((markerIndex) => {
                  try {
                    const point = scatterplot?.getScreenPosition(markerIndex);
                    if (!point) return null;
                    const [cx, cy] = point;
                    const radius = SINGLE_TRIAL_ANALYSIS_STYLE.radius;
                    return (
                      <circle
                        key={`single-trial-${markerIndex}`}
                        cx={cx}
                        cy={cy}
                        r={radius}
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
              {pointsDrawn && showPoints && (
                <AvoidabilityMarkers egoName={egoName} order={globalStorage.trialOrder[egoName] ?? []}
                  filteredTrialIds={filteredTrialIds} scatterplot={scatterplot} />
              )}
              {pointsDrawn &&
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
          </Group>
        </svg>

        <canvas ref={canvasRef} aria-label="Parameter space plot" />
      </Box>

      <Contour key={`${egoName}-bg`} setMetricImages={setMetricImages} egoName={egoName} />
      </Box>

      <Stack
        direction="row"
        sx={{
          order: -1,
          position: "relative",
          flexShrink: 0,
          flexWrap: "wrap",
          overflow: "visible",
          width: "100%",
          zIndex: 2,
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
                  if (colorMode !== option) {
                    dispatch(
                      interactionSlice.actions.record(
                        panelName + ".change_points_color",
                      ),
                    );
                  }
                  handleMenuClose();
                  setColorMode(option);
                }}
              >
                {option}
              </MenuItem>
            );
          })}
        </Menu>

        <StyledToggleButtonGroup>
          <ToggleButton
            value="colormode"
            size="small"
            selected={false}
            onChange={(event) => {
              handleMenuAnchorClick(event);
              setMenuOpened("color");
            }}
            sx={{
              textWrap: "nowrap",
            }}
          >
            {/* {"Criticality Metric"} */}
            {"Point Color"}
            <ArrowDropDownIcon />
          </ToggleButton>
        </StyledToggleButtonGroup>
          <DisplayChoices>
            <ToggleButton
              value="showing-gradient"
              size="small"
              selected={showGradient}
              onChange={() => {
                dispatch(
                  interactionSlice.actions.record(
                    panelName +
                    (showGradient
                      ? ".toggleMetricBg"
                      : ".toggleMetricChangeBg"),
                  ),
                );
                setShowGradient((prev) => !prev);
              }}
              sx={{ textWrap: "nowrap", justifyContent: "flex-start" }}
            >
              {`${!showGradient ? "BG: Risk Change" : "BG: Risk Value"}`}
            </ToggleButton>
            <ToggleButton
              value="showing-bg"
              size="small"
              selected={showBg}
              onChange={() => {
                dispatch(
                  interactionSlice.actions.record(
                    panelName + (showBg ? ".hideBg" : "showBg"),
                  ),
                );
                setShowBg((prev) => !prev);
              }}
              sx={{ textWrap: "nowrap", justifyContent: "flex-start" }}
            >
              {`${!showBg ? "Show" : "Hide"} BG`}
            </ToggleButton>
            <ToggleButton
              value="showing-points"
              size="small"
              selected={showPoints}
              onChange={() => {
                dispatch(
                  interactionSlice.actions.record(
                    panelName + (showPoints ? ".hidePoints" : ".showPoints"),
                  ),
                );
                setShowPoints((prev) => !prev);
              }}
              sx={{ textWrap: "nowrap", justifyContent: "flex-start" }}
            >
              {`${!showPoints ? "Show" : "Hide"} FG`}
            </ToggleButton>
            <Tooltip describeChild placement="right" disableInteractive title={COLLISION_ASSESSED_STYLE.title}>
              <ToggleButton
                value="collision-assessed"
                size="small"
                selected={showCollisionAssessed}
                aria-pressed={showCollisionAssessed}
                onChange={() => {
                  dispatch(batchSlice.actions.setShowCollisionAssessed(!showCollisionAssessed));
                }}
                sx={{ textWrap: "nowrap", justifyContent: "flex-start" }}
              >
                {`Liability attribution${assessedTrialIds.size ? ` (${assessedTrialIds.size})` : ""}`}
              </ToggleButton>
            </Tooltip>
            <Tooltip describeChild placement="right" disableInteractive title={SINGLE_TRIAL_ANALYSIS_STYLE.title}>
              <ToggleButton
                value="single-trial-analysis"
                size="small"
                selected={showSingleTrialAnalysis}
                aria-pressed={showSingleTrialAnalysis}
                onChange={() => {
                  dispatch(batchSlice.actions.setShowSingleTrialAnalysis(!showSingleTrialAnalysis));
                }}
                sx={{ textWrap: "nowrap", justifyContent: "flex-start" }}
              >
                {`Single-trial analysis${singleTrialIds.size ? ` (${singleTrialIds.size})` : ""}`}
              </ToggleButton>
            </Tooltip>
            <AvoidabilityToggle egoName={egoName} />
          </DisplayChoices>
          {/* <ToggleButton */}
          {/*   value="showing-polygons" */}
          {/*   size="small" */}
          {/*   selected={showPolygons} */}
          {/*   onChange={(event) => { */}
          {/*     setShowPolygons((prev) => !prev); */}
          {/*   }} */}
          {/* > */}
          {/*   <PentagonIcon /> */}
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
          {/* <ToggleButton */}
          {/*   value="clear-filter" */}
          {/*   size="small" */}
          {/*   onClick={(event) => { */}
          {/*     if (filteredTrialIds.length > 0) { */}
          {/*       dispatch(batchSlice.actions.setFilteredTrialIds([])); */}
          {/*     } */}
          {/*     dispatch(batchSlice.actions.setFreeformTrialIds([])); */}
          {/*   }} */}
          {/* > */}
          {/*   <ClearIcon /> */}
          {/* </ToggleButton> */}
      </Stack>
    </Box>
  );
}
