"use client";

import "./rc-dock.css";
import type { DockLayout } from "rc-dock";
import { useState, createContext, useEffect } from "react";
import { Box } from "@mui/material";
import ScrollWorkspace from "./ScrollWorkspace";
import { AvoidabilityHighlightsProvider } from "./AvoidabilityHighlights";
import { AnalysisModelProvider } from "../../../../analyze/modelSettings";
import ChatDrawer from "./ChatDrawer";
import { ChatUiContext, OddChatSyncProvider, useChatUi, type TrialAttachment, type ReplayerPrompt } from "./chatContext";
import {
  Batch,
  SavedTrajectoryAnalysis,
} from "@/app/_shared/graphql/queries/batches";
import { store } from "../../redux/store";
import { Provider } from "react-redux";
import { A } from "ts-toolbelt";
import { getTrials, Trial } from "@/app/_shared/graphql/queries/trials";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import { batchSlice, CriticalityMetric } from "../../redux/slices/batch";

export const DockLayoutContext = createContext<DockLayout | null>(null);

type Props = {
  batchId: string;
  saves: SavedTrajectoryAnalysis;
  trials: A.Await<ReturnType<typeof getTrials>>;
  batch: Batch;
  ego?: string;
  section?: string;
};
export default function Dock({ batchId, saves, trials, batch, ego, section }: Props) {
  const [mounted, setMounted] = useState(false);
  const [replayerPrompt, setReplayerPrompt] = useState<ReplayerPrompt | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [attachment, setAttachment] = useState<TrialAttachment | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <Box
      component="div"
      sx={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        overflowY: "hidden",
      }}
    >
      <Provider store={store}>
        <ChatUiContext.Provider
          value={{
            replayerPrompt,
            setReplayerPrompt,
            open: chatOpen,
            setOpen: setChatOpen,
            attachment,
            setAttachment,
          }}
        >
          <AnalysisModelProvider><OddChatSyncProvider>
          <DockLayoutContext.Provider value={null}>
            <DataLoader trials={trials} batch={batch} />
            {mounted ? (
              <Box sx={{ position: "absolute", inset: 0 }}>
                <AvoidabilityHighlightsProvider key={batchId} batchId={batchId}>
                  <ScrollWorkspace
                    batchId={batchId}
                    saves={saves}
                    ego={ego || "ITRI"}
                    section={section === "medoid" ? undefined : section}
                  />
                </AvoidabilityHighlightsProvider>
              </Box>
            ) : null}
            {mounted ? (
              <SelectedRunChat batchId={batchId} ego={ego || "ITRI"} />
            ) : null}
          </DockLayoutContext.Provider>
          </OddChatSyncProvider></AnalysisModelProvider>
        </ChatUiContext.Provider>
      </Provider>
    </Box>
  );
}

function SelectedRunChat({
  batchId,
  ego,
}: {
  batchId: string;
  ego: string;
}) {
  const { replayerPrompt } = useChatUi();
  const sourceRevision = useAppSelector((state) => state.batch.replaySourceRevision);
  const paneEgo = replayerPrompt?.batchId === batchId && replayerPrompt.sourceRevision === sourceRevision
    ? replayerPrompt.egoName : undefined;
  const [contextEgo, setContextEgo] = useState<{ batchId: string; sourceRevision: number; egoName: string } | null>(null);
  useEffect(() => {
    if (paneEgo) setContextEgo({ batchId, sourceRevision, egoName: paneEgo });
  }, [paneEgo, batchId, sourceRevision]);
  const activeEgo = paneEgo ?? (contextEgo?.batchId === batchId && contextEgo.sourceRevision === sourceRevision
    ? contextEgo.egoName : ego);
  const savedFolder = useAppSelector((state) => state.batch.clusterAnalysisByEgo?.[activeEgo]?.folder ?? null);
  const folder = savedFolder;
  return <ChatDrawer batchId={batchId} egoName={activeEgo} folder={folder} />;
}

function DataLoader({
  trials,
  batch,
}: {
  trials: A.Await<ReturnType<typeof getTrials>>;
  batch: Batch;
}) {
  const dispatch = useAppDispatch();
  useEffect(() => {
    if (trials == null || batch == null) {
      return;
    }
    const egoTrials: { [ego: string]: Trial[] } = {};
    for (const trial of trials ?? []) {
      const egoName = trial.ego.name;
      if (!(egoName in egoTrials)) {
        egoTrials[egoName] = [];
      }
      egoTrials[egoName].push(trial);
    }
    dispatch(batchSlice.actions.setTrials(egoTrials));
    dispatch(batchSlice.actions.setBatch(batch));

    const metrics: { [name: string]: CriticalityMetric } = {};
    for (const m of batch.scenario.testObjectives?.criticalityMetrics ?? []) {
      const newMetric: CriticalityMetric = {
        threshold: m?.threshold ?? 0,
        kpi: {
          name: m?.keyPerformanceIndicator?.name ?? "",
          id: m?.keyPerformanceIndicator?.id ?? 0,
          rule: m?.keyPerformanceIndicator?.rule ?? "greaterThan",
          unit: m?.keyPerformanceIndicator?.unit ?? "error",
        },
      };
      let max = -Infinity;
      let min = Infinity;
      for (const trial of trials) {
        let metricValue = trial.testObjectives?.criticalityMetrics.find(
          (m) => m.keyPerformanceIndicator.id === newMetric.kpi?.id
        )?.value;
        if (metricValue != null) {
          max = Math.max(metricValue, max);
          min = Math.min(metricValue, min);
        }
      }
      newMetric.min = min;
      newMetric.max = m.keyPerformanceIndicator?.name === "spret_min" ? 9 : max;
      metrics[newMetric.kpi.name] = newMetric;
    }
    dispatch(batchSlice.actions.setMetrics(metrics));
    // Prefer a metric with a non-degenerate parameter-space surface.
    // Paper CS2 often has spret_min capped flat (all 9) which Contour cannot render.
    const preferred =
      metrics["ttc_min"] ?? metrics["spret_min"] ?? metrics["collision"];
    dispatch(batchSlice.actions.setSelectedMetric(preferred));
    dispatch(
      batchSlice.actions.setSelectedSafetyBoundaryMetric(metrics["collision"])
    );
  }, [trials, batch, dispatch]);

  const batchId = batch?.id == null ? null : String(batch.id);
  useEffect(() => {
    if (!batchId) return;
    const request = new AbortController();
    const query = new URLSearchParams({ batchId, egoName: "ITRI" });
    fetch(`/api/collision-assessments?${query}`, { signal: request.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!request.signal.aborted && Array.isArray(data?.trial_ids)) {
          dispatch(batchSlice.actions.mergeCollisionAssessedTrialIds({ batchId, trialIds: data.trial_ids.map(String) }));
        }
      })
      .catch(() => {});
    return () => request.abort();
  }, [batchId, dispatch]);

  const analysisRunKey = useAppSelector((state) => {
    const runs = state.batch.clusterAnalysisByEgo;
    if (!runs) return "";
    return Object.entries(runs).map(([egoName, ctx]) => `${egoName}:${ctx?.folder ?? ""}`).sort().join("|");
  });
  useEffect(() => {
    if (!batchId) return;
    const runs = store.getState().batch.clusterAnalysisByEgo;
    const entries = Object.entries(runs ?? {}).flatMap(([egoName, ctx]) =>
      ctx?.folder ? [[egoName, ctx] as const] : []);
    if (!entries.length) {
      dispatch(batchSlice.actions.setSingleTrialAnalysisByEgo({}));
      return;
    }
    const request = new AbortController();
    void Promise.all(entries.map(async ([egoName, ctx]) => {
      const query = new URLSearchParams({ batchId, egoName, run: ctx.folder });
      const response = await fetch(`/api/single-trial-analyses?${query}`, { signal: request.signal });
      const data = response.ok ? await response.json() : null;
      const ids = Array.isArray(data?.trial_ids) ? data.trial_ids.map(String).filter((id: string) => /^\d{1,15}$/.test(id)) : [];
      return [egoName, ids] as const;
    })).then((rows) => {
      if (!request.signal.aborted) {
        dispatch(batchSlice.actions.setSingleTrialAnalysisByEgo(Object.fromEntries(rows)));
      }
    }).catch(() => {});
    return () => request.abort();
  }, [analysisRunKey, batchId, dispatch]);
  return null;
}
