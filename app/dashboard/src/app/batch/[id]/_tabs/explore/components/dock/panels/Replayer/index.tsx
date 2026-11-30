"use client";

import TrialAssessment from "@/app/batch/[id]/_components/TrialAssessment";
import type { SelectedAnalysis } from "@/app/api/trial-assessment/selectedAnalysis";
import { useChatUi, type ReplayerPrompt } from "../../chatContext";
import { CASE_STUDY_3, verifiedCaseStudyMotion } from "@/app/_shared/utils/savedAnalysisArchive";
import chroma from "chroma-js";
import { SVGScene } from "@pixi-essentials/svg";
import {
  Application,
  Assets,
  Graphics,
  Ticker,
  Texture,
  Sprite,
  Container,
  Rectangle,
  Text,
  PI_2,
} from "pixi.js";
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Slider,
  Stack,
  Typography,
  ListSubheader,
  Menu,
  MenuItem,
  Tooltip,
  useTheme,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import { PlayArrow, Pause, ArrowDropDown } from "@mui/icons-material";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  MouseEvent,
  ReactNode,
  useCallback,
} from "react";
import { Viewport } from "pixi-viewport";
import { useParams } from "next/navigation";
import { toast } from "react-toastify";
import {
  TrajectoryResponseData,
  Trial,
  getTrajectories,
  getTrajectoryFromTrial,
} from "@/app/_shared/graphql/queries/trials";
import { useAppDispatch, useAppSelector } from "../../../../redux/hooks";
import { store } from "../../../../redux/store";
import {
  viewerModes,
  batchSlice,
  ClusterInfo,
} from "../../../../redux/slices/batch";
import { sum } from "d3";
import JSZip from "jszip";
import axios from "axios";

/** Payload file URLs go through the dashboard proxy. A direct browser fetch is blocked by CORS or a LAN-only host, so the analysis zip loads and the motion zip does not. */
function payloadFileUrl(url: string): string {
  if (!url || url.startsWith("/") || url.startsWith("blob:")) return url;
  try {
    const payloadHost = new URL(
      process.env.NEXT_PUBLIC_PAYLOAD_API_ADDRESS ?? "",
    ).host;
    if (payloadHost && new URL(url).host === payloadHost) {
      return `/api/payload-file?url=${encodeURIComponent(url)}`;
    }
  } catch {
    /* keep the original url */
  }
  return url;
}
import { interactionSlice } from "../../../../redux/slices/interaction";
import { ClusteringResult } from "@/app/_shared/graphql/queries/clustering";
import EgoTimelineBox from "@/app/_shared/components/EgoTimelineBox";
import {
  getTimedEvents,
  sampleEgoKinematicsAtTime,
} from "@/app/_shared/utils/egoTimeline";
import {
  contrastTimelineToSummary,
  listReplayerClusterCaptions,
  resolveReplayerClusterCaption,
} from "@/app/_shared/utils/replayerCaption";
import { resolveReplayerFocusTrial } from "@/app/_shared/utils/replayerFocusTrial";
import { advanceReplayClock, clearReplayerTime, recordDrawnReplayFrame, recordReplayerActor, recordReplayerTime, type ReplayClock } from "@/app/_shared/utils/replayerClock";

type ReplayerAnnotation = {
  id: string;
  actor: { track_id: number | string; name: string; role: string };
  verb: string;
  short_label: string;
  start_time: number;
  end_time: number;
  evidence: { status: string; source: string; method: string; action: string };
  measurements: { key: string; value: number; unit: string; status: string }[];
};

type AnnotationDocument = {
  schema_version: string; trial_id: string; annotations: ReplayerAnnotation[];
  evidenceUrl: string;
  run: string;
  capability?: { verdict?: string; detection?: string };
  visibility?: string;
};

const EVENT_CONTEXT_SECONDS = 1.8;
const ACTION_TRANSITION_SECONDS = 0.65;

function compactMetrics(annotation: ReplayerAnnotation): string {
  const read = (key: string) => annotation.measurements.find((item) => item.key === key);
  const start = read("start_speed"), end = read("target_speed"), acceleration = read("acceleration");
  if (start && end) {
    return `${start.value.toFixed(1)} → ${end.value.toFixed(1)} ${end.unit}` +
      (acceleration ? ` · ${acceleration.value.toFixed(2)} ${acceleration.unit}` : "");
  }
  return [
    ["min_clearance_m", "Clearance"], ["min_distance_m", "Min. distance"],
    ["min_ttc_s", "TTC"], ["heading_change_deg", "Heading change"],
  ].flatMap(([key, label]) => {
    const metric = read(key);
    return metric ? [`${label} ${metric.value} ${metric.unit}`] : [];
  }).slice(0, 2).join(" · ");
}

const clusteringDuration = 5;
const afterClusteringDuration = 3;
const PARAMETER_PAIR_MARKER_COLORS = [
  "#d81b60",
  "#00897b",
  "#6a1b9a",
  "#ef6c00",
  "#1565c0",
  "#558b2f",
];


const globalStorage = {
  ITRI: {
    trialIdForS: "none",
  },
  ITRILatest: {
    trialIdForS: "none",
  },
};

const panelName = "replayer";

const Replayer = () => {
  const theme = useTheme();
  const dispatch = useAppDispatch();
  const routeParams = useParams();
  const batchId = Array.isArray(routeParams?.id)
    ? routeParams?.id[0]
    : routeParams?.id;
  const containerRef = useRef<HTMLDivElement>(null);
  const mainCanvasContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playback = useRef<ReplayClock>({ seconds: 0, revision: -1, frameMs: 0, playing: false });
  const sTypographyRef = useRef<HTMLDivElement>(null);

  const egos = useAppSelector((state) => state.batch.egos);
  const viewerMode = useAppSelector((state) => state.batch.viewerMode);
  const batchTrials = useAppSelector((state) => {
    let result: Trial[] = [];
    for (const egoTrials of Object.values(state.batch.trials)) {
      result = [...result, ...egoTrials];
    }
    return result;
  });
  const showFullTimeline = useAppSelector(
    (state) => state.batch.showFullHeatmap,
  );
  const selectedMetric = useAppSelector((state) => state.batch.selectedMetric);
  const selectedBoundaryMetric = useAppSelector(
    (state) => state.batch.selectedSafetyBoundaryMetric,
  );
  const trajectoryAnalysis = useAppSelector(
    (state) => state.batch.trajectoryAnalysis,
  );
  const chat = useChatUi();
  const [askMenu, setAskMenu] = useState<{ left: number; top: number; prompt: ReplayerPrompt } | null>(null);
  const [motionCoverage, setMotionCoverage] = useState<string[]>([]);
  const [motionLoading, setMotionLoading] = useState(false);
  const [showConditional, setShowConditional] = useState(false);
  const [attributionWidth, setAttributionWidth] = useState(340);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setAttributionWidth(el.clientWidth >= 1100 ? 400 : 340);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const timeOrS = useAppSelector((state) => state.batch.timeOrS);
  const durationMode = useAppSelector((state) => state.batch.durationMode);
  const savedTrials = useMemo(() => {
    if (!trajectoryAnalysis) {
      return [];
    }
    let result: Trial[] = [];
    for (const egoName of Object.keys(trajectoryAnalysis)) {
      let mfpca = trajectoryAnalysis[egoName].mfpca[durationMode];
      let trials: Trial[] = [];
      for (const trialId of Object.keys(mfpca?.scores ?? {})) {
        trials.push(trajectoryAnalysis[egoName].trials[trialId]);
      }
      result = [...result, ...trials];
    }
    return result;
  }, [trajectoryAnalysis]);
  const mfpca = useMemo(() => {
    if (trajectoryAnalysis == null) {
      return null;
    }
    const result: any = {};
    for (const egoName of Object.keys(trajectoryAnalysis ?? {})) {
      result[egoName] = trajectoryAnalysis[egoName].mfpca[durationMode];
    }
    return result;
  }, [trajectoryAnalysis, durationMode]);
  const filteredTrialIds = useAppSelector(
    (state) => state.batch.filteredTrialIds,
  );
  const selectedTrialId = useAppSelector(
    (state) => state.batch.selectedTrialId,
  );
  const selectedTrialIds = useAppSelector(
    (state) => state.batch.selectedTrialIds,
  );
  const comparisonTrialId = selectedTrialIds.value.length === 1 ? String(selectedTrialIds.value[0]) : null;
  const replayerTraceTrialId = useAppSelector(
    (state) => state.batch.replayerTraceTrialId,
  );
  const replayerTraceByCluster = useAppSelector(
    (state) => state.batch.replayerTraceByCluster,
  );
  const [containerAspect, setContainerAspect] = useState(1);

  const [sliderSRatio, setSliderSRatio] = useState(0);
  const [loading, setLoading] = useState(true);
  const [viewerData, setViewerData] = useState<{
    [egoName: string]: {
      [name: string]: {
        agentsData: {
          [trialId: string]: {
            [name: string]: {
              // shapeSymbol: Graphics;
              graphics: Graphics | Sprite;
              sprite?: Sprite;
              getPositionAtTime: (
                t: number,
              ) => ReturnType<typeof getPositionAtTime>;
              getPositionAtS: (
                sRatio: number,
              ) => ReturnType<typeof getPositionAtS>;
            };
          };
        };
        tick: (ticker: Ticker) => void;
        shapes: Container;
      };
    };
  } | null>(null);


  const clusterInfo = useAppSelector(
    (state) => state.batch.selectedClusterInfos,
  );
  const clusteringResult = useAppSelector(
    (state) => state.batch.selectedClusteringResults,
  );
  const clusterAnalysisByEgo = useAppSelector(
    (state) => state.batch.clusterAnalysisByEgo,
  );
  const highlightRolesByTrialId = useAppSelector(
    (state) => state.batch.highlightRolesByTrialId,
  );

  const cameraFocusRef = useRef({
    replayerTraceTrialId: null as string | null,
    replayerTraceByCluster: {} as Record<string, string>,
    selectedTrialIds: { by: "", value: [] as string[] },
    highlightRolesByTrialId: {} as typeof highlightRolesByTrialId,
    clusterAnalysisByEgo: null as typeof clusterAnalysisByEgo,
  });
  cameraFocusRef.current = {
    replayerTraceTrialId,
    replayerTraceByCluster,
    selectedTrialIds,
    highlightRolesByTrialId,
    clusterAnalysisByEgo,
  };

  const clipTimeManualOverride = useAppSelector(
    (state) => state.batch.clipTimeManualOverride,
  );
  const seekRevision = useAppSelector((state) => state.batch.clipSeekRevision);
  const clipTimePaused = useAppSelector((state) => state.batch.clipPaused);
  // const isBaseline = useAppSelector((state) => state.batch.baselineMode);

  const metricColorscale = useMemo(() => {
    if (selectedMetric && selectedMetric.kpi.rule === "lessThan") {
      return chroma.scale("OrRd").padding([0.2, 0]).domain([0, 1]);
    }
    return chroma.scale("OrRd").padding([0.2, 0]).domain([1, 0]);
  }, [selectedMetric, trajectoryAnalysis]);

  const [showLegend, setShowLegend] = useState(true);
  const [splitMode, setSplitMode] = useState(true);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [menuOpened, setMenuOpened] = useState<string | null>(null);
  const handleMenuAnchorClick = (event: MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };
  const handleMenuClose = () => {
    setAnchorEl(null);
    setMenuOpened(null);
  };

  const [metricMedian, setMetricMedian] = useState<null | number>(null);
  const [criticalityViewAverage, setCriticalityViewAverage] = useState<{
    [name: string]: number;
  } | null>(null);

  const [displayTimeSec, setDisplayTimeSec] = useState(clipTimeManualOverride ?? 0);
  const currentPlayhead = useCallback(() => {
    const batch = store.getState().batch;
    return playback.current.revision === batch.clipSeekRevision
      ? playback.current.seconds : batch.clipTimeManualOverride ?? 0;
  }, []);
  const captureReplayPrompt = (egoName?: string): ReplayerPrompt | null => batchId ? {
    batchId,
    egoName,
    sourceRevision: store.getState().batch.replaySourceRevision,
    seconds: timeOrS === "time" ? currentPlayhead() : null,
  } : null;
  const seekTo = (seconds: number) => {
    dispatch(batchSlice.actions.setClipPaused(true));
    dispatch(batchSlice.actions.setClipTimeManualOverride(seconds));
    if (batchId) recordReplayerTime(batchId, seconds);
    setDisplayTimeSec(seconds);
  };
  const [motiveOpen, setMotiveOpen] = useState<{
    key: string;
    title: string;
    text: string;
  } | null>(null);
  /** Per cluster-frame LLM caption choice (`ego:label` → optionId). Independent across frames. */
  const [captionChoiceByPanel, setCaptionChoiceByPanel] = useState<
    Record<string, string>
  >({});
  const [captionMenu, setCaptionMenu] = useState<{
    panelKey: string;
    egoName: string;
    clusterLabel: string;
    anchor: HTMLElement;
  } | null>(null);
  const [annotationsByPanel, setAnnotationsByPanel] = useState<
    Record<string, AnnotationDocument>
  >({});
  const [annotationsByTrial, setAnnotationsByTrial] = useState<Record<string, AnnotationDocument>>({});
  const [trialTimelines, setTrialTimelines] = useState<Record<string, SelectedAnalysis["markers"]>>({});
  const [timelineEnabled, setTimelineEnabled] = useState<Record<string, boolean>>({});
  const [timelineMenu, setTimelineMenu] = useState<HTMLElement | null>(null);
  const [selectedAnnotation, setSelectedAnnotation] = useState<
    (ReplayerAnnotation & Pick<AnnotationDocument, "evidenceUrl" | "capability" | "visibility">) | null
  >(null);
  const [showActorCards, setShowActorCards] = useState(true);
  useEffect(() => () => { if (batchId) clearReplayerTime(batchId); }, [batchId]);
  useEffect(() => {
    if (batchId) clearReplayerTime(batchId);
    setAskMenu(null);
    setSelectedAnnotation(null);
  }, [batchId, trajectoryAnalysis]);
  const [showClusterSummary, setShowClusterSummary] = useState(false);
  const [actorCardSide, setActorCardSide] = useState<"auto" | "left" | "right">("auto");
  const annotationLayersRef = useRef<Record<string, Container>>({});
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateAspect = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerAspect(rect.width / rect.height);
      }
    };
    updateAspect();
    const observer = new ResizeObserver(updateAspect);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const captionTrialClusterLabel = useCallback(
    (egoName: string, trialId: string) => {
      const result = clusteringResult?.[egoName] ?? null;
      const label = result?.data?.[trialId]?.label;
      if (label == null) {
        const alt =
          result?.data?.[String(Number(trialId))]?.label ??
          result?.data?.[String(trialId)]?.label;
        return alt != null ? String(alt) : null;
      }
      return String(label);
    },
    [clusteringResult],
  );

  const listClusterCaptions = useCallback(
    (egoName: string, clusterLabel: string) => {
      if (selectedTrialIds.value.length === 0) return [];
      const ctx = clusterAnalysisByEgo?.[egoName] ?? null;
      return listReplayerClusterCaptions({
        clusterLabel,
        ctx,
        selectedTrialIds,
        highlightRolesByTrialId,
        trialClusterLabel: (trialId: string) =>
          captionTrialClusterLabel(egoName, trialId),
      });
    },
    [
      clusterAnalysisByEgo,
      selectedTrialIds,
      highlightRolesByTrialId,
      captionTrialClusterLabel,
    ],
  );

  const getClusterCaption = useCallback(
    (egoName: string, clusterLabel: string) => {
      if (selectedTrialIds.value.length === 0) return null;

      const ctx = clusterAnalysisByEgo?.[egoName] ?? null;
      const panelKey = `${egoName}:${clusterLabel}`;

      return resolveReplayerClusterCaption({
        clusterLabel,
        ctx,
        selectedTrialIds,
        highlightRolesByTrialId,
        trialClusterLabel: (trialId: string) =>
          captionTrialClusterLabel(egoName, trialId),
        preferredOptionId: captionChoiceByPanel[panelKey] ?? null,
      });
    },
    [
      clusterAnalysisByEgo,
      selectedTrialIds,
      highlightRolesByTrialId,
      captionTrialClusterLabel,
      captionChoiceByPanel,
    ],
  );

  const firstActiveCaption = useMemo(() => {
    for (const egoName of egos) {
      const ctx = clusterAnalysisByEgo?.[egoName];
      const labels = ctx?.hasAnalysis
        ? Object.keys(ctx.interpretations)
        : Object.keys(clusterInfo?.[egoName] ?? {});
      for (const label of labels) {
        const caption = getClusterCaption(egoName, label);
        if (caption) return { ...caption, egoName };
      }
      // Fallback: still try visible cluster windows from clustering result.
      if (labels.length === 0 && clusteringResult?.[egoName]?.data) {
        const seen = new Set<string>();
        for (const trialId of Object.keys(clusteringResult[egoName].data)) {
          const lab = String(
            clusteringResult[egoName].data[trialId]?.label ?? "",
          );
          if (!lab || seen.has(lab)) continue;
          seen.add(lab);
          const caption = getClusterCaption(egoName, lab);
          if (caption) return { ...caption, egoName };
        }
      }
    }
    return null;
  }, [
    egos,
    clusterAnalysisByEgo,
    clusterInfo,
    clusteringResult,
    getClusterCaption,
  ]);

  // Phase B annotations are generated from action.yaml by the Analyzer. Fetching
  // is read-only; a missing artifact simply yields no labels rather than a caption.
  useEffect(() => {
    if (batchId == null) return undefined;
    const controller = new AbortController();
    setAnnotationsByPanel({});
    const load = async () => {
      const byPanel: Record<string, AnnotationDocument> = {};
      const byTrial: Record<string, AnnotationDocument> = {};
      const requests: { egoName: string; label: string; trial: string }[] = [];
      for (const [egoName, rawContext] of Object.entries(clusterAnalysisByEgo ?? {})) {
        const folder = typeof rawContext?.folder === "string" ? rawContext.folder : null;
        if (!folder) continue;
        for (const [label, trial] of Object.entries(rawContext?.medoids ?? {})) {
          requests.push({ egoName, label, trial: String(trial) });
        }
        const data = clusteringResult?.[egoName]?.data;
        for (const trialId of selectedTrialIds.value.map(String)) {
          if (requests.some((item) => item.egoName === egoName && item.trial === trialId)) continue;
          const row = data?.[trialId] ?? data?.[Number(trialId)];
          const label = row?.label;
          if (label === undefined || label === null || String(label) === "-1") continue;
          requests.push({ egoName, label: String(label), trial: trialId });
        }
      }
      for (const request of requests) {
        const folder = clusterAnalysisByEgo?.[request.egoName]?.folder;
        if (typeof folder !== "string") continue;
        try {
          const query = new URLSearchParams({ batch: String(batchId), ego: request.egoName, run: folder, cluster: request.label, trial: request.trial });
          const evidenceUrl = `/api/replayer-evidence?${query}`;
          const response = await fetch(evidenceUrl, { signal: controller.signal });
          if (!response.ok) continue;
          const data = await response.json();
          if (data.status !== "ok") continue;
          const document = { ...data.annotations, run: folder, evidenceUrl, capability: data.capability, visibility: data.visibility };
          byTrial[request.trial] = document;
          const panelKey = `${request.egoName}:${request.label}`;
          if (!byPanel[panelKey]) byPanel[panelKey] = document;
        } catch {
          // The artifact is optional for older packs. Do not substitute prose.
        }
      }
      if (!controller.signal.aborted) {
        setAnnotationsByPanel(byPanel);
        setAnnotationsByTrial(byTrial);
      }
    };
    void load();
    return () => {
      controller.abort();
    };
  }, [batchId, clusterAnalysisByEgo, clusteringResult, selectedTrialIds]);

  useEffect(() => {
    setDisplayTimeSec(currentPlayhead());
  }, [seekRevision, currentPlayhead]);

  useEffect(() => {
    if (timeOrS !== "time") return undefined;
    const id = window.setInterval(() => setDisplayTimeSec(currentPlayhead()), 50);
    return () => window.clearInterval(id);
  }, [timeOrS, currentPlayhead]);

  const [viewers, setViewers] = useState<{
    [egoName: string]: {
      [name: string]: {
        app: Application;
        viewport: Viewport;
        sceneNode: Container;
        egoTexture: Texture;
      };
    };
  } | null>(null);

  const [bulkTrajectories, setTrajectories] = useState<
    | {
        [egoName: string]: {
          [trialId: string]: TrajectoryResponseData;
        };
      }
    | undefined
  >(undefined);

  // Load a single exact motion record independently of the bulk ZIP when the
  // archived save and clustering are recognized. Keep it scoped to this selection.
  const pinnedRun = clusterAnalysisByEgo?.ITRI?.folder;
  const itriAnalysis = trajectoryAnalysis?.ITRI;
  const motionFile = itriAnalysis?.trajectoriesFileinfo;
  const pinnedMotion = batchId === "8" && !!motionFile &&
      (motionFile.url === CASE_STUDY_3.motionUrl || !!verifiedCaseStudyMotion(batchId, "ITRI", itriAnalysis?.id, motionFile)) ||
    batchId === "7" && String(motionFile?.id) === "20591" &&
      /^https?:\/\/(?:gpl-odd-payloadcms\.chiu41\.com|140\.113\.208\.174:3020)\/api\/documents\/file\/trajectories-270\.zip$/.test(motionFile?.url ?? "") ||
    batchId === "9" && String(motionFile?.id) === "24030" &&
      /^https?:\/\/(?:gpl-odd-payloadcms\.chiu41\.com|140\.113\.208\.174:3020)\/api\/documents\/file\/trajectories-259\.zip$/.test(motionFile?.url ?? "");
  const focusKey = pinnedMotion && batchId && pinnedRun && comparisonTrialId
    ? `${batchId}:${pinnedRun}:${comparisonTrialId}` : null;
  const receiveTrialTimeline = useCallback((events: SelectedAnalysis["markers"], _origin: "generated" | "replay_evidence" = "generated") => {
    void _origin;
    if (comparisonTrialId) setTrialTimelines((current) => ({ ...current, [comparisonTrialId]: events }));
  }, [comparisonTrialId]);
  const selectedTimelineKey = selectedTrialIds.value.map(String).filter((id) => /^\d+$/.test(id)).sort().join(",");
  useEffect(() => {
    if (!batchId || !pinnedRun || !pinnedMotion) return undefined;
    const ids = selectedTimelineKey ? selectedTimelineKey.split(",").slice(0, 8) : [];
    if (!ids.length) {
      setTrialTimelines({});
      return undefined;
    }
    const controller = new AbortController();
    void (async () => {
      const loaded: Record<string, SelectedAnalysis["markers"]> = {};
      for (const trial of ids) {
        try {
          const query = new URLSearchParams({ batch: batchId, ego: "ITRI", run: pinnedRun, trial, purpose: "assessment" });
          const response = await fetch(`/api/trial-assessment?${query}`, { signal: controller.signal });
          if (!response.ok) continue;
          const report = await response.json();
          const events = report?.analysis_artifact?.replay_timeline;
          if (Array.isArray(events) && events.length) loaded[trial] = events;
        } catch { /* This trial may have no saved analysis. */ }
      }
      if (!controller.signal.aborted) setTrialTimelines((current) => ({ ...loaded, ...current }));
    })();
    return () => controller.abort();
  }, [batchId, pinnedRun, pinnedMotion, selectedTimelineKey]);
  const [focusMotion, setFocusMotion] = useState<{ key: string; record: TrajectoryResponseData } | null>(null);
  const bulkHasFocus = !!(comparisonTrialId && bulkTrajectories?.ITRI?.[comparisonTrialId]);
  useEffect(() => {
    if (!focusKey || !batchId || !pinnedRun || !comparisonTrialId || bulkHasFocus) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ batch: batchId, ego: "ITRI", run: pinnedRun, trial: comparisonTrialId });
    void fetch(`/api/trial-assessment?${query}`, { signal: controller.signal })
      .then(async (response: Response) => response.ok ? await response.json() as TrajectoryResponseData : null)
      .then((record) => {
        if (!controller.signal.aborted && record && String(record.trialId) === comparisonTrialId) {
          setFocusMotion({ key: focusKey, record });
        }
      })
      .catch(() => { /* Bulk playback may still provide this trial. */ });
    return () => controller.abort();
  }, [focusKey, batchId, pinnedRun, comparisonTrialId, bulkHasFocus]);
  const trajectories = useMemo(() => {
    if (!focusKey || focusMotion?.key !== focusKey || !comparisonTrialId || bulkHasFocus) return bulkTrajectories;
    return { ...bulkTrajectories, ITRI: { ...bulkTrajectories?.ITRI, [comparisonTrialId]: focusMotion.record } };
  }, [focusKey, focusMotion, comparisonTrialId, bulkHasFocus, bulkTrajectories]);

  const timelineMaxSec = useMemo(() => {
    let max = 0;
    for (const egoTrajectories of Object.values(trajectories ?? {})) {
      for (const trajectory of Object.values(egoTrajectories ?? {})) {
        const times = trajectory?.time;
        if (Array.isArray(times) && times.length > 0) {
          const last = Number(times[times.length - 1]);
          if (Number.isFinite(last)) max = Math.max(max, last);
        }
      }
    }
    return max;
  }, [trajectories]);

  const timelineOptions = useMemo(() => {
    const selected = selectedTrialIds.value.map(String);
    const options: { trialId: string; medoid: boolean; title: string; clusterLabel: string; color: string; events: { t: number; text: string }[] }[] = [];
    const seen = new Set<string>();
    const clusterOf = (trialId: string) => {
      const rows = clusteringResult?.ITRI?.data;
      const label = rows?.[trialId]?.label ?? rows?.[Number(trialId)]?.label;
      if (label != null && String(label) !== "") return String(label);
      for (const [name, id] of Object.entries(clusterAnalysisByEgo?.ITRI?.medoids ?? {})) {
        if (String(id) === trialId) return name;
      }
      return "";
    };
    for (const [, ctx] of Object.entries(clusterAnalysisByEgo ?? {})) {
      for (const [label, trialId] of Object.entries(ctx?.medoids ?? {})) {
        const id = String(trialId);
        if (!selected.includes(id) || seen.has(id)) continue;
        const yamlEvents = trialTimelines[id];
        const summary = ctx?.interpretations?.[label]?.ego_perspective_summary;
        const events = yamlEvents?.length
          ? yamlEvents.map(({ time_s, label: text }) => ({ t: time_s, text }))
          : getTimedEvents(summary).map((event) => ({ t: event.t, text: event.text }));
        if (!events.length) continue;
        seen.add(id);
        const name = ctx?.interpretations?.[label]?.cluster_label;
        options.push({
          trialId: id, medoid: true, clusterLabel: label,
          title: name ? `Cluster ${label}: ${name}` : `Trial ${id}`,
          color: clusterInfo?.ITRI?.[label]?.color ?? theme.palette.primary.main, events,
        });
      }
    }
    for (const id of selected) {
      if (seen.has(id)) continue;
      const events = (trialTimelines[id] ?? []).map(({ time_s, label }) => ({ t: time_s, text: label }));
      if (!events.length) continue;
      const clusterLabel = clusterOf(id);
      options.push({
        trialId: id, medoid: false, clusterLabel, title: `Trial ${id}`,
        color: clusterInfo?.ITRI?.[clusterLabel]?.color ?? theme.palette.primary.main, events,
      });
    }
    return options.sort((a, b) => a.clusterLabel.localeCompare(b.clusterLabel, undefined, { numeric: true })
      || Number(b.medoid) - Number(a.medoid) || a.trialId.localeCompare(b.trialId, undefined, { numeric: true }));
  }, [clusterAnalysisByEgo, clusterInfo, clusteringResult, selectedTrialIds, theme.palette.primary.main, trialTimelines]);
  const timelineOptionKey = timelineOptions.map((option) => `${option.clusterLabel}:${option.trialId}`).join("|");
  useEffect(() => {
    setTimelineEnabled((current) => {
      const present = new Set(timelineOptions.map((option) => option.trialId));
      const next: Record<string, boolean> = {};
      for (const [id, on] of Object.entries(current)) if (present.has(id)) next[id] = on;
      const groups = new Map<string, typeof timelineOptions>();
      for (const option of timelineOptions) {
        const list = groups.get(option.clusterLabel) ?? [];
        list.push(option);
        groups.set(option.clusterLabel, list);
      }
      for (const options of groups.values()) {
        if (options.some((option) => option.trialId in next)) continue;
        const pick = options.find((option) => option.medoid) ?? options[0];
        for (const option of options) next[option.trialId] = option.trialId === pick.trialId;
      }
      return next;
    });
  }, [timelineOptionKey, timelineOptions]);
  const enabledTimelines = useMemo(() => {
    const groups = new Map<string, typeof timelineOptions>();
    for (const option of timelineOptions) {
      const list = groups.get(option.clusterLabel) ?? [];
      list.push(option);
      groups.set(option.clusterLabel, list);
    }
    const chosen: typeof timelineOptions = [];
    for (const options of groups.values()) {
      if (!options.some((option) => option.trialId in timelineEnabled)) {
        const pick = options.find((option) => option.medoid) ?? options[0];
        if (pick) chosen.push(pick);
      } else chosen.push(...options.filter((option) => timelineEnabled[option.trialId]));
    }
    return chosen;
  }, [timelineOptions, timelineEnabled]);

  const timelineMarkers = useMemo(() => {
    if (timeOrS !== "time" || timelineMaxSec <= 0) return [];

    const markers: {
      key: string;
      kind: "medoid" | "parameter-space" | "selected-trial";
      egoName: string;
      clusterLabel: string;
      title: string;
      legendLabel: string;
      t: number;
      text: string;
      color: string;
      shape: "circle" | "diamond";
      lane: number;
      laneSpan: number;
    }[] = [];
    if (enabledTimelines.length) {
      const span = new Map<string, number>();
      for (const option of enabledTimelines) span.set(option.clusterLabel, (span.get(option.clusterLabel) ?? 0) + 1);
      const used = new Map<string, number>();
      for (const option of enabledTimelines) {
        const lane = used.get(option.clusterLabel) ?? 0;
        used.set(option.clusterLabel, lane + 1);
        const byTime = new Map<string, typeof markers[number]>();
        for (const event of option.events) {
          if (event.t < 0 || event.t > timelineMaxSec) continue;
          const key = event.t.toFixed(2);
          const previous = byTime.get(key);
          if (previous) previous.text += ` · ${event.text}`;
          else byTime.set(key, {
            key: `trial:${option.trialId}:${key}`, kind: "selected-trial", egoName: "ITRI",
            clusterLabel: option.clusterLabel,
            title: `${option.clusterLabel ? `C${option.clusterLabel} · ` : ""}Trial ${option.trialId}${option.medoid ? " · medoid" : ""}`,
            legendLabel: option.clusterLabel ? `C${option.clusterLabel}` : option.trialId,
            t: event.t, text: event.text, color: option.color, shape: "circle",
            lane, laneSpan: span.get(option.clusterLabel) ?? 1,
          });
        }
        markers.push(...byTime.values());
      }
      return markers;
    }
    const selected = new Set(selectedTrialIds.value.map(String));
    const selectedRoles = highlightRolesByTrialId;
    const addedPairFolders = new Set<string>();

    for (const [egoName, ctx] of Object.entries(clusterAnalysisByEgo ?? {})) {
      if (!ctx) continue;
      for (const [clusterLabel, trialId] of Object.entries(ctx.medoids ?? {})) {
        if (!selected.has(String(trialId))) continue;
        const summary = ctx.interpretations?.[clusterLabel]?.ego_perspective_summary;
        const name = ctx.interpretations?.[clusterLabel]?.cluster_label;
        const title = name
          ? `Cluster ${clusterLabel}: ${name}`
          : `Cluster ${clusterLabel}`;
        const color =
          clusterInfo?.[egoName]?.[clusterLabel]?.color ??
          theme.palette.primary.main;

        getTimedEvents(summary).forEach((event, index) => {
          // A medoid timestamp may be rounded to two decimals in its report.
          if (event.t < 0 || event.t > timelineMaxSec + 0.005001) return;
          markers.push({
            key: `${egoName}:${clusterLabel}:${trialId}:${event.t}:${index}`,
            kind: "medoid",
            egoName,
            clusterLabel,
            title,
            legendLabel: `${egoName} C${clusterLabel}`,
            t: event.t,
            text: event.text,
            color,
            shape: "circle",
            lane: 0,
            laneSpan: 1,
          });
        });
      }

      for (const pair of ctx.paramBoundaryPairs ?? []) {
        const leftTrial = String(pair.trial_a);
        const rightTrial = String(pair.trial_b);
        const pairSelected = [leftTrial, rightTrial].some(
          (trialId) =>
            selected.has(trialId) &&
            (selectedRoles[trialId] ?? []).includes("param_boundary"),
        );
        if (!pairSelected) continue;

        const left = Number(pair.cluster_a);
        const right = Number(pair.cluster_b);
        if (!Number.isFinite(left) || !Number.isFinite(right)) continue;
        const folder = `c${Math.min(left, right)}-c${Math.max(left, right)}`;
        if (addedPairFolders.has(folder)) continue;

        const pairInterpretation = ctx.icPairInterpretations?.[folder];
        const pairSummary = contrastTimelineToSummary(
          pairInterpretation?.contrast_timeline,
        );
        if (pairSummary.length === 0) continue;
        addedPairFolders.add(folder);

        let colorHash = 0;
        for (const char of folder) colorHash = (colorHash * 31 + char.charCodeAt(0)) | 0;
        const color =
          PARAMETER_PAIR_MARKER_COLORS[
            Math.abs(colorHash) % PARAMETER_PAIR_MARKER_COLORS.length
          ];
        getTimedEvents(pairSummary).forEach((event, index) => {
          if (event.t < 0 || event.t > timelineMaxSec) return;
          markers.push({
            key: `parameter:${folder}:${event.t}:${index}`,
            kind: "parameter-space",
            egoName: "shared clock",
            clusterLabel: folder,
            title: `Parameter-space pair ${folder}`,
            legendLabel: folder,
            t: event.t,
            text: event.text,
            color,
            shape: "diamond",
            lane: 0,
            laneSpan: 1,
          });
        });
      }
    }

    const eventTimes = new Set(markers.map((marker) => marker.t.toFixed(2)));
    for (const document of Object.values(annotationsByPanel)) {
      if (selected.size && !selected.has(String(document.trial_id))) continue;
      for (const item of document.annotations) {
        const t = item.start_time;
        if ((item.verb !== "collision" && item.verb !== "conflict") || t < 0 ||
            t > timelineMaxSec || eventTimes.has(t.toFixed(2))) continue;
        eventTimes.add(t.toFixed(2));
        markers.push({ key: `evidence:${t}`, kind: "medoid", egoName: "", clusterLabel: "",
          title: "", legendLabel: "", t, text: "", color: theme.palette.primary.main, shape: "circle",
          lane: 0, laneSpan: 1 });
      }
    }
    return markers.sort(
      (a, b) =>
        a.t - b.t ||
        a.kind.localeCompare(b.kind) ||
        a.clusterLabel.localeCompare(b.clusterLabel),
    );
  }, [
    clusterAnalysisByEgo,
    clusterInfo,
    highlightRolesByTrialId,
    selectedTrialIds,
    theme.palette.primary.main,
    timeOrS,
    timelineMaxSec,
    annotationsByPanel,
    enabledTimelines,
  ]);
  const activeTimeline = enabledTimelines.find((option) => option.trialId === comparisonTrialId) ?? enabledTimelines[0] ?? null;
  const pausedTrialEvent = clipTimePaused && timelineMarkers.find((marker) =>
    (marker.kind === "selected-trial" || marker.kind === "medoid") && marker.text &&
    Math.abs(Math.min(marker.t, timelineMaxSec) - displayTimeSec) < 0.05);

  const egoKinematicsFor = useCallback(
    (egoName: string, medoidId: string | undefined) => {
      if (!medoidId || !trajectories) {
        return { velocityMps: null, accelMps2: null };
      }
      const egoTrajectories = trajectories[egoName] ?? trajectories["main"] ?? {};
      const traj =
        egoTrajectories[medoidId] ??
        egoTrajectories[String(Number(medoidId))] ??
        undefined;
      const egoPoses = traj?.trajectory?.Ego as
        | Array<{ x: number; y: number; speed?: number }>
        | undefined;
      return sampleEgoKinematicsAtTime(traj?.time, egoPoses, displayTimeSec);
    },
    [trajectories, displayTimeSec],
  );


  useEffect(() => {
    if (trajectoryAnalysis != null) {
      return;
    }
    const trialIds = selectedTrialIds.value.map((v) => Number(v)).filter((id) => id > 0);
    if (trialIds.length === 0) {
      setTrajectories({});
      return;
    }
    let cancelled = false;
    const fetchData = async () => {
      dispatch(batchSlice.actions.setClipTimeManualOverride(0));
      try {
        const updated: typeof trajectories = {};
        updated["main"] = {};

        const trajData = await getTrajectories({
          trialIds,
          framePeriod: 0.25,
        }).then((response) => response.data);

        for (const traj of trajData) {
          updated["main"][traj["trialId"]] = traj;
        }

        if (!cancelled) setTrajectories(updated);
      } catch (error) {
        if (!cancelled) console.error("Failed to fetch trajectory data.", error);
      }
    };
    fetchData();
    return () => { cancelled = true; };
  }, [selectedTrialIds, trajectoryAnalysis]);

  useEffect(() => {
    setMotionCoverage([]);
    if (trajectoryAnalysis == null) {
      setMotionLoading(false);
      return;
    }
    const request = new AbortController();
    setMotionLoading(Object.values(trajectoryAnalysis).some((analysis) => Boolean(analysis.trajectoriesFileinfo?.url)));
    setTrajectories({});
    async function fetchAndUnzip() {
      if (trajectoryAnalysis == null) {
        return;
      }
      const updated: typeof trajectories = {};
      const coverage: string[] = [];
      for (const egoName of Object.keys(trajectoryAnalysis ?? {})) {
        const analysis = trajectoryAnalysis[egoName];
        const motion = analysis.trajectoriesFileinfo;
        if (!motion?.url) continue;
        try {
        const original = payloadFileUrl(motion.url);
        const verifiedLocal = verifiedCaseStudyMotion(batchId, egoName, analysis.id, motion);
        const options = {
          responseType: "arraybuffer",
          signal: request.signal,
        } as const;
        const response = await axios.get(verifiedLocal ?? original, options).catch((error) => {
          if (!verifiedLocal || request.signal.aborted) throw error;
          return axios.get(original, options);
        });

        const zipBlob = await response.data;

        const zip = await JSZip.loadAsync(zipBlob);

        const jsonNames = Object.keys(zip.files).filter(
          (name) => name.endsWith(".json") && !zip.files[name].dir,
        );
        const jsonFileName =
          jsonNames.find((name) => name.split("/").pop() === "rawTrajectories.json") ??
          jsonNames[0];
        if (jsonFileName == null) throw new Error("No JSON file found in ZIP");

        const jsonText = await zip.file(jsonFileName)?.async("text");
        if (request.signal.aborted) return;
        const jsonObject = JSON.parse(jsonText ?? "") as Record<
          string,
          TrajectoryResponseData
        >;

        // Payload trajectories zip is keyed by trial id. Only keep ids that
        // exist in this save's clustering — otherwise a different experiment's
        // pack (Case Study 1 trajectories-270 vs ITRI clustering) would draw
        // the wrong cars. If overlap is tiny, show nothing rather than leftovers.
        const allowed = new Set<string>();
        for (const tid of Object.keys(analysis?.trials ?? {})) {
          allowed.add(String(tid));
        }
        for (const mode of Object.keys(analysis?.mfpca ?? {})) {
          for (const tid of Object.keys(analysis.mfpca[mode]?.scores ?? {})) {
            allowed.add(String(tid));
          }
        }
        const kept: Record<string, TrajectoryResponseData> = {};
        for (const [tid, traj] of Object.entries(jsonObject ?? {})) {
          if (allowed.has(String(tid)) || allowed.has(String(Number(tid)))) {
            kept[String(tid)] = traj;
          }
        }
        const ratio = allowed.size > 0 ? Object.keys(kept).length / allowed.size : 0;
        const matched = Object.keys(kept).length;
        const limitedPinnedArchive = egoName === "ITRI" && pinnedMotion && ratio < 0.2;
        coverage.push(limitedPinnedArchive
          ? `${egoName}: archive covers ${matched}/${allowed.size} analysis trials. Select one trial to verify its replay.`
          : `${egoName}: motion available for ${matched}/${allowed.size} analysis trials.`);
        updated[egoName] = ratio >= 0.2 ? kept : {};
        if (ratio < 0.2 && !limitedPinnedArchive) {
          const message =
            `${egoName}: motion zip matches ${matched}/${allowed.size} analysis trials. ` +
            "Not drawing — those ids are a different set.";
          console.warn(`[Replayer] ${message}`);
          toast.error(message);
        } else if (!limitedPinnedArchive && matched < allowed.size) {
          toast.warn(
            `${egoName}: motion loaded for ${matched}/${allowed.size} trials. The rest have no path in this zip.`,
          );
        }
        } catch (error) {
          if (request.signal.aborted) return;
          coverage.push(`${egoName}: the motion archive could not be loaded.`);
          console.error(`[Replayer] ${egoName} motion zip failed`, error);
          toast.error(
            `${egoName}: could not load the motion zip. Clustering is loaded; cars are not.`,
          );
          updated[egoName] = {};
        }
      }
      if (!request.signal.aborted) {
        setTrajectories(updated);
        setMotionCoverage(coverage);
        setMotionLoading(false);
      }
    }

    fetchAndUnzip();
    return () => request.abort();
  }, [batchId, trajectoryAnalysis, pinnedMotion]);

  // ---------------------------------------------------------------------------
  // Analysis-stage clip from esmini CSV + clip_conditions.yaml
  // ---------------------------------------------------------------------------
  // Overlay local records/esmini_*.csv only for lab sims with no Payload
  // trajectories zip. Paper saves (batch 7/8/9) must keep the zip: leftover
  // CSVs share esmini_7_* names across case studies and drew the wrong cars.
  const hasPayloadTrajectoriesZip = useMemo(() => {
    if (trajectoryAnalysis == null) return false;
    return Object.values(trajectoryAnalysis).some(
      (ego) => Boolean(ego?.trajectoriesFileinfo?.url),
    );
  }, [trajectoryAnalysis]);
  const USE_ANALYSIS_CLIP_CSV = !hasPayloadTrajectoriesZip;
  //
  // Switch clip geometry in: app/analyzer/config/clip_conditions.yaml
  //   active: current_startvalid      # legacy road-92
  //   # active: analysis_adjustable   # editable world-XY
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!USE_ANALYSIS_CLIP_CSV) {
      dispatch(batchSlice.actions.setHeatmapClipOffsetSec(0));
      return undefined;
    }
    if (trajectories == null || batchId == null) {
      return undefined;
    }
    let cancelled = false;

    const applyAnalysisClippedCsv = async () => {
      const patched: NonNullable<typeof trajectories> = {};
      for (const [egoName, egoTrajs] of Object.entries(trajectories)) {
        patched[egoName] = { ...egoTrajs };
      }

      let changed = false;
      // Offsets are trial-dependent — never take max across trials (overshoots playhead).
      const offsetsByTrial = new Map<string, number>();

      const ingestEsmini = (
        egoBucket: Record<string, TrajectoryResponseData>,
        trialId: string,
        data: TrajectoryResponseData & {
          source?: string;
          heatmapClipOffsetSec?: number;
        },
      ) => {
        egoBucket[trialId] = { ...data, trialId: Number(trialId) };
        changed = true;
        const off = Number(data.heatmapClipOffsetSec ?? 0);
        if (Number.isFinite(off) && off >= 0) {
          offsetsByTrial.set(String(trialId), off);
        }
      };

      const noteOffset = (
        trialId: string,
        data: { heatmapClipOffsetSec?: number },
      ) => {
        const off = Number(data.heatmapClipOffsetSec ?? 0);
        if (Number.isFinite(off) && off >= 0) {
          offsetsByTrial.set(String(trialId), off);
        }
      };

      // Medoids from cluster analysis folders
      if (trajectoryAnalysis != null) {
        for (const egoName of Object.keys(clusterAnalysisByEgo ?? {})) {
          const ctx = clusterAnalysisByEgo?.[egoName];
          if (!ctx?.hasAnalysis && !ctx?.hasPreprocess) continue;
          const egoBucket = patched[egoName];
          if (egoBucket == null) continue;

          for (const [label, trialId] of Object.entries(ctx.medoids)) {
            const tid = String(trialId);
            const existing = (egoBucket[tid] ??
              egoBucket[trialId] ??
              egoBucket[String(Number(tid))]) as
              | (TrajectoryResponseData & {
                  source?: string;
                  clipProfile?: string | null;
                  clipStartEsminiS?: number | null;
                  heatmapClipOffsetSec?: number;
                })
              | undefined;
            try {
              const resp = await fetch(
                `/api/esmini-trajectory?batchId=${encodeURIComponent(
                  String(batchId),
                )}&folder=${encodeURIComponent(
                  ctx.folder,
                )}&label=${encodeURIComponent(label)}`,
              );
              if (!resp.ok) continue;
              const data = await resp.json();
              if (data?.trajectory == null || !Array.isArray(data?.time)) continue;
              // Skip replace when clip start unchanged (avoids setTrajectories loop).
              // Use Object.is so missing clipStart (NaN) still compares equal —
              // `NaN === NaN` is false and used to re-fetch forever.
              if (
                existing != null &&
                existing.source === "esmini" &&
                Object.is(
                  Number(data.clipStartEsminiS ?? NaN),
                  Number(existing.clipStartEsminiS ?? NaN),
                ) &&
                Object.is(
                  Number(data.heatmapClipOffsetSec ?? 0),
                  Number(existing.heatmapClipOffsetSec ?? 0),
                )
              ) {
                noteOffset(tid, data);
                continue;
              }
              // Insert even when Payload zip omitted this medoid — otherwise
              // selection alpha blanks the pane and the car never appears.
              ingestEsmini(egoBucket, tid, data);
            } catch {
              /* keep Payload trajectory */
            }
          }
        }
      }

      // Selected trials (need esminiDat.filename / trialIndex when available)
      const selectedIds = selectedTrialIds.value ?? [];
      if (selectedIds.length > 0) {
        const patchTasks: Promise<void>[] = [];
        for (const egoName of Object.keys(patched)) {
          const egoBucket = patched[egoName];
          if (egoBucket == null) continue;
          const egoTrials = (
            trajectoryAnalysis != null
              ? (trajectoryAnalysis[egoName]?.trials as
                  | Record<string, Record<string, unknown>>
                  | undefined)
              : undefined
          );

          for (const trialId of selectedIds) {
            const tid = String(trialId);
            const existing = (egoBucket[tid] ??
              egoBucket[String(Number(tid))]) as
              | (TrajectoryResponseData & {
                  source?: string;
                  clipStartEsminiS?: number | null;
                  heatmapClipOffsetSec?: number;
                })
              | undefined;

            const meta = (egoTrials?.[tid] ??
              egoTrials?.[String(Number(tid))]) as
              | { batchId?: string; esminiDat?: { filename?: string }; trialIndex?: number }
              | undefined;
            const filename = meta?.esminiDat?.filename ?? "";
            const m = /esmini_(\d+)_(\d+)\.dat/.exec(filename);
            const csvBatch = m ? m[1] : (meta?.batchId ?? String(batchId));
            const csvIndex =
              m?.[2] ??
              (meta?.trialIndex != null ? String(meta.trialIndex) : null);

            let url = `/api/esmini-trajectory?batchId=${encodeURIComponent(
              String(csvBatch),
            )}&trialId=${encodeURIComponent(tid)}`;
            if (csvIndex != null) {
              url += `&trialIndex=${encodeURIComponent(csvIndex)}`;
            }

            patchTasks.push(
              (async () => {
                try {
                  const resp = await fetch(url);
                  if (!resp.ok) return;
                  const data = await resp.json();
                  if (data?.trajectory == null || !Array.isArray(data?.time)) {
                    return;
                  }
                  if (
                    existing != null &&
                    existing.source === "esmini" &&
                    Object.is(
                      Number(data.clipStartEsminiS ?? NaN),
                      Number(existing.clipStartEsminiS ?? NaN),
                    ) &&
                    Object.is(
                      Number(data.heatmapClipOffsetSec ?? 0),
                      Number(existing.heatmapClipOffsetSec ?? 0),
                    )
                  ) {
                    noteOffset(tid, data);
                    return;
                  }
                  ingestEsmini(egoBucket, tid, data);
                } catch {
                  /* keep Payload */
                }
              })(),
            );
          }
        }
        await Promise.all(patchTasks);
      }

      // Collect offsets already on trajs (when we skipped fetches).
      if (offsetsByTrial.size === 0) {
        for (const egoBucket of Object.values(patched)) {
          for (const [tid, traj] of Object.entries(egoBucket)) {
            const off = Number(
              (traj as { heatmapClipOffsetSec?: number })
                .heatmapClipOffsetSec ?? 0,
            );
            if (Number.isFinite(off) && off > 0) {
              offsetsByTrial.set(String(tid), off);
            }
          }
        }
      }

      // Prefer the trial driving the Replayer clock — not max/random batch CSV.
      const preferredIds = [
        replayerTraceTrialId,
        selectedTrialId != null ? String(selectedTrialId) : null,
        ...(selectedIds.map(String) ?? []),
      ].filter((x): x is string => x != null && x !== "");

      let chosenOffset = 0;
      for (const tid of preferredIds) {
        const off = offsetsByTrial.get(tid) ?? offsetsByTrial.get(String(Number(tid)));
        if (off != null && Number.isFinite(off)) {
          chosenOffset = off;
          break;
        }
      }
      if (chosenOffset === 0 && offsetsByTrial.size > 0) {
        // Median of known trial offsets (stable vs max which overshoots).
        const sorted = [...offsetsByTrial.values()].sort((a, b) => a - b);
        chosenOffset = sorted[Math.floor(sorted.length / 2)] ?? 0;
      }

      // Fallback API only when we still have nothing (e.g. before trajs load).
      // Never replace a positive offset with API 0 (batch9 has no esmini_9_*).
      if (chosenOffset === 0) {
        try {
          const resp = await fetch(
            `/api/heatmap-clip-offset?batchId=${encodeURIComponent(String(batchId))}`,
            { cache: "no-store" },
          );
          if (resp.ok) {
            const data = (await resp.json()) as {
              heatmapClipOffsetSec?: number;
            };
            const off = Number(data.heatmapClipOffsetSec ?? 0);
            if (Number.isFinite(off) && off > 0) chosenOffset = off;
          }
        } catch {
          /* keep 0 */
        }
      }

      if (!cancelled) {
        // Only write when something actually changed — otherwise replacing the
        // trajectories object every pass re-triggers this effect (trajectories
        // is in the dependency list) and floods /api/esmini-trajectory.
        dispatch(batchSlice.actions.setHeatmapClipOffsetSec(chosenOffset));
        if (changed) {
          setTrajectories(patched);
          dispatch(batchSlice.actions.setClipTimeManualOverride(0));
        }
      }
    };

    void applyAnalysisClippedCsv();
    return () => {
      cancelled = true;
    };
  }, [
    trajectoryAnalysis,
    trajectories,
    batchId,
    clusterAnalysisByEgo,
    selectedTrialIds,
    selectedTrialId,
    replayerTraceTrialId,
    dispatch,
  ]);

  // Keep Payload / analysis-zip when USE_ANALYSIS_CLIP_CSV is false.
  // Analysis-clip mode (above) rebases from raw/clipped esmini CSV using
  // app/analyzer/config/clip_conditions.yaml so Replayer matches LLM timelines.

  const clusterCounter = useMemo(() => {
    let trials: Trial[] = batchTrials;
    if (trajectoryAnalysis != null) {
      trials = savedTrials;
    }

    const trialIds =
      filteredTrialIds.length === 0
        ? trials.map((t) => String(t?.id))
        : filteredTrialIds;

    const counter: { [egoName: string]: { [clusterLabel: string]: number } } =
      {};

    for (const egoName of Object.keys(trajectoryAnalysis ?? {})) {
      // if ( clusteringResult[egoName] == null) {
      //   continue;
      // }
      counter[egoName] = {};
      for (const trialId of trialIds) {
        if (
          clusteringResult == null ||
          clusterInfo == null ||
          mfpca == null ||
          clusteringResult[egoName] == null
        ) {
          if (!("0" in counter)) {
            counter[egoName]["0"] = 0;
          }
          counter[egoName]["0"] += 1;
          continue;
        }
        if (!(trialId in clusteringResult[egoName].data)) {
          continue;
        }
        const label = clusteringResult[egoName].data[trialId].label;
        if (label != null && !(label in counter)) {
          counter[egoName][label] = 0;
        }
        if (label != null) {
          counter[egoName][label] += 1;
        }
      }
    }
    return counter;
  }, [clusterInfo, filteredTrialIds, mfpca]);

  const passFailCounter = useMemo(() => {
    if (clusteringResult == null || clusterInfo == null || mfpca == null) {
      return;
    }
    const counter: { [egoName: string]: { [clusterLabel: string]: number } } =
      {};

    let trials: Trial[] = batchTrials;
    if (trajectoryAnalysis != null) {
      trials = savedTrials;
    }

    const trialIds =
      filteredTrialIds.length === 0
        ? trials.map((t) => String(t?.id))
        : filteredTrialIds;

    for (const egoName of Object.keys(trajectoryAnalysis ?? {})) {
      if (clusteringResult[egoName] == null) {
        continue;
      }

      counter[egoName] = {};
      for (const trialId of trialIds) {
        if (!(trialId in clusteringResult[egoName].data)) {
          continue;
        }

        const trial = trials?.find((t) => t?.id === Number(trialId));
        const passed = trial?.testObjectives?.criticalityMetrics.find(
          (m) =>
            m.keyPerformanceIndicator.id === selectedBoundaryMetric?.kpi?.id,
        )?.passed;
        const label = passed ? "pass" : "fail";
        if (!(label in counter)) {
          counter[egoName][label] = 0;
        }
        counter[egoName][label] += 1;
      }
    }
    return counter;
  }, [clusterInfo, filteredTrialIds, mfpca]);

  // Which cluster windows to show in split mode. When the user has selected
  // trajectories (in Parameter/Projection space), only show the windows for the
  // clusters those trials belong to. With no selection, show every cluster.
  const selectedClusterLabelsByEgo = useMemo(() => {
    if (selectedTrialIds.value.length === 0) return null;
    const result: { [egoName: string]: Set<string> } = {};
    for (const egoName of Object.keys(trajectoryAnalysis ?? {})) {
      const data = clusteringResult?.[egoName]?.data;
      if (data == null) continue;
      const labels = new Set<string>();
      for (const tid of selectedTrialIds.value) {
        const key = String(tid);
        const label = data[key]?.label ?? data[tid as keyof typeof data]?.label;
        if (label != null) labels.add(String(label));
      }
      if (labels.size > 0) result[egoName] = labels;
    }
    return Object.keys(result).length > 0 ? result : null;
  }, [selectedTrialIds, clusteringResult, trajectoryAnalysis]);

  const isClusterWindowVisible = useCallback(
    (egoName: string, label: string) => {
      const inCounter =
        clusterCounter != null &&
        egoName in clusterCounter &&
        label in clusterCounter[egoName];
      if (!inCounter) return false;
      const sel = selectedClusterLabelsByEgo?.[egoName];
      if (sel == null) return true;
      return sel.has(String(label));
    },
    [clusterCounter, selectedClusterLabelsByEgo],
  );

  const canvasLayoutKey = trajectoryAnalysis == null ? "main" :
    Object.entries(clusterInfo ?? {}).map(([ego, labels]) =>
      `${ego}:${Object.keys(labels ?? {}).sort().join(",")}`).sort().join("|");
  const useClusterCanvases = clusteringResult != null && splitMode && viewerMode === "interaction-cluster";
  useEffect(() => {
    let cancelled = false;
    const apps: Application[] = [];
    const paneObservers: ResizeObserver[] = [];
    const preventPageScroll = (event: WheelEvent) => event.preventDefault();

    // Fullscreen, panel content, and split-view changes can resize a pane
    // without a window resize. Keep Pixi and the viewport on the same dimensions.
    const observePane = (container: HTMLElement, app: Application, viewport: Viewport) => {
      const observer = new ResizeObserver(() => {
        if (cancelled || viewport.destroyed) return;
        const { clientWidth: width, clientHeight: height } = container;
        if (width === 0 || height === 0 ||
          (app.screen.width === width && app.screen.height === height)) return;
        const { x, y } = viewport.center;
        app.renderer.resize(width, height);
        viewport.resize(width, height);
        viewport.moveCenter(x, y);
        app.render();
      });
      observer.observe(container);
      paneObservers.push(observer);
    };

    const initApp = async () => {
      console.log("INIT APP");
      const egoTexture = (await Assets.load("/car.png")) as Texture;
      if (cancelled) return;
      if (
        useClusterCanvases
      ) {
        // let totalWindowsCount = 0;
        // for (const egoName of Object.keys(clusterInfo)) {
        //   for (const label in clusterInfo[egoName]) {
        //     if (clusterCounter && label in clusterCounter[egoName]) {
        //       totalWindowsCount += 1;
        //     }
        //   }
        // }
        console.log("REDRAWHANDLED interaction-cluster replayer");
        const newViewers: typeof viewers = {};
        for (const egoName of Object.keys(trajectoryAnalysis ?? {})) {
          if (
            trajectoryAnalysis == null ||
            trajectoryAnalysis[egoName] == null
          ) {
            continue;
          }

          newViewers[egoName] = {};
          const egoClusterInfo =
            clusterInfo && clusterInfo[egoName]
              ? clusterInfo[egoName]
              : { "0": { count: 0, color: "black" } };
          for (const label of Object.keys(egoClusterInfo)) {
            // await sleep(100);
            const container = document.getElementById(
              `replayer-${egoName}-cluster${label}-canvas-container`,
            );
            const canvas = document.getElementById(
              `replayer-${egoName}-cluster${label}-canvas`,
            ) as HTMLCanvasElement;

            // canvas.height =
            //   (containerRef.current?.offsetHeight ?? 0) / totalWindowsCount;
            // canvas.width = containerRef.current?.offsetWidth ?? 0;

            if (container == null || canvas == null) {
              console.log(
                `no ${egoName} ${label} container or canvas, continue...`,
              );
              continue;
            }
            const gl = canvas.getContext("webgl2");
            if (!gl) {
              console.error("WebGL2 not supported");
              continue;
            }

            const { width, height } = container.getBoundingClientRect();

            const app = new Application();
            await app.init({
              canvas: canvas,
              width,
              height,
              backgroundColor: "white",
              antialias: true,
              autoDensity: true,
            });
            if (cancelled) {
              app.destroy(false, { children: true });
              return;
            }
            apps.push(app);
            app.canvas.addEventListener("wheel", preventPageScroll, { passive: false });

            const sceneNode = new Container();
            sceneNode.scale.y = -1;
            const map = await SVGScene.from("/map.svg");
            if (cancelled) return;
            const bounds = map.getLocalBounds();
            sceneNode.addChild(map);

            const viewport = new Viewport({
              screenWidth: app.screen.width,
              screenHeight: app.screen.height,
              worldWidth: bounds.width,
              worldHeight: bounds.height,
              events: app.renderer.events,
              passiveWheel: false,
              stopPropagation: true,
            });
            viewport.drag().pinch().wheel();
            app.stage.addChild(viewport);
            viewport.addChild(sceneNode);
            observePane(container, app, viewport);

            newViewers[egoName][label] = {
              app,
              viewport,
              sceneNode,
              egoTexture,
            };
          }
        }
        function syncViewportTransform(master: Viewport, target: Viewport) {
          // Zoom only: each pane centers on its own focus ego during playback.
          target.scale.copyFrom(master.scale);
        }
        const flatViewers: {
          app: Application;
          viewport: Viewport;
          sceneNode: Container;
          egoTexture: Texture;
        }[] = [];
        for (const egoName of Object.keys(newViewers)) {
          for (const viewer of Object.values(newViewers[egoName])) {
            flatViewers.push(viewer);
          }
        }
        for (const viewer of flatViewers) {
          viewer.viewport.on("moved", () => {
            for (const other of flatViewers) {
              if (other === viewer) {
                continue;
              }
              syncViewportTransform(viewer.viewport, other.viewport);
            }
            dispatch(interactionSlice.actions.record(panelName + ".camera"));
          });
        }
        setViewers(newViewers);
      } else {
        console.log("MAIN INIT APP SELECT");
        const container = mainCanvasContainerRef.current;
        if (container == null || canvasRef.current == null) {
          return;
        }

        const { width, height } = container.getBoundingClientRect();

        const app = new Application();
        await app.init({
          canvas: canvasRef.current,
          width,
          height,
          backgroundColor: "white",
          antialias: true,
          autoDensity: true,
        });
        if (cancelled) {
          app.destroy(false, { children: true });
          return;
        }
        apps.push(app);
        app.canvas.addEventListener("wheel", preventPageScroll, { passive: false });

        const sceneNode = new Container();
        sceneNode.scale.y = -1;
        const map = await SVGScene.from("/map.svg");
        if (cancelled) return;
        const bounds = map.getLocalBounds();
        sceneNode.addChild(map);

        const viewport = new Viewport({
          screenWidth: app.screen.width,
          screenHeight: app.screen.height,
          worldWidth: bounds.width,
          worldHeight: bounds.height,
          events: app.renderer.events,
          passiveWheel: false,
          stopPropagation: true,
        });
        viewport.drag().pinch().wheel();
        app.stage.addChild(viewport);
        viewport.addChild(sceneNode);
        observePane(container, app, viewport);

        setViewers({
          main: {
            main: { app, viewport, sceneNode, egoTexture },
          },
        });
      }
      // console.log("REDRAWHANDLED TO TRUE");
      // dispatch(batchSlice.actions.setReplayerRedrawHandled(true));
    };

    void initApp().catch((error) => {
      if (!cancelled) console.error("Could not initialize Replayer canvases", error);
    });

    return () => {
      cancelled = true;
      for (const observer of paneObservers) observer.disconnect();
      for (const app of apps) {
        app.canvas.removeEventListener("wheel", preventPageScroll);
        app.destroy(false, { children: true });
      }
    };
  }, [canvasLayoutKey, useClusterCanvases, timeOrS]);
  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || event.defaultPrevented ||
        chat.open || askMenu || timeOrS !== "time" ||
        (motionLoading && store.getState().batch.clipPaused) ||
        (event.target instanceof Element && event.target.closest(
          'input, textarea, select, button, [contenteditable], [role="combobox"], [role="slider"], [role="dialog"]',
        ))) return;
      event.preventDefault();
      const paused = !store.getState().batch.clipPaused;
      dispatch(batchSlice.actions.setClipPaused(paused));
      dispatch(interactionSlice.actions.record(panelName + (paused ? ".pause" : ".resume")));
    };
    window.addEventListener("keydown", handleKeyPress);
    return () => {
      window.removeEventListener("keydown", handleKeyPress);
    };
  }, [askMenu, chat.open, dispatch, motionLoading, timeOrS]);

  useEffect(() => {
    globalStorage.ITRI.trialIdForS =
      replayerTraceTrialId ?? selectedTrialIds.value[0];
  }, [selectedTrialIds, replayerTraceTrialId]);

  useEffect(() => {
    if (viewers == null || trajectories == null) return;
    console.log("DRAW AGENTS");

    let trials: Trial[] = batchTrials;
    if (trajectoryAnalysis != null) {
      trials = savedTrials;
    }

    const newViewerData: typeof viewerData = {};

    const criticalityHalfs: {
      [name: string]: { [trialId: string]: number };
    } = { head: {}, tail: {} };

    const criticalityViewMetrics: { [name: string]: number[] } = {
      head: [],
      tail: [],
    };

    for (const egoName of Object.keys(viewers)) {
      newViewerData[egoName] = {};
      for (const [viewerName, viewer] of Object.entries(viewers[egoName])) {
        const viewport = viewer.viewport;
        const sceneNode = viewer.sceneNode;
        const app = viewer.app;
        if (sceneNode.destroyed || viewport.destroyed) continue;

        newViewerData[egoName][viewerName] = {
          agentsData: {},
          tick: (ticker: Ticker) => {},
          shapes: new Container(),
        };

        const agentsData = newViewerData[egoName][viewerName].agentsData;
        const shapes = newViewerData[egoName][viewerName].shapes;
        sceneNode.addChild(shapes);
        const annotationLayer = new Container();
        app.stage.addChild(annotationLayer);
        annotationLayersRef.current[`${egoName}:${viewerName}`] = annotationLayer;

        const metricValueMapping: { [trialId: string]: number } = {};

        function median(values: number[]): number {
          if (values.length === 0) {
            return 0;
          }
          values = [...values].sort((a, b) => a - b);
          const half = Math.floor(values.length / 2);
          return values.length % 2
            ? values[half]
            : (values[half - 1] + values[half]) / 2;
        }
        function average(values: number[]): number {
          if (values.length === 0) {
            return 0;
          }
          let sum = 0;
          values.forEach((v) => (sum += v));
          return sum / values.length;
        }

        const metricViewerRange: {
          [viewrName: string]: { max: number; min: number };
        } = {};

        const egoTrajectories = trajectories[egoName] ?? {};
        const filteredSet = new Set((filteredTrialIds ?? []).map(String));
        for (const [trialIndex, [trialId, trajectory]] of Object.entries(
          egoTrajectories,
        ).entries()) {
          if (
            trajectoryAnalysis != null &&
            filteredSet.size !== 0 &&
            !filteredSet.has(String(trialId))
          ) {
            continue;
          }
          const label =
            clusteringResult != null &&
            egoName in clusteringResult &&
            clusteringResult[egoName] != null
              ? clusteringResult[egoName].data?.[String(trialId)]?.label ??
                clusteringResult[egoName].data?.[trialId]?.label
              : "0";
          if (trajectoryAnalysis != null && label == null) {
            continue;
          }

          const trial = trials?.find((t) => t?.id === Number(trialId));
          const metricValue = trial?.testObjectives?.criticalityMetrics.find(
            (m) => m.keyPerformanceIndicator.id === selectedMetric?.kpi?.id,
          )?.value;
          if (metricValue) {
            metricValueMapping[trialId] = metricValue;
          }
        }

        const metricMedian = median(Object.values(metricValueMapping));
        const metricAverage = average(Object.values(metricValueMapping));
        setMetricMedian(metricMedian);

        const visited = new Set<string>();

        for (const [trialIndex, [trialId, trajectory]] of Object.entries(
          egoTrajectories,
        ).entries()) {
          if (
            trajectoryAnalysis != null &&
            filteredSet.size !== 0 &&
            !filteredSet.has(String(trialId))
          ) {
            continue;
          }

          const label =
            clusteringResult != null &&
            egoName in clusteringResult &&
            clusteringResult[egoName] != null
              ? clusteringResult[egoName].data?.[String(trialId)]?.label ??
                clusteringResult[egoName].data?.[trialId]?.label
              : "0";

          if (trajectoryAnalysis != null && clusteringResult?.[egoName] != null && label == null) {
            continue;
          }

          if (
            // !isBaseline &&
            clusteringResult != null &&
            viewerName !== label &&
            splitMode &&
            viewerMode === "interaction-cluster"
          ) {
            continue;
          }

          const trial = trials?.find((t) => t?.id === Number(trialId));
          const metricValue = trial?.testObjectives?.criticalityMetrics.find(
            (m) => m.keyPerformanceIndicator.id === selectedMetric?.kpi?.id,
          )?.value;

          if (viewerName in criticalityViewMetrics && metricValue != null) {
            criticalityViewMetrics[viewerName].push(metricValue);
            criticalityHalfs[viewerName][trialId] = metricValue;
          }

          const metricColor = metricColorscale(
            ((metricValue ?? 0) - (selectedMetric?.min ?? 0)) /
              ((selectedMetric?.max ?? 1) - (selectedMetric?.min ?? 0)),
          ).hex();
          const passed = trial?.testObjectives?.criticalityMetrics.find(
            (m) =>
              m.keyPerformanceIndicator.id === selectedBoundaryMetric?.kpi?.id,
          )?.passed;
          if (
            // !isBaseline &&
            clusteringResult != null &&
            trajectoryAnalysis != null &&
            splitMode &&
            viewerMode === "pass/fail" &&
            selectedMetric != null &&
            passed != null &&
            ((passed && viewerName === "fail") ||
              (!passed && viewerName == "pass"))
          ) {
            continue;
          }
          // if (clusterInfo[egoName] == null) {
          //   continue;
          // }

          agentsData[trialId] = {};
          const egoTraj = trajectory.trajectory["Ego"];
          const ss = egoTraj.map((i) => i["s_ratio"]);
          for (const [agentIndex, [agentName, agentTraj]] of Object.entries(
            trajectory.trajectory ?? {},
          ).entries()) {
            let color = agentName === "Ego" ? chroma("blue") : chroma("red");
            let alpha = 1.0;

            if (
              // !isBaseline &&
              clusteringResult != null &&
              label != null &&
              clusterInfo != null &&
              clusterInfo[egoName] != null
            ) {
              color = chroma(clusterInfo[egoName][label].color).alpha(alpha);
            }
            if (viewerMode === "pass/fail") {
              color = chroma(
                passed
                  ? theme.palette.success.light
                  : theme.palette.error.light,
              ).alpha(alpha);
            }

            if (
              // !isBaseline &&
              clusteringResult != null &&
              viewerMode === "interaction-cluster" &&
              label != null &&
              clusterInfo != null &&
              clusterInfo[egoName] != null
            ) {
              // alpha = (0.05 * membership) / maxMembership[label];
              // if (membership === maxMembership[label] && !visited.has(label)) {
              //   alpha = 0.75;
              // }
              color = chroma(clusterInfo[egoName][label].color).alpha(alpha);
            }

            if (!(agentName in agentsData[trialId])) {
              const x = agentTraj[0]["x"];
              const y = agentTraj[0]["y"];
              const yaw = agentTraj[0]["yaw"] % PI_2; // Assuming `yaw` is in radians
              let width = agentTraj[0]["width"] ?? 2.2;
              let length = agentTraj[0]["length"] ?? 5.14;

              width = width == 0 ? 2.2 : width;
              length = length == 0 ? 5.14 : length;

              // let agentGraphic: Graphics | Sprite = new Graphics();
              let agentGraphic: Graphics | Sprite = new Sprite(Texture.WHITE);
              let sprite: Sprite | undefined = undefined;
              if (agentName === "Ego") {
                sprite = new Sprite(viewer.egoTexture);
                // sprite.zIndex = 5;
                sprite.alpha = alpha;
                sprite.tint = color.hex();
                sprite.width = length;
                sprite.height = width;
                sprite.anchor.set(0.5);
                // sprite.pivot.set(length / 2, width / 2);
                sprite.position.set(x, y);
                sprite.rotation = yaw + 3.14;
                shapes.addChild(sprite);
                // Camera follow is applied after all trials are built (focus trial).
              } else {
                agentGraphic.width = width;
                agentGraphic.height = length;

                agentGraphic.tint = color.hex();
                agentGraphic.alpha = alpha;
                agentGraphic.anchor.set(0.5);
                agentGraphic.position.set(x, y);
                agentGraphic.rotation = yaw + 3.14 / 2;
                shapes.addChild(agentGraphic);
              }

              agentsData[trialId][agentName] = {
                graphics: agentGraphic,
                sprite,
                getPositionAtTime: (t: number) => {
                  return getPositionAtTime(
                    t,
                    trajectory.time,
                    agentTraj.map((item, index) => {
                      return {
                        x: item.x,
                        y: item.y,
                        yaw: item.yaw,
                        s_ratio: item.s_ratio,
                      };
                    }),
                  );
                },
                getPositionAtS: (s: number) => {
                  return getPositionAtS(
                    s,
                    ss,
                    agentTraj.map((item, index) => {
                      return {
                        x: item.x,
                        y: item.y,
                        yaw: item.yaw,
                        s_ratio: item.s_ratio,
                      };
                    }),
                  );
                },
              };
            }
          }
        }

        const applyCameraFollow = (
          time: number | null,
          sRatio: number | null,
          opts?: { setInitialOrientation?: boolean },
        ) => {
          const focus = cameraFocusRef.current;
          const focusId = resolveReplayerFocusTrial({
            availableTrialIds: Object.keys(agentsData),
            replayerTraceByCluster: focus.replayerTraceByCluster,
            replayerTraceTrialId: focus.replayerTraceTrialId,
            viewerClusterLabel: viewerName,
            clusterAnalysis: focus.clusterAnalysisByEgo?.[egoName] ?? null,
            selectedTrialIds: focus.selectedTrialIds,
            highlightRolesByTrialId: focus.highlightRolesByTrialId,
          });
          if (focusId == null) return;
          const egoAgent = agentsData[focusId]?.["Ego"];
          if (egoAgent == null) return;
          const pos =
            time != null
              ? egoAgent.getPositionAtTime(time)
              : sRatio != null
                ? egoAgent.getPositionAtS(sRatio)
                : null;
          if (pos?.x == null || pos?.y == null) return;
          // Same display as before: map orientation is fixed after framing.
          // Only translate so the focus ego stays centered — do not rotate
          // with ego yaw during playback.
          sceneNode.pivot.set(pos.x, pos.y);
          sceneNode.position.set(0, 0);
          if (opts?.setInitialOrientation) {
            const yaw = pos.yaw ?? 0;
            sceneNode.rotation = -(-yaw + 3.14 / 2);
          }
          viewport.moveCenter(0, 0);
        };

        // Initial framing: match legacy ego-aligned orientation once, then follow
        // by translation only.
        applyCameraFollow(0, null, { setInitialOrientation: true });
        viewport.setZoom(5);

        const update = (time: number, selectedTrial: string | null) => {
          const agentsData = newViewerData[egoName][viewerName].agentsData;
          let selectedPoseDrawn = false;
          for (const [trialId, trialAgents] of Object.entries(agentsData)) {
            for (const [agentName, agent] of Object.entries(trialAgents)) {
              const agentUpdatedPosition = agent.getPositionAtTime(time);
              if (trialId === selectedTrial && agentName === "Ego" && agentUpdatedPosition) {
                selectedPoseDrawn = true;
              }
              agent.graphics.position.set(
                agentUpdatedPosition?.x ?? 10000,
                agentUpdatedPosition?.y ?? 10000,
              );
              agent.graphics.rotation =
                (agentUpdatedPosition?.yaw ?? 0) + 3.14 / 2;
              if (agent.sprite && agentName === "Ego") {
                agent.sprite.position.set(
                  agentUpdatedPosition?.x ?? 10000,
                  agentUpdatedPosition?.y ?? 10000,
                );
                agent.sprite.rotation = (agentUpdatedPosition?.yaw ?? 0) + 3.14;
              }
            }
          }

          applyCameraFollow(time, null);
          return selectedPoseDrawn;
        };
        let drawnTime: number | null = null;
        let drawnRevision = -1;
        const tick = () => {
          if (timeOrS !== "time") return;
          const batch = store.getState().batch;
          const seconds = advanceReplayClock(
            playback.current, performance.now(), batch.clipPaused,
            batch.clipSeekRevision, batch.clipTimeManualOverride ?? 0,
          );
          if (drawnTime === seconds && drawnRevision === batch.clipSeekRevision) return;
          drawnTime = seconds;
          drawnRevision = batch.clipSeekRevision;
          const selected = batch.selectedTrialIds.value;
          const trialId = selected.length === 1 ? String(selected[0]) : null;
          const poseDrawn = update(seconds, trialId);
          if (batchId) {
            recordReplayerTime(batchId, seconds);
            if (trialId && poseDrawn) recordDrawnReplayFrame({ batchId, egoName, trialId, seconds, revision: drawnRevision });
          }
        };
        app.canvas.dataset.replayerEgo = egoName;
        app.ticker.add(tick);

        newViewerData[egoName][viewerName].tick = tick;
      }
    }

    setCriticalityViewAverage({
      tail:
        sum(criticalityViewMetrics["tail"]) /
        criticalityViewMetrics["tail"].length,
      head:
        sum(criticalityViewMetrics["head"]) /
        criticalityViewMetrics["head"].length,
    });

    console.log("Set Viewer Data");
    setViewerData(newViewerData);
    setLoading(false);

    return () => {
      for (const egoName of Object.keys(newViewerData)) {
        for (const [viewerName, item] of Object.entries(
          newViewerData[egoName],
        )) {
          const app = viewers[egoName][viewerName].app;
          app.ticker?.remove(item.tick);
          const layerKey = `${egoName}:${viewerName}`;
          const annotationLayer = annotationLayersRef.current[layerKey];
          if (annotationLayer && !annotationLayer.destroyed) annotationLayer.destroy({ children: true });
          delete annotationLayersRef.current[layerKey];
          for (const trial of Object.values(item.agentsData)) {
            for (const agent of Object.values(trial)) {
              if (!agent.graphics.destroyed) {
                agent.graphics.destroy({ children: true, context: true });
              }
            }
          }
          if (!item.shapes.destroyed) item.shapes.destroy({ children: true, context: true });
        }
      }
    };
  }, [
    trajectories,
    viewers,
    timeOrS,
    batchId,
    showFullTimeline,
    clusteringResult,
    clusterInfo,
    filteredTrialIds,
    // colorMode,
  ]);

  useEffect(() => {
    if (trajectoryAnalysis == null || viewerData == null) {
      return;
    }
    // Selection sources mix string/number trial ids; agentsData keys are always
    // strings. Strict Array.includes hid EVERY car (including the selected one).
    const selected = new Set<string>();
    for (const raw of selectedTrialIds.value) {
      const s = String(raw);
      selected.add(s);
      const n = Number(s);
      if (Number.isFinite(n)) selected.add(String(n));
    }
    const trialSelected = (trialId: string) => {
      if (selected.has(trialId)) return true;
      const n = Number(trialId);
      return Number.isFinite(n) && selected.has(String(n));
    };
    for (const egoName of Object.keys(viewerData)) {
      for (const viewerName of Object.keys(viewerData[egoName])) {
        const agentsData = viewerData[egoName][viewerName].agentsData;
        const paneIds = Object.keys(agentsData);
        // If the selected medoid/trial is not drawn in this pane (wrong ego,
        // not in trajectories, or substitute medoid id), do NOT blank the pane.
        const selectedInPane =
          selected.size === 0 || paneIds.some((id) => trialSelected(id));
        // Safety: if we would dim everyone but no drawn trial matches selection,
        // keep the pane lit (ID namespace mismatch).
        let matchedDrawn = false;
        if (selectedInPane && selected.size > 0) {
          for (const id of paneIds) {
            if (trialSelected(id)) {
              matchedDrawn = true;
              break;
            }
          }
        }
        const dimOthers =
          selectedTrialIds.by !== "" &&
          selected.size > 0 &&
          selectedInPane &&
          matchedDrawn;
        for (const [trialId, item] of Object.entries(agentsData)) {
          let alpha = 0.75;
          if (dimOthers) {
            alpha = trialSelected(String(trialId)) ? 0.75 : 0.0;
          }
          // Keep camera-follow trial(s) visible even if selection alpha dims others.
          const traced = new Set(
            Object.values(
              cameraFocusRef.current.replayerTraceByCluster ?? {},
            ).map(String),
          );
          if (replayerTraceTrialId != null) {
            traced.add(String(replayerTraceTrialId));
            const n = Number(replayerTraceTrialId);
            if (Number.isFinite(n)) traced.add(String(n));
          }
          if (traced.has(String(trialId)) || traced.has(String(Number(trialId)))) {
            alpha = Math.max(alpha, 0.85);
          }
          for (const agent of Object.values(item)) {
            agent.graphics.alpha = alpha;
            if (agent.sprite) {
              agent.sprite.alpha = alpha;
            }
          }
        }
      }
    }
  }, [selectedTrialIds, viewerData, clipTimePaused, replayerTraceTrialId, replayerTraceByCluster, timeOrS]);

  // Keep screen-space cards attached to the vehicle even while playback is paused.
  useEffect(() => {
    const cleanup: (() => void)[] = [];
    for (const [egoName, panes] of Object.entries(viewerData ?? {})) {
      for (const [viewerName, pane] of Object.entries(panes)) {
        const layer = annotationLayersRef.current[`${egoName}:${viewerName}`];
        const viewer = viewers?.[egoName]?.[viewerName];
        if (!layer || layer.destroyed || !viewer) continue;
        const { app, viewport, sceneNode } = viewer;
        const chosen = activeTimeline ? annotationsByTrial[activeTimeline.trialId] : undefined;
        const fallback = Object.values(annotationsByTrial).find((item) => pane.agentsData[String(item.trial_id)]);
        const document = chosen && pane.agentsData[String(chosen.trial_id)] ? chosen : fallback;
        const trial = document && pane.agentsData[String(document.trial_id)];
        const records = document?.annotations ?? [];
        let previousTransform = "";
        const draw = () => {
          if (layer.destroyed || viewport.destroyed) return;
          const { width, height } = app.renderer.screen;
          const transform = [viewport.x, viewport.y, viewport.scale.x, viewport.scale.y,
            sceneNode.pivot.x, sceneNode.pivot.y, sceneNode.rotation, width, height].join(":");
          if (transform === previousTransform) return;
          previousTransform = transform;
          for (const child of layer.removeChildren()) child.destroy({ children: true });
          app.canvas.dataset.actionLabels = "";
          if (!showActorCards || timeOrS !== "time" || !document || !trial) return;
          // Reserve the top row for Replayer controls and the optional summary.
          const occupied = [48, 48];
          const rendered: string[] = [];
          for (const [name, agent] of Object.entries(trial)) {
            const graphic = agent.sprite ?? agent.graphics;
            if (graphic.destroyed || graphic.alpha === 0 || !agent.getPositionAtTime(displayTimeSec)) continue;
            const actor = graphic.getGlobalPosition();
            if (actor.x < 0 || actor.y < 0 || actor.x > width || actor.y > height) continue;
            const actorRecords = records.filter((item) => item.actor.name === name);
            const spans = actorRecords.filter((item) => item.end_time > item.start_time);
            const current = spans.findLast((item) =>
              displayTimeSec >= item.start_time && displayTimeSec < item.end_time);
            const ended = current ? undefined : spans.findLast((item) =>
              displayTimeSec >= item.end_time && displayTimeSec < item.end_time + ACTION_TRANSITION_SECONDS);
            const recentEvents = actorRecords.filter((item) =>
              item.end_time === item.start_time && displayTimeSec >= item.start_time &&
              displayTimeSec < item.start_time + EVENT_CONTEXT_SECONDS);
            const latestTime = Math.max(...recentEvents.map((item) => item.start_time));
            const latestEvents = recentEvents.filter((item) => item.start_time === latestTime);
            const event = latestEvents.find((item) => item.verb === "collision")
              ?? latestEvents.find((item) => item.evidence.action === "NEAR_MISS") ?? latestEvents[0];
            const action = current ?? ended;
            const first = event ?? action;
            const behavior = action ? `${ended ? "Ended: " : ""}${action.short_label}` : "No labelled manoeuvre";
            const interval = action && `${action.start_time.toFixed(1)}–${action.end_time.toFixed(1)} s`;
            const actionMetrics = action && compactMetrics(action);
            const eventMetrics = event && compactMetrics(event);
            const contextTime = event?.start_time ?? ended?.end_time ?? action?.start_time;
            const position = contextTime == null ? null : agent.getPositionAtTime(contextTime);
            let context: string | undefined;
            if (position && contextTime != null && (event || (action && action.verb !== "stopped"))) {
              const neighbours = Object.entries(trial).flatMap(([otherName, other]) => {
                if (otherName === name || (event && name !== "Ego" && otherName !== "Ego")) return [];
                const point = other.getPositionAtTime(contextTime);
                return point ? [{ name: otherName, distance: Math.hypot(point.x - position.x, point.y - position.y) }] : [];
              });
              const nearest = neighbours.sort((a, b) => a.distance - b.distance)[0];
              if (nearest) {
                context = `${nearest.name} · ${nearest.distance.toFixed(1)} m centre gap at ${contextTime.toFixed(1)} s`;
              }
            }
            const lines = [
              interval ? `${behavior} · ${interval}` : behavior,
              actionMetrics,
              event && `${event.short_label}${event.verb === "conflict" && name !== "Ego" ? " with Ego" : ""} at ${event.start_time.toFixed(2)} s`,
              eventMetrics || context,
            ].filter(Boolean);
            const textWidth = Math.max(30, Math.min(228, width / 2 - 24));
            const title = new Text({ text: name, style: { fill: "#193653", fontSize: 14, fontWeight: "bold" } });
            const body = new Text({
              text: lines.join("\n"),
              style: { fill: "#203149", fontSize: 13, lineHeight: 18, wordWrap: true, wordWrapWidth: textWidth },
            });
            const label = new Container({
              eventMode: first ? "static" : "none",
              cursor: first ? "pointer" : "default",
            });
            body.y = title.height + 4;
            label.addChild(title, body);
            const w = Math.min(244, width / 2 - 10), h = label.height + 16;
            const preferred = actorCardSide === "right" ? 1 : actorCardSide === "left" ? 0 : name === "Ego" ? 0 : 1;
            const side = (actorCardSide === "auto" ? [preferred, 1 - preferred] : [preferred]).find((index) =>
              occupied[index] + h <= height - 8 && w < width / 2 - 8);
            if (side == null) { label.destroy({ children: true }); continue; }
            const x = side === 0 ? 8 : width - w - 8;
            const y = occupied[side];
            occupied[side] += h + 7;
            const card = new Graphics()
              .moveTo(actor.x, actor.y).lineTo(side === 0 ? x + w : x, y + h / 2)
              .stroke({ color: "#6b8296", width: 1, alpha: 0.42 })
              .roundRect(x, y, w, h, 8).fill({ color: "#f8fbff", alpha: 0.96 })
              .stroke({ color: "#aab9c8", width: 1 });
            label.position.set(x + 8, y + 7);
            label.hitArea = new Rectangle(-8, -7, w, h);
            if (first) label.on("pointertap", () => {
              if (batchId) recordReplayerActor({ batchId, egoName, run: document.run, trialId: String(document.trial_id), trackId: String(first.actor.track_id) });
              setSelectedAnnotation({
                ...first, evidenceUrl: document.evidenceUrl, capability: document.capability, visibility: document.visibility,
              });
            });
            layer.addChild(card, label);
            rendered.push(`${name}: ${behavior}${event ? ` · ${event.short_label}` : ""}`);
          }
          app.canvas.dataset.actionLabels = rendered.join(" | ");
        };
        draw();
        app.ticker.add(draw);
        cleanup.push(() => app.ticker?.remove(draw));
      }
    }
    return () => cleanup.forEach((remove) => remove());
  }, [annotationsByTrial, activeTimeline, batchId, displayTimeSec, timeOrS, viewerData, viewers, selectedTrialIds, showActorCards, actorCardSide]);

  // Recenter on the focus ego when the right-click trace target changes (paused).
  useEffect(() => {
    if (viewerData == null || viewers == null || timeOrS !== "time") return;
    if (!clipTimePaused) return;
    const time = currentPlayhead();
    for (const egoName of Object.keys(viewerData)) {
      for (const viewerName of Object.keys(viewerData[egoName])) {
        const agentsData = viewerData[egoName][viewerName].agentsData;
        const viewer = viewers[egoName]?.[viewerName];
        if (!viewer || viewer.sceneNode.destroyed || viewer.viewport.destroyed) continue;
        const focus = cameraFocusRef.current;
        const focusId = resolveReplayerFocusTrial({
          availableTrialIds: Object.keys(agentsData),
          replayerTraceByCluster: focus.replayerTraceByCluster,
          replayerTraceTrialId: focus.replayerTraceTrialId,
          viewerClusterLabel: viewerName,
          clusterAnalysis: focus.clusterAnalysisByEgo?.[egoName] ?? null,
          selectedTrialIds: focus.selectedTrialIds,
          highlightRolesByTrialId: focus.highlightRolesByTrialId,
        });
        if (focusId == null) continue;
        const egoAgent = agentsData[focusId]?.["Ego"];
        if (egoAgent == null) continue;
        const pos = egoAgent.getPositionAtTime(time);
        if (pos?.x == null || pos?.y == null) continue;
        viewer.sceneNode.pivot.set(pos.x, pos.y);
        viewer.sceneNode.position.set(0, 0);
        // Keep framing orientation — do not rewrite rotation on follow.
        viewer.viewport.moveCenter(0, 0);
      }
    }
  }, [
    replayerTraceTrialId,
    replayerTraceByCluster,
    viewerData,
    viewers,
    clipTimePaused,
    timeOrS,
    clipTimeManualOverride,
  ]);

  useEffect(() => {
    if (viewerData == null || timeOrS === "time") {
      return;
    }
    for (const egoName of Object.keys(viewerData)) {
      for (const viewerName of Object.keys(viewerData[egoName])) {
        const agentsData = viewerData[egoName][viewerName].agentsData;
        for (const [trialId, trialAgents] of Object.entries(agentsData)) {
          for (const [agentName, agent] of Object.entries(trialAgents)) {
            const agentUpdatedPosition = agent.getPositionAtS(sliderSRatio);
            agent.graphics.position.set(
              agentUpdatedPosition?.x ?? 10000,
              agentUpdatedPosition?.y ?? 10000,
            );
            agent.graphics.rotation =
              (agentUpdatedPosition?.yaw ?? 0) + 3.14 / 2;
            if (agent.sprite && agentName === "Ego") {
              agent.sprite.position.set(
                agentUpdatedPosition?.x ?? 10000,
                agentUpdatedPosition?.y ?? 10000,
              );
              agent.sprite.rotation = (agentUpdatedPosition?.yaw ?? 0) + 3.14;
            }
          }
        }

        const viewer = viewers?.[egoName]?.[viewerName];
        if (viewer == null) continue;
        const focus = cameraFocusRef.current;
        const focusId = resolveReplayerFocusTrial({
          availableTrialIds: Object.keys(agentsData),
          replayerTraceByCluster: focus.replayerTraceByCluster,
          replayerTraceTrialId: focus.replayerTraceTrialId,
          viewerClusterLabel: viewerName,
          clusterAnalysis: focus.clusterAnalysisByEgo?.[egoName] ?? null,
          selectedTrialIds: focus.selectedTrialIds,
          highlightRolesByTrialId: focus.highlightRolesByTrialId,
        });
        if (focusId == null) continue;
        const egoAgent = agentsData[focusId]?.["Ego"];
        if (egoAgent == null) continue;
        const pos = egoAgent.getPositionAtS(sliderSRatio);
        if (pos?.x == null || pos?.y == null) continue;
        viewer.sceneNode.pivot.set(pos.x, pos.y);
        viewer.sceneNode.position.set(0, 0);
        // Keep framing orientation — do not rewrite rotation on follow.
        viewer.viewport.moveCenter(0, 0);
      }
    }
  }, [viewerData, sliderSRatio, viewers, timeOrS, replayerTraceByCluster]);

  let canvases: ReactNode = null;
  if (
    // !isBaseline &&
    clusteringResult != null &&
    splitMode &&
    viewerMode === "interaction-cluster"
    // clusterInfo != null
  ) {
    let totalWindowsCount = 0;

    for (const egoName of Object.keys(trajectoryAnalysis ?? {})) {
      if (clusterInfo == null) {
        totalWindowsCount += 1;
        break;
      }
      for (const label in clusterInfo[egoName]) {
        if (isClusterWindowVisible(egoName, label)) {
          totalWindowsCount += 1;
        }
      }
    }
    // canvases = Object.keys(clusterInfo ?? ["ITRI", "ITRILatest"]).map(
    // canvases = ["ITRILatest", "ITRI"].map((egoName) => {

    canvases = egos.map((egoName) => {
      let egoClusterInfo: ClusterInfo = { "0": { count: 0, color: "black" } };
      if (clusterInfo != null && clusterInfo[egoName] != null) {
        egoClusterInfo = clusterInfo[egoName];
      }

      let windowsCount = 0;
      for (const label in egoClusterInfo) {
        if (clusteringResult == null || clusterCounter[egoName] == null) {
          windowsCount += 1;
          break;
        }
        if (isClusterWindowVisible(egoName, label)) {
          windowsCount += 1;
        }
      }

      const useMultiColumnLayout = containerAspect > 1.35 && windowsCount >= 2;
      const gridColumns = useMultiColumnLayout ? windowsCount : 1;
      const gridRows = Math.max(1, Math.ceil(windowsCount / gridColumns));

      return (
        <Box
          key={egoName}
          sx={{
            flex: 1,
            boxSizing: "border-box",
            position: "relative",
            display: "grid",
            gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${gridRows}, minmax(0, 1fr))`,
            gap: useMultiColumnLayout ? 0.5 : 0,
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          {/* <Typography */}
          {/*   sx={{ */}
          {/*     position: "absolute", */}
          {/*     left: "3px", */}
          {/*     top: 0, */}
          {/*     zIndex: 100, */}
          {/*     display: */}
          {/*       Object.keys(trajectoryAnalysis ?? {}).length === 1 */}
          {/*         ? "none" */}
          {/*         : "initial", */}
          {/*   }} */}
          {/* > */}
          {/*   {egoName} */}
          {/* </Typography> */}
          {Object.keys(egoClusterInfo ?? {}).map((label) => {
            const color =
              egoClusterInfo && label in egoClusterInfo
                ? egoClusterInfo[label].color
                : "text.primary";
            const canvasScale = totalWindowsCount >= 3 ? 0.98 : 0.99;
            return (
              <Stack
                key={label}
                id={`replayer-${egoName}-cluster${label}-canvas-container`}
                sx={{
                  display: isClusterWindowVisible(egoName, label)
                    ? "inherit"
                    : "none",
                  overflow: "hidden",
                  minHeight: 0,
                  height: "100%",
                  position: "relative",
                }}
                alignItems="stretch"
              >
                {/* Canvas fills the entire cluster window. */}
                <Stack
                  sx={{ position: "absolute", inset: 0 }}
                  alignItems="center"
                  justifyContent="center"
                >
                  {/* Recreate the canvas when the layout effect replaces its Pixi renderer. */}
                  <canvas
                    key={`${canvasLayoutKey}:${timeOrS}`}
                    style={{
                      display: "block",
                      minHeight: 0,
                      transform: `scale(${canvasScale.toFixed(2)})`,
                      height: "100%",
                      width: "100%",
                    }}
                    id={`replayer-${egoName}-cluster${label}-canvas`}
                  ></canvas>
                </Stack>

                {/* Colored border framing the ENTIRE cluster window. */}
                <Stack
                  sx={{
                    boxShadow: `inset 0px 0px 0px 10px ${color}`,
                    position: "absolute",
                    width: "100%",
                    height: "99.9%",
                    zIndex: 10,
                    top: 0,
                    left: 0,
                    pointerEvents: "none",
                  }}
                />

                {/* Caption selector (top-right) + text box below; Motive button bottom-right.
                    Size to content with maxHeight (do NOT pin top+bottom — that stretched a
                    full-height overlay over the map/heatmap in short stacked frames). */}
                {(() => {
                  const panelKey = `${egoName}:${label}`;
                  const captionOptions = listClusterCaptions(egoName, label);
                  const panelCaption = getClusterCaption(egoName, label);
                  if (!showClusterSummary || !panelCaption || timeOrS !== "time") return null;
                  const motiveKey = panelKey;
                  const hasSelector = captionOptions.length > 1;
                  const hasMotive = Boolean(panelCaption.motiveSummary);
                  return (
                    <>
                      <Box
                        sx={{
                          position: "absolute",
                          top: 10,
                          right: 16,
                          width: 280,
                          maxWidth: "48%",
                          // Cap to this frame only; leave room for Motive / Contrast.
                          maxHeight: hasMotive
                            ? "calc(100% - 56px)"
                            : "calc(100% - 12px)",
                          overflowY: "auto",
                          overflowX: "hidden",
                          zIndex: 22,
                          pointerEvents: "auto",
                        }}
                      >
                        {hasSelector && (
                          <Button
                            size="small"
                            variant="contained"
                            endIcon={<ArrowDropDown />}
                            onClick={(e) =>
                              setCaptionMenu({
                                panelKey,
                                egoName,
                                clusterLabel: label,
                                anchor: e.currentTarget,
                              })
                            }
                            sx={{
                              mb: 0.75,
                              position: "sticky",
                              top: 0,
                              zIndex: 1,
                              width: "100%",
                              justifyContent: "space-between",
                              textTransform: "none",
                              fontSize: 11,
                              py: 0.25,
                              bgcolor: "rgba(20,20,20,0.82)",
                              color: "#fff",
                              "&:hover": { bgcolor: "rgba(40,40,40,0.9)" },
                            }}
                          >
                            {panelCaption.optionLabel}
                          </Button>
                        )}
                        <EgoTimelineBox
                          summary={panelCaption.summary}
                          timeSec={displayTimeSec}
                          title={panelCaption.title}
                          variant="chat"
                          borderColor={color}
                          compact
                          {...egoKinematicsFor(egoName, panelCaption.trialId)}
                        />
                      </Box>
                      {hasMotive && (
                        <Button
                          size="small"
                          variant="contained"
                          onClick={() =>
                            setMotiveOpen({
                              key: motiveKey,
                              title: panelCaption.title,
                              text: panelCaption.motiveSummary as string,
                            })
                          }
                          sx={{
                            position: "absolute",
                            bottom: 16,
                            right: 16,
                            zIndex: 21,
                            pointerEvents: "auto",
                          }}
                        >
                          {panelCaption.narrativeKind === "contrast"
                            ? "Contrast explanation"
                            : "Motive summary"}
                        </Button>
                      )}
                    </>
                  );
                })()}
              </Stack>
            );
          })}
        </Box>
      );
    });
  } else {
    canvases = (
      <Stack sx={{ width: "100%", flex: 1, minHeight: 0, position: "relative" }}>
        <Box ref={mainCanvasContainerRef} sx={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          <canvas key={`${canvasLayoutKey}:${timeOrS}`} id="replayer-main-main-canvas" ref={canvasRef} style={{ display: "block" }} />
        </Box>
        {showClusterSummary && firstActiveCaption && timeOrS === "time" && (
          <>
            <Box
              sx={{
                position: "absolute",
                top: 16,
                right: 20,
                width: 400,
                maxWidth: "48%",
                maxHeight: firstActiveCaption.motiveSummary
                  ? "calc(100% - 64px)"
                  : "calc(100% - 16px)",
                overflowY: "auto",
                overflowX: "hidden",
                zIndex: 20,
                pointerEvents: "auto",
              }}
            >
              <EgoTimelineBox
                summary={firstActiveCaption.summary}
                timeSec={displayTimeSec}
                title={firstActiveCaption.title}
                variant="chat"
                borderColor="#888"
                compact
                {...egoKinematicsFor(
                  firstActiveCaption.egoName,
                  firstActiveCaption.trialId,
                )}
              />
            </Box>
            {firstActiveCaption.motiveSummary && (
              <Button
                size="small"
                variant="contained"
                onClick={() =>
                  setMotiveOpen({
                    key: "main",
                    title: firstActiveCaption.title,
                    text: firstActiveCaption.motiveSummary as string,
                  })
                }
                sx={{
                  position: "absolute",
                  bottom: 56,
                  right: 16,
                  zIndex: 21,
                }}
              >
                {firstActiveCaption.narrativeKind === "contrast"
                  ? "Contrast explanation"
                  : "Motive summary"}
              </Button>
            )}
          </>
        )}
      </Stack>
    );
  }

  const matchingTrajectories = comparisonTrialId
    ? Object.entries(trajectories ?? {}).flatMap(([ego, bucket]) => {
        const trajectory = bucket[comparisonTrialId];
        // Older motion archives put the trial ID on the dictionary key only.
        return trajectory && (trajectory.trialId == null || String(trajectory.trialId) === comparisonTrialId)
          ? [{ ego, trajectory }] : [];
      })
    : [];
  const comparisonTrajectory = matchingTrajectories.length === 1 ? matchingTrajectories[0] : null;
  const indexedCases = Object.entries(clusterAnalysisByEgo ?? {}).filter(([, context]) =>
    Object.values(context?.medoids ?? {}).some((trial) => String(trial) === comparisonTrialId));
  const savedEgos = Object.entries(trajectoryAnalysis ?? {}).filter(([, analysis]) =>
    comparisonTrialId && Object.hasOwn(analysis?.trials ?? {}, comparisonTrialId));
  const assessmentEgo = comparisonTrajectory?.ego ??
    (indexedCases.length === 1 ? indexedCases[0][0] : savedEgos.length === 1 ? savedEgos[0][0] : undefined);
  const assessmentRun = assessmentEgo ? clusterAnalysisByEgo?.[assessmentEgo]?.folder : undefined;
  const hasVerifiedAssessmentArchive = pinnedMotion && assessmentEgo === "ITRI";
  return (
    <Stack
      component="div"
      ref={containerRef}
      onContextMenu={(event) => {
        if (!(event.target instanceof HTMLCanvasElement)) return;
        const prompt = captureReplayPrompt(event.target.dataset.replayerEgo);
        if (!prompt) return;
        event.preventDefault();
        dispatch(batchSlice.actions.setClipPaused(true));
        setAskMenu({ left: event.clientX, top: event.clientY, prompt });
      }}
      sx={{ width: "100%", height: "100%", overflow: "hidden" }}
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
      <Box sx={{ display: "flex", flex: 1, minHeight: 0, flexDirection: "row" }}>
        <Stack sx={{ flex: 1, minWidth: 0, minHeight: 0 }}>{canvases}</Stack>
        {showConditional && <Stack component="aside" aria-label="Liability attribution" spacing={1.5}
          sx={{ p: 2, overflow: "hidden", flexShrink: 0, minHeight: 0, width: attributionWidth,
            boxSizing: "border-box", borderLeft: 1, borderColor: "divider",
            backgroundColor: "background.paper" }}>
          <Typography sx={{ fontSize: 13, fontWeight: 600, color: "#555555", flexShrink: 0 }}>Liability attribution</Typography>
          {comparisonTrialId && batchId && matchingTrajectories.length <= 1 &&
            (comparisonTrajectory || (hasVerifiedAssessmentArchive && assessmentRun))
            ? <TrialAssessment key={`${batchId}:${assessmentEgo}:${assessmentRun}:${comparisonTrialId}`}
                trial={comparisonTrialId} batch={String(batchId)} ego={assessmentEgo} run={assessmentRun}
                trajectory={hasVerifiedAssessmentArchive ? undefined : comparisonTrajectory?.trajectory}
                archivedMotion={hasVerifiedAssessmentArchive}
                onTimeline={receiveTrialTimeline}
                jumpHint={timeOrS !== "time" ? "Switch Replayer to Time to jump to an event."
                  : durationMode !== "full" ? "Switch to the full replay to jump to an event."
                    : !comparisonTrajectory ? "Replay jumps are available once this trial’s motion loads." : undefined}
                seek={timeOrS === "time" && durationMode === "full" && timelineMaxSec > 0 && comparisonTrajectory
                  ? (time) => {
                      if (time >= 0 && time <= timelineMaxSec) seekTo(time);
                    } : undefined} />
            : <Typography variant="body2">
                {!comparisonTrialId ? "Select one trial in Parameter Space or Clustering." : motionLoading
                  ? "Waiting for the selected trial’s motion." : matchingTrajectories.length > 1
                    ? "The selection matches multiple motion sources." : "Replay motion is unavailable for this trial."}
              </Typography>}
        </Stack>}
      </Box>
      {motionLoading && (
        <Typography role="status" variant="caption" color="text.secondary" sx={{ display: "block", px: 1 }}>
          {comparisonTrajectory ? "Loading the remaining motion data." : "Loading motion data."}
        </Typography>
      )}
      {motionCoverage.length > 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", px: 1 }}>
          {motionCoverage.join(" ")}
        </Typography>
      )}
      <Menu open={askMenu !== null} onClose={() => setAskMenu(null)} anchorReference="anchorPosition"
        anchorPosition={askMenu ?? undefined}>
        <MenuItem onClick={() => {
          if (!askMenu) return;
          chat.setReplayerPrompt(askMenu.prompt);
          chat.setOpen(true);
          setAskMenu(null);
        }}>Ask about this moment</MenuItem>
      </Menu>

      <Stack direction="row" gap={1} sx={{ px: 1, flexShrink: 0 }}>
        {timeOrS === "time" && (
          <Button size="small" disabled={motionLoading && clipTimePaused && !comparisonTrajectory} startIcon={clipTimePaused ? <PlayArrow /> : <Pause />}
            onClick={() => dispatch(batchSlice.actions.setClipPaused(!store.getState().batch.clipPaused))}>
            {clipTimePaused ? "Play" : "Pause"}
          </Button>
        )}
        <Button size="small" onClick={() => {
          dispatch(batchSlice.actions.setClipPaused(true));
          chat.setReplayerPrompt(captureReplayPrompt());
          chat.setOpen(true);
        }}>Ask about this moment</Button>
        <ToggleButton size="small" value="actor-cards" selected={showActorCards}
          onChange={() => setShowActorCards((visible) => !visible)}>Vehicle cards</ToggleButton>
        <ToggleButton size="small" value="conditional-analysis" selected={showConditional}
          onChange={() => {
            dispatch(batchSlice.actions.setClipPaused(true));
            setShowConditional((visible) => !visible);
          }}>Liability attribution</ToggleButton>
        {showActorCards && <ToggleButtonGroup size="small" exclusive value={actorCardSide}
          aria-label="Vehicle card placement" onChange={(_, side) => { if (side) setActorCardSide(side); }}>
          <ToggleButton value="auto">Auto</ToggleButton>
          <ToggleButton value="left">Left</ToggleButton>
          <ToggleButton value="right">Right</ToggleButton>
        </ToggleButtonGroup>}
        <ToggleButton size="small" value="cluster-summary" selected={showClusterSummary}
          onChange={() => setShowClusterSummary((visible) => !visible)}>Cluster summary</ToggleButton>
      </Stack>
      <Stack
        sx={{
          width: "100%",
          flexShrink: 0,
          position: "relative",
        }}
      >
        <Box
          sx={{
            position: "absolute",
            top: "-3.5px",
            marginLeft: `${(5 / 8) * 99}%`,
            width: `${(3 / 8) * 99}%`,
            height: "7px",
            backgroundColor: "text.disabled",
            pointerEvents: "none",
            display:
              durationMode == "full" || showFullTimeline ? "none" : "inherit",
          }}
        />
        {timelineOptions.length > 0 && <Stack direction="row" alignItems="center" gap={1} sx={{ px: 1, pt: 0.5, flexWrap: "wrap" }}>
          {enabledTimelines.map((option) => <Stack key={option.trialId} direction="row" alignItems="center" gap={0.5}>
            <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: option.color, boxShadow: "0 0 0 1px rgba(0,0,0,0.35)" }} />
            <Typography variant="caption">{option.clusterLabel ? `C${option.clusterLabel} · ` : ""}Trial {option.trialId}{option.medoid ? " (medoid)" : ""}</Typography>
          </Stack>)}
          <Button size="small" endIcon={<ArrowDropDown />}
            aria-haspopup="menu" aria-expanded={Boolean(timelineMenu)} onClick={(event) => setTimelineMenu(event.currentTarget)}>
            Timelines
          </Button>
        </Stack>}
        <Menu anchorEl={timelineMenu} open={Boolean(timelineMenu)} onClose={() => setTimelineMenu(null)}>
          {timelineOptions.map((option, index) => {
            const showCluster = index === 0 || timelineOptions[index - 1].clusterLabel !== option.clusterLabel;
            return [
              showCluster ? <ListSubheader key={`cluster-${option.clusterLabel || "trial"}`} sx={{ lineHeight: "32px" }}>
                {option.clusterLabel ? `Cluster ${option.clusterLabel}` : "Trial"}
              </ListSubheader> : null,
              <MenuItem key={option.trialId} onClick={() => setTimelineEnabled((current) => ({
                ...current, [option.trialId]: !current[option.trialId],
              }))}>
                <Checkbox size="small" checked={!!timelineEnabled[option.trialId]} tabIndex={-1}
                  sx={{ p: 0.5, mr: 1, pointerEvents: "none" }} />
                <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: option.color, mr: 1 }} />
                Trial {option.trialId}{option.medoid ? " · medoid" : ""}
              </MenuItem>,
            ];
          })}
        </Menu>
        <Box sx={{ position: "relative", width: "99%", minHeight: 28 }}>
          <Slider
            aria-label={timeOrS === "time" ? "Replay time" : "Replay distance"}
            value={timeOrS === "time"
              ? (timelineMaxSec > 0 ? Math.min(100, (displayTimeSec / timelineMaxSec) * 100) : 0)
              : sliderSRatio * 100}
            sx={{ width: "100%", p: 0 }}
            step={0.001}
            max={100}
            onChange={(_, value) => {
              if (typeof value !== "number") return;
              if (timeOrS === "time") {
                if (timelineMaxSec <= 0) return;
                dispatch(interactionSlice.actions.record(panelName + ".time_slider"));
                seekTo((value / 100) * timelineMaxSec);
              } else {
                setSliderSRatio(value / 100);
              }
            }}
          />
          {timeOrS === "time" && timelineMaxSec > 0 && timelineMarkers.length > 0 && (
            <Box
              sx={{
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                zIndex: 2,
              }}
            >
              {timelineMarkers.map((marker) => (
                <Tooltip
                  key={marker.key}
                  title={marker.kind === "selected-trial" ? `${marker.title} · ${marker.t.toFixed(2)} s · ${marker.text}` : `${marker.t.toFixed(2)} s`}
                  placement="top"
                >
                  <Box
                    component="button"
                    type="button"
                    aria-label={`Jump to ${marker.t.toFixed(2)} seconds${marker.kind === "selected-trial" ? `: ${marker.text}` : ""}`}
                    onClick={() => seekTo(Math.min(marker.t, timelineMaxSec))}
                    sx={{
                      position: "absolute",
                      left: `${Math.min(
                        99,
                        Math.max(0, (marker.t / timelineMaxSec) * 99),
                      )}%`,
                      top: "50%",
                      width: 12,
                      height: 12,
                      p: 0,
                      borderRadius: marker.shape === "circle" ? "50%" : "2px",
                      border: "2px solid white",
                      bgcolor: marker.color,
                      boxShadow: "0 0 0 1px rgba(0,0,0,0.45)",
                      cursor: "pointer",
                      pointerEvents: "auto",
                      "&:hover": {
                        transform: `translate(-50%, calc(-50% + ${(marker.lane - (marker.laneSpan - 1) / 2) * 10}px)) ${
                          marker.shape === "diamond" ? "rotate(45deg) " : ""
                        }scale(1.35)`,
                      },
                      transform:
                        marker.shape === "diamond"
                          ? `translate(-50%, calc(-50% + ${(marker.lane - (marker.laneSpan - 1) / 2) * 10}px)) rotate(45deg)`
                          : `translate(-50%, calc(-50% + ${(marker.lane - (marker.laneSpan - 1) / 2) * 10}px))`,
                    }}
                  />
                </Tooltip>
              ))}
            </Box>
          )}
        </Box>
        {pausedTrialEvent && <Typography variant="caption" sx={{ px: 1 }}>
          {pausedTrialEvent.title} · {pausedTrialEvent.t.toFixed(2)} s · {pausedTrialEvent.text}
        </Typography>}
        <Stack direction="row" alignItems="center" sx={{ width: "100%", pr: 1 }}>
          {timeOrS === "time" ? (
            <>
              <Typography
                fontWeight="bold"
                id="clip-time-typography"
                sx={{ pl: 0.5, fontSize: "20px", flexGrow: 1 }}
              >
                {displayTimeSec.toFixed(3)}
              </Typography>
            </>
          ) : (
            <>
              <Typography fontWeight="bold" sx={{ pl: 0.5, fontSize: "20px" }}>
                S Ratio:
              </Typography>
              <Typography
                fontWeight="bold"
                ref={sTypographyRef}
                id="clip-s-typography"
                sx={{ pl: 0.5, fontSize: "20px" }}
              >
                {`${sliderSRatio.toFixed(4)}`}
              </Typography>
            </>
          )}
        </Stack>
      </Stack>

      <Menu
        anchorEl={captionMenu?.anchor ?? null}
        open={captionMenu != null}
        onClose={() => setCaptionMenu(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {(captionMenu
          ? listClusterCaptions(captionMenu.egoName, captionMenu.clusterLabel)
          : []
        ).map((opt) => {
          const selectedId =
            (captionMenu && captionChoiceByPanel[captionMenu.panelKey]) ||
            (captionMenu
              ? getClusterCaption(captionMenu.egoName, captionMenu.clusterLabel)
                  ?.optionId
              : undefined);
          return (
            <MenuItem
              key={opt.optionId}
              selected={selectedId === opt.optionId}
              onClick={() => {
                if (!captionMenu) return;
                setCaptionChoiceByPanel((prev) => ({
                  ...prev,
                  [captionMenu.panelKey]: opt.optionId,
                }));
                setCaptionMenu(null);
              }}
            >
              {opt.optionLabel}
            </MenuItem>
          );
        })}
      </Menu>

      <Dialog
        open={motiveOpen != null}
        onClose={() => setMotiveOpen(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{motiveOpen?.title ?? "Motive summary"}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
            {motiveOpen?.text ?? ""}
          </Typography>
        </DialogContent>
      </Dialog>

      <Dialog
        open={selectedAnnotation != null}
        onClose={() => setSelectedAnnotation(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Evidence — {selectedAnnotation?.short_label ?? "annotation"}</DialogTitle>
        <DialogContent>
          {selectedAnnotation && (
            <Stack spacing={1.25} sx={{ pt: 0.5 }}>
              <Typography variant="body2">
                <b>Actor:</b> {selectedAnnotation.actor.name} (track {selectedAnnotation.actor.track_id}; {selectedAnnotation.actor.role})
              </Typography>
              <Typography variant="body2">
                <b>Interval:</b> {selectedAnnotation.start_time.toFixed(2)}–{selectedAnnotation.end_time.toFixed(2)} s
              </Typography>
              <Typography variant="body2">
                <b>Evidence:</b> {selectedAnnotation.evidence.status} from {selectedAnnotation.evidence.source} via {selectedAnnotation.evidence.method}.
              </Typography>
              <Typography variant="body2">
                Capability {selectedAnnotation.capability?.verdict ?? "unavailable"} · Detection {selectedAnnotation.capability?.detection ?? "unavailable"} · Visibility {selectedAnnotation.visibility ?? "unavailable"}
              </Typography>
              <Typography variant="body2">Causal relationship unavailable</Typography>
              <Stack direction="row" gap={2}>
                <a href={selectedAnnotation.evidenceUrl + "&kind=action"} target="_blank" rel="noreferrer">Action source</a>
                {selectedAnnotation.capability && <a href={selectedAnnotation.evidenceUrl + "&kind=capability"} target="_blank" rel="noreferrer">Capability source</a>}
                {selectedAnnotation.visibility && <a href={selectedAnnotation.evidenceUrl + "&kind=visibility"} target="_blank" rel="noreferrer">Visibility source</a>}
              </Stack>
              {selectedAnnotation.measurements.length > 0 && (
                <Box>
                  <Typography variant="subtitle2">Measurements</Typography>
                  {selectedAnnotation.measurements.map((measurement) => (
                    <Typography key={measurement.key} variant="body2">
                      {measurement.key}: {measurement.value} {measurement.unit} ({measurement.status})
                    </Typography>
                  ))}
                </Box>
              )}
              <Typography variant="caption" color="text.secondary">
                This label describes a deterministic action event. It is not a perception, intent, legal-responsibility, certification, or avoidability conclusion.
              </Typography>
            </Stack>
          )}
        </DialogContent>
      </Dialog>

      <Stack direction="row" sx={{ position: "absolute" }}>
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
          {viewerModes.map((option) => {
            return (
              <MenuItem
                key={option}
                selected={option === viewerMode}
                onClick={(event) => {
                  handleMenuClose();
                  dispatch(batchSlice.actions.setViewerMode(option));
                }}
              >
                {option}
              </MenuItem>
            );
          })}
        </Menu>
      </Stack>
    </Stack>
  );
};

export default Replayer;

// util functions
function interpolateLinear(
  t: number,
  t0: number,
  t1: number,
  p0: Position,
  p1: Position,
): Position {
  const ratio = (t - t0) / (t1 - t0);
  let yaw = p0.yaw + ratio * (p1.yaw - p0.yaw);
  return {
    x: p0.x + ratio * (p1.x - p0.x),
    y: p0.y + ratio * (p1.y - p0.y),
    s_ratio: p0.s_ratio + ratio * (p1.s_ratio - p0.s_ratio),
    yaw: yaw,
  };
}

type Position = { x: number; y: number; yaw: number; s_ratio: number };

function getPositionAtTime(
  t: number,
  times: number[],
  positions: Position[],
  durationIndices?: number[],
): Position | null {
  // Ensure the time is within bounds
  if (t < times[0]) {
    return null;
  }
  if (t > times[times.length - 1]) {
    return null;
  }

  // Find the interval using binary search
  let low = 0;
  let high = times.length - 1;

  if (durationIndices) {
    t = times[durationIndices[0]] + t;
    low = durationIndices[0];
    high = durationIndices[1];
  }

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);

    if (times[mid] === t) {
      return positions[mid]; // Exact match
    } else if (times[mid] < t) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  // Interpolate between `high` and `low`
  const t0 = times[high];
  const t1 = times[low];
  const p0 = positions[high];
  let p1 = positions[low];

  if (p1 == null) {
    p1 = positions[high - 1];
  }

  return interpolateLinear(t, t0, t1, p0, p1);
}

function getPositionAtS(
  sRatio: number,
  ss: number[],
  positions: Position[],
): Position | null {
  let low = 0;
  let high = ss.length - 1;

  if (sRatio < ss[0]) {
    sRatio = ss[0];
  }

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);

    if (ss[mid] === sRatio) {
      return positions[mid]; // Exact match
    } else if (ss[mid] < sRatio) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  // Interpolate between `high` and `low`
  const sRatio0 = ss[high];
  const sRatio1 = ss[low];
  let p0 = positions[high];
  let p1 = positions[low];

  if (p1 == null) {
    p1 = positions[0];
  }
  if (p0 == null) {
    p0 = positions[high - 1];
  }

  // console.log(ss.length);
  // console.log(high, low);
  // console.log(sRatio, sRatio0, sRatio1);
  // console.log(p0, p1);

  return interpolateLinear(sRatio, sRatio0, sRatio1, p0, p1);
}
