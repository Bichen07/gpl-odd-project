"use client";
import { toast } from "react-toastify";
import { LoadingButton } from "@mui/lab";
import { ExpandMore } from "@mui/icons-material";
import {
  Box,
  Accordion,
  AccordionDetails,
  Modal,
  AccordionSummary,
  Paper,
  Stack,
  Typography,
  Button,
  TextField,
  LinearProgress,
  Checkbox,
  IconButton,
} from "@mui/material";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import axios from "axios";
import {
  appendBatchTrajectoryAnalysisSave,
  SavedTrajectoryAnalysis,
  setBatchTrajectoryAnalysisSaves,
} from "@/app/_shared/graphql/queries/batches";
import {
  deleteDocument,
  postDocument,
} from "@/app/_shared/graphql/queries/documents";
import {
  AnalysisProgress,
  ClusteringTask,
  ClusteringResult,
  getAnalysisProgress,
  getTrajectoryAnalysis,
} from "@/app/_shared/graphql/queries/clustering";
// import { IDockviewPanelProps } from "dockview";
import { useEffect, useRef, useState } from "react";
import { useAppDispatch, useAppSelector } from "../../../../redux/hooks";
import { batchSlice } from "../../../../redux/slices/batch";
import JSZip from "jszip";
import { CASE_STUDY_3, readSavedAnalysisArchive } from "@/app/_shared/utils/savedAnalysisArchive";
import LZString from "lz-string";
import {
  ensureTrajectoryAnalysisUniqueness,
  isUniquenessDerivativeFilename,
  uniquenessDerivativeFilename,
} from "@/app/batch/[id]/_tabs/explore/utils/clusteringUniqueness";

type Props = {
  batchId: string;
  saves: SavedTrajectoryAnalysis;
};
export default function Saves(props: Props) {
  const trajectoryAnalysis = useAppSelector(
    (state) => state.batch.trajectoryAnalysis,
  );
  const selectedClusteringResults = useAppSelector(
    (state) => state.batch.selectedClusteringResults,
  );
  const dispatch = useAppDispatch();

  const isBaseline = useAppSelector((state) => state.batch.baselineMode);

  const { batchId, saves } = props;
  const [saveItems, setSaveItems] = useState<SavedTrajectoryAnalysis>(saves);
  const [showCachedCopies, setShowCachedCopies] = useState(false);
  const [loadingFilename, setLoadingFilename] = useState<string | null>(null);
  const [savingName, setSavingName] = useState<string>(
    new Date().toLocaleString("en", { timeZone: "Asia/Taipei" }),
  );

  const [modalOpened, setModalOpened] = useState(false);
  const [expanded, setExpanded] = useState(new Set<string>());
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisSavingLoading, setAnalysisSavingLoading] = useState(false);
  const [analysisElapsedSec, setAnalysisElapsedSec] = useState(0);
  const [analysisStatus, setAnalysisStatus] = useState<string | null>(null);
  const [analysisProgress, setAnalysisProgress] =
    useState<AnalysisProgress | null>(null);
  const [progressPollFailed, setProgressPollFailed] = useState(false);
  const [activeSaveId, setActiveSaveId] = useState<string | null>(null);
  const [selectedSaveIds, setSelectedSaveIds] = useState<Set<string>>(
    new Set(),
  );
  const [deletingSaves, setDeletingSaves] = useState(false);
  const localCaseName = CASE_STUDY_3.title;
  const hasArchivedDemo = String(batchId) === CASE_STUDY_3.batchId;
  const archivedDemoId = "archive:case-study-3";
  const payloadSaves = (saveItems ?? []).filter(
    (item) => !hasArchivedDemo || item.filename !== CASE_STUDY_3.legacyFixture,
  );
  const cacheNames = new Set(payloadSaves
    .filter((item) => !isUniquenessDerivativeFilename(item.filename))
    .map((item) => uniquenessDerivativeFilename(item.filename).toLowerCase()));
  const pairedCaches = payloadSaves.filter((item) =>
    isUniquenessDerivativeFilename(item.filename) && cacheNames.has((item.filename ?? "").toLowerCase()));

  const loadLocalCase = async () => {
    setLoadingFilename(localCaseName);
    try {
      const read = async (file: string) => {
        const response = await fetch(`/api/local-case-study-3?file=${file}`);
        if (!response.ok) {
          const data = await response.json().catch(() => null);
          throw new Error(data?.error ?? `Could not read local ${file} (HTTP ${response.status}).`);
        }
        return response;
      };
      const [archive, clustering] = await Promise.all([read("analysis"), read("clustering")]);
      const { analysis } = await readSavedAnalysisArchive(await archive.arrayBuffer(), "casestudy3.zip");
      const ego = analysis.ITRI;
      if (!ego?.mfpca?.full) throw new Error("The local archive has no ITRI full-trajectory analysis.");
      ego.trajectoriesFileinfo = { url: CASE_STUDY_3.motionUrl };
      ego.heatmapFileinfo = null;
      ego.fullHeatmaps = [];
      ego.mfpca.full.clustering = [await clustering.json()];
      dispatch(batchSlice.actions.setTrajectoryAnalysis(ensureTrajectoryAnalysisUniqueness(analysis).analysis));
      dispatch(batchSlice.actions.selectSavedClustering({ ITRI: { durationMode: "full", clusteringIndex: 0 } }));
      setActiveSaveId(archivedDemoId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load local Case Study 3.");
    } finally {
      setLoadingFilename(null);
    }
  };
  /** Prevent double auto-save of the same raw→uniqueness pair (Strict Mode / re-clicks). */
  const autoSavingUniquenessRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setSaveItems(saves);
  }, [saves]);

  const uploadTrajectoryZip = async (
    analysis: Record<string, any>,
    zipFilename: string,
    currentItems: NonNullable<SavedTrajectoryAnalysis>,
    savedSelection: Record<string, unknown> | null,
  ) => {
    const zip = new JSZip();
    zip.file("trajectories.json", JSON.stringify(analysis));
    if (savedSelection) zip.file("selected.json", JSON.stringify(savedSelection));
    const zipBlob = await zip.generateAsync({
      type: "blob",
      compression: "DEFLATE",
    });
    const form = new FormData();
    form.append("file", zipBlob, zipFilename);
    const uploadResponse = await postDocument(form);
    const doc = (
      uploadResponse.data as {
        doc?: {
          id: number;
          url?: string | null;
          filename?: string | null;
        };
      }
    ).doc;
    if (doc?.id == null) {
      throw new Error("Upload succeeded but document id is missing.");
    }
    const existingIds = (currentItems ?? [])
      .map((item) => Number(item?.id))
      .filter((id) => Number.isFinite(id));
    await appendBatchTrajectoryAnalysisSave(
      Number(batchId),
      Number(doc.id),
      existingIds,
    );
    return {
      id: Number(doc.id),
      url: doc.url ?? null,
      filename: doc.filename ?? zipFilename,
    };
  };

  const formatElapsed = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  useEffect(() => {
    if (!analysisLoading) {
      setAnalysisElapsedSec(0);
      setAnalysisProgress(null);
      setProgressPollFailed(false);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setAnalysisElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    let failedPolls = 0;
    const pollProgress = window.setInterval(async () => {
      try {
        const response = await getAnalysisProgress();
        setAnalysisProgress(response.data);
        failedPolls = 0;
        setProgressPollFailed(false);
      } catch {
        failedPolls += 1;
        if (failedPolls >= 2) {
          setProgressPollFailed(true);
        }
      }
    }, 1500);
    void getAnalysisProgress()
      .then((response) => {
        setAnalysisProgress(response.data);
        setProgressPollFailed(false);
      })
      .catch(() => setProgressPollFailed(true));
    return () => {
      window.clearInterval(timer);
      window.clearInterval(pollProgress);
    };
  }, [analysisLoading]);

  // const minSamples = [-1];
  // const minClusterSizes = [5, 10, 15, 25, 50, 75, 100];
  // const clusterSelectionEpsilon = [0];
  // const minSamples = [-1, 5, 10, 15, 20];
  // const minSamples = [-1];
  //
  const minSamples = [-1, 3, 5, 7, 10, 15, 25, 30, 35, 50];
  const minClusterSizes = [5, 10, 20, 30, 40, 50, 75, 100];
  const clusterSelectionEpsilon = [0, 0.3, 0.5, 1.0, 1.5, 3.0, 5.0, 10];
  // const minSamples = [-1, 5, 10, 25];
  // const minClusterSizes = [5, 10, 25, 50];
  // const clusterSelectionEpsilon = [0, 0.3, 0.5, 1.0, 3.0];

  // const clusterSelectionEpsilon = [
  //   0, 0.3, 0.5, 0.7, 1.0, 3.0, 5.0, 7.5, 10.0, 25, 50, 75, 100, 200, 250, 500,
  //   750, 1000,
  // ];
  // const minClusterSizes = [5, 10, 15, 25, 50, 75, 100, 150];
  // const minSamples = [-1, 5, 10, 15, 25, 35, 50];
  // const clusterSelectionEpsilon = [
  //   0, 0.3, 0.5, 0.7, 1.0, 1.5, 3.0, 5.0, 10, 25,
  // ];
  const clusterSelectionMethods: ("eom" | "leaf")[] = ["eom"];
  const [tasks, setTasks] = useState<ClusteringTask[]>([
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 10 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 15 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 20 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 25 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 30 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 35 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 40 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 45 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 50 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 55 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 60 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 70 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 80 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 90 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 100 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 125 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 150 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 175 },
    // { method: "hdbscan+mfpca", nClusters: 0, minClusterSize: 200 },
  ]);

  useEffect(() => {
    const newTasks: ClusteringTask[] = [];
    for (const a of minClusterSizes) {
      for (const b of minSamples) {
        for (const c of clusterSelectionEpsilon) {
          if (b > a) {
            continue;
          }
          for (const d of clusterSelectionMethods) {
            newTasks.push({
              method: "hdbscan+mfpca",
              nClusters: 0,
              minClusterSize: a,
              minSamples: b,
              clusterSelectionEpsilon: c,
              clusterSelectionMethod: d,
            });
          }
        }
      }
    }
    // console.log(newTasks);
    // const nClusters = [2, 3, 4, 5, 6, 7, 8];
    // for (const nCluster of nClusters) {
    //   newTasks.push({
    //     method: "hierarchy+mfpca",
    //     nClusters: nCluster,
    //     minClusterSize: 0,
    //     minSamples: -1,
    //     clusterSelectionEpsilon: 0,
    //     clusterSelectionMethod: "eom",
    //   });
    // }
    setTasks(newTasks);
  }, []);

  return (
    <Stack
      sx={{
        backgroundColor: "background.paper",
        height: "100%",
        width: "100%",
      }}
    >
      <Accordion
        disableGutters
        elevation={0}
        sx={{ p: 2, backgroundColor: "background.paper" }}
        expanded={expanded.has("saves")}
        onChange={() =>
          setExpanded((prev) => {
            const newSet = new Set(prev);
            const expandedId = "saves";
            if (newSet.has(expandedId)) {
              newSet.delete(expandedId);
            } else {
              newSet.add(expandedId);
            }
            return newSet;
          })
        }
      >
        <AccordionSummary sx={{ p: 0 }} expandIcon={<ExpandMore />}>
          <Typography variant="subtitle1">Saves</Typography>
        </AccordionSummary>
        <AccordionDetails
          sx={{
            margin: 0,
            display: "flex",
            rowGap: 1,
            columnGap: 1,
            flexWrap: "wrap",
            padding: 0,
          }}
        >
          <Stack sx={{ mb: 1, width: "100%" }} rowGap={1}>
            {trajectoryAnalysis != null && (
              <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
                <Typography variant="caption" color="text.secondary">
                  Loaded analysis
                  {activeSaveId != null ? ` (save #${activeSaveId})` : " (current run)"}
                  {" — "}
                  {Object.values(trajectoryAnalysis)[0]?.trials
                    ? Object.keys(Object.values(trajectoryAnalysis)[0].trials).length
                    : "?"}{" "}
                  trials. Run Analysis again for latest Payload data, or unload
                  below (saved files are not deleted).
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  color="warning"
                  onClick={() => {
                    dispatch(batchSlice.actions.setTrajectoryAnalysis(null));
                    setActiveSaveId(null);
                    toast.info(
                      "Unloaded analysis from memory. Saved files in Payload are unchanged. Click Analysis to cluster current trials.",
                    );
                  }}
                >
                  Unload analysis
                </Button>
              </Stack>
            )}
          </Stack>
          {saveItems != null && saveItems.length > 0 && (
            <Stack direction="row" gap={1} sx={{ mb: 1, width: "100%" }}>
              <LoadingButton
                size="small"
                variant="outlined"
                color="error"
                loading={deletingSaves}
                disabled={selectedSaveIds.size === 0 || loadingFilename != null}
                onClick={async () => {
                  if (selectedSaveIds.size === 0) return;
                  const confirmed = window.confirm(
                    `Delete ${selectedSaveIds.size} saved analysis file(s) from Payload? This cannot be undone.`,
                  );
                  if (!confirmed) return;
                  setDeletingSaves(true);
                  try {
                    const remaining = (saveItems ?? []).filter((item) => {
                      const id = String(item.id);
                      return !selectedSaveIds.has(id);
                    });
                    for (const id of selectedSaveIds) {
                      await deleteDocument(id);
                    }
                    await setBatchTrajectoryAnalysisSaves(
                      Number(batchId),
                      remaining
                        .map((item) => Number(item.id))
                        .filter((id) => Number.isFinite(id)),
                    );
                    if (
                      activeSaveId != null &&
                      selectedSaveIds.has(activeSaveId)
                    ) {
                      dispatch(batchSlice.actions.setTrajectoryAnalysis(null));
                      setActiveSaveId(null);
                    }
                    setSaveItems(remaining);
                    setSelectedSaveIds(new Set());
                    toast.success("Deleted selected saves.");
                  } catch (error) {
                    console.error(error);
                    toast.error("Failed to delete one or more saves.");
                  } finally {
                    setDeletingSaves(false);
                  }
                }}
              >
                Delete selected ({selectedSaveIds.size})
              </LoadingButton>
            </Stack>
          )}
          <Stack sx={{ mb: 2, width: "100%" }} rowGap={1}>
            {hasArchivedDemo && (
              <Stack component={Paper} variant="outlined" sx={{ p: 1, alignItems: "flex-start" }}>
                <LoadingButton variant={activeSaveId === archivedDemoId ? "contained" : "text"} size="small"
                  loading={loadingFilename === localCaseName}
                  disabled={loadingFilename != null}
                  sx={{ textTransform: "none" }}
                  onClick={() => void loadLocalCase()}>
                  {localCaseName}
                </LoadingButton>
                <Typography variant="caption" color="text.secondary">
                  Repository archive · {CASE_STUDY_3.run} · read-only
                </Typography>
              </Stack>
            )}
            <Typography variant="subtitle2">Payload saves</Typography>
            <Typography variant="caption" color="text.secondary">
              Click a save to load. A cached copy skips uniqueness recomputation.
              Manual save:{" "}
              <strong>Create New</strong> → <strong>save</strong>.
            </Typography>
            {pairedCaches.length > 0 && (
              <Button size="small" sx={{ alignSelf: "flex-start", textTransform: "none" }}
                aria-expanded={showCachedCopies}
                onClick={() => {
                  if (showCachedCopies) {
                    const ids = new Set(pairedCaches.map((item) => String(item.id)));
                    setSelectedSaveIds((previous) => new Set([...previous].filter((id) => !ids.has(id))));
                  }
                  setShowCachedCopies(!showCachedCopies);
                }}>
                {showCachedCopies ? "Hide" : "Show"} cached copies ({pairedCaches.length})
              </Button>
            )}
            {payloadSaves.map((item, index) => {
              if (!showCachedCopies && pairedCaches.includes(item)) return null;
              const saveId = String(item.id ?? index);
              const cachedCopy = isUniquenessDerivativeFilename(item.filename) ? undefined :
                pairedCaches.find((entry) => entry.url &&
                  (entry.filename ?? "").toLowerCase() === uniquenessDerivativeFilename(item.filename).toLowerCase());
              const loadSave = async () => {
                setLoadingFilename(item.filename);
                try {
                  const read = async (source: typeof item) => {
                    if (!source.url) throw new Error("Save is missing a download URL.");
                    const response = await axios.get(
                      `/api/payload-file?url=${encodeURIComponent(source.url)}`, { responseType: "arraybuffer" },
                    );
                    return readSavedAnalysisArchive(response.data, source.filename ?? "");
                  };
                  let loadItem = cachedCopy ?? item;
                  const { analysis: jsonObject, selection: savedSelection } = await read(loadItem).catch((error) => {
                    if (!cachedCopy) throw error;
                    loadItem = item;
                    toast.info("Cached copy unavailable. Loading the original save.");
                    return read(item);
                  });
                  const loadSaveId = String(loadItem.id ?? saveId);

                  for (const key of Object.keys(jsonObject)) {
                    if (jsonObject[key] != null && typeof jsonObject[key] === "object") {
                      jsonObject[key]["id"] = loadItem.id;
                    }
                  }
                  // Old paper saves lack uniqueResultIndices; compute k≤8 only
                  // so Clustering Selection / Heatmap do not freeze or open
                  // ~20 cluster panes. Raw zip is never overwritten — when we
                  // compute, auto-save a sibling "*.with-uniqueness.zip".
                  // If uniqueness fields already match the current algorithm,
                  // ensure* is a no-op (didCompute=false).
                  const { analysis, didCompute } =
                    ensureTrajectoryAnalysisUniqueness(jsonObject);
                  dispatch(
                    batchSlice.actions.setTrajectoryAnalysis(analysis),
                  );
                  if (
                    savedSelection != null &&
                    typeof savedSelection === "object"
                  ) {
                    dispatch(
                      batchSlice.actions.selectSavedClustering(savedSelection),
                    );
                  }
                  setActiveSaveId(loadSaveId);
                  setLoadingFilename(null);

                  if (
                    didCompute &&
                    !isUniquenessDerivativeFilename(loadItem.filename) &&
                    !isUniquenessDerivativeFilename(item.filename)
                  ) {
                    const derivativeName = uniquenessDerivativeFilename(
                      item.filename,
                    );
                    const alreadyListed = (saveItems ?? []).some(
                      (s) =>
                        (s.filename ?? "").toLowerCase() ===
                        derivativeName.toLowerCase(),
                    );
                    const gateKey = `${batchId}:${derivativeName}`;
                    if (
                      !alreadyListed &&
                      !autoSavingUniquenessRef.current.has(gateKey)
                    ) {
                      autoSavingUniquenessRef.current.add(gateKey);
                      void (async () => {
                        try {
                          const uploaded = await uploadTrajectoryZip(
                            analysis as Record<string, any>,
                            derivativeName,
                            saveItems ?? [],
                            savedSelection,
                          );
                          setSaveItems((prev) => [
                            ...(prev ?? []),
                            uploaded,
                          ]);
                          toast.success(
                            `Auto-saved "${derivativeName}" (original kept). Next load can use this file.`,
                          );
                        } catch (error) {
                          console.error(error);
                          toast.warn(
                            "Uniqueness computed in memory, but auto-save failed. Use Create New → save.",
                          );
                          autoSavingUniquenessRef.current.delete(gateKey);
                        }
                      })();
                    }
                  }
                } catch (err) {
                  setLoadingFilename(null);
                  const status = axios.isAxiosError(err) ? err.response?.status : undefined;
                  toast.error(`Failed to load selected saved file${status ? ` (HTTP ${status})` : ""}.${String(batchId) === "8" ? " Try Case Study 3 · Archived demo." : ""}`);
                  console.error(err);
                }
              };

              return (
                <Stack
                  key={saveId}
                  direction="row"
                  alignItems="center"
                  spacing={1}
                  component={Paper}
                  variant="outlined"
                  sx={{
                    px: 1,
                    py: 0.5,
                    ...(activeSaveId === saveId || (!showCachedCopies && cachedCopy && activeSaveId === String(cachedCopy.id))
                      ? { borderColor: "primary.main", bgcolor: "action.hover" }
                      : {}),
                  }}
                >
                  <Checkbox
                    size="small"
                    checked={selectedSaveIds.has(saveId)}
                    onChange={(_, checked) => {
                      setSelectedSaveIds((prev) => {
                        const next = new Set(prev);
                        if (checked) next.add(saveId);
                        else next.delete(saveId);
                        return next;
                      });
                    }}
                  />
                  <Button
                    size="small"
                    sx={{ flex: 1, justifyContent: "flex-start", textTransform: "none" }}
                    disabled={loadingFilename != null}
                    onClick={() => void loadSave()}
                  >
                    {loadingFilename === item.filename
                      ? "Loading…"
                      : item.filename}
                  </Button>
                  {cachedCopy && !showCachedCopies && (
                    <Typography variant="caption" color="text.secondary">Cached copy available</Typography>
                  )}
                  <IconButton
                    size="small"
                    color="error"
                    disabled={deletingSaves || loadingFilename != null}
                    aria-label={`Delete ${item.filename}`}
                    onClick={async () => {
                      const confirmed = window.confirm(
                        `Delete "${item.filename}" from Payload?`,
                      );
                      if (!confirmed) return;
                      setDeletingSaves(true);
                      try {
                        await deleteDocument(saveId);
                        const remaining = (saveItems ?? []).filter(
                          (s) => String(s.id) !== saveId,
                        );
                        await setBatchTrajectoryAnalysisSaves(
                          Number(batchId),
                          remaining
                            .map((s) => Number(s.id))
                            .filter((id) => Number.isFinite(id)),
                        );
                        if (activeSaveId === saveId) {
                          dispatch(
                            batchSlice.actions.setTrajectoryAnalysis(null),
                          );
                          setActiveSaveId(null);
                        }
                        setSaveItems(remaining);
                        setSelectedSaveIds((prev) => {
                          const next = new Set(prev);
                          next.delete(saveId);
                          return next;
                        });
                        toast.success(`Deleted ${item.filename}`);
                      } catch (error) {
                        console.error(error);
                        toast.error("Failed to delete save.");
                      } finally {
                        setDeletingSaves(false);
                      }
                    }}
                  >
                    <DeleteOutline fontSize="small" />
                  </IconButton>
                </Stack>
              );
            })}
          </Stack>
        </AccordionDetails>
      </Accordion>
      <Accordion
        disableGutters
        elevation={0}
        sx={{ backgroundColor: "background.paper", p: 2 }}
        expanded={expanded.has("newClustering")}
        onChange={() =>
          setExpanded((prev) => {
            const newSet = new Set(prev);
            const expandedId = "newClustering";
            if (newSet.has(expandedId)) {
              newSet.delete(expandedId);
            } else {
              newSet.add(expandedId);
            }
            return newSet;
          })
        }
      >
        <AccordionSummary sx={{ p: 0 }} expandIcon={<ExpandMore />}>
          <Typography variant="subtitle1">Create New</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack
            direction="row"
            flexWrap="wrap"
            rowGap={2}
            columnGap={2}
            sx={{ p: 0 }}
          >
            {analysisLoading && (() => {
              const showLiveProgress =
                analysisProgress?.active && (analysisProgress.total ?? 0) > 0;
              const estimatedPercent = Math.min(
                95,
                Math.round((analysisElapsedSec / 120) * 100),
              );
              const estimatedTasks =
                analysisElapsedSec < 45
                  ? 0
                  : Math.min(
                      tasks.length,
                      Math.round(
                        ((analysisElapsedSec - 45) / 15) * tasks.length,
                      ),
                    );
              return (
                <Stack sx={{ width: "100%" }} rowGap={1}>
                  <LinearProgress
                    variant={showLiveProgress ? "determinate" : "determinate"}
                    value={
                      showLiveProgress
                        ? analysisProgress.percent
                        : estimatedPercent
                    }
                  />
                  <Typography variant="body2" color="text.secondary">
                    {showLiveProgress
                      ? analysisProgress.message
                      : analysisStatus ??
                        `Running MFPCA + ${tasks.length} HDBSCAN tasks…`}
                  </Typography>
                  {showLiveProgress ? (
                    <Typography variant="body2" color="text.secondary">
                      HDBSCAN run {analysisProgress.current}/
                      {analysisProgress.total} ({analysisProgress.percent}%)
                    </Typography>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      {estimatedTasks > 0
                        ? `~${estimatedTasks}/${tasks.length} HDBSCAN parameter runs (estimated, ${estimatedPercent}%) — trials come from Payload, not CSV count`
                        : `Loading trials from Payload / MFPCA… (${estimatedPercent}% estimated)`}
                    </Typography>
                  )}
                  {progressPollFailed && !showLiveProgress && (
                    <Typography variant="caption" color="warning.main">
                      Live task counter unavailable — restart Analyzer
                      (Ctrl+C, then litestar run --port 9010). Terminal logs
                      still show real progress.
                    </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary">
                    Elapsed {formatElapsed(analysisElapsedSec)} — keep this tab
                    open. Check Clustering Selection when complete.
                  </Typography>
                </Stack>
              );
            })()}
            <LoadingButton
              variant="contained"
              sx={{ width: "100%" }}
              disabled={analysisLoading || tasks.length === 0}
              onClick={() => {
                const fetchData = async () => {
                  setAnalysisStatus(
                    `Contacting Analyzer (batch ${batchId}, ${tasks.length} HDBSCAN parameter runs — not trial count)…`,
                  );
                  try {
                    const response = await getTrajectoryAnalysis({
                      batchIds: [batchId],
                      framePeriod: 0.1,
                      tasks,
                    });
                    const newResponse = response.data;
                    if (newResponse == null || typeof newResponse !== "object") {
                      throw new Error("Analyzer returned an empty response.");
                    }
                    dispatch(
                      batchSlice.actions.setTrajectoryAnalysis(
                        newResponse as any,
                      ),
                    );
                    setActiveSaveId(null);
                    toast.success(
                      `Analysis complete (${formatElapsed(analysisElapsedSec)}). Open Clustering Selection to pick a result.`,
                    );
                    setAnalysisStatus(null);
                  } catch (error) {
                    console.error(error);
                    let message = "Clustering failed. Check Analyzer logs.";
                    if (axios.isAxiosError(error)) {
                      const detail =
                        (error.response?.data as { detail?: string })?.detail ??
                        error.message;
                      message = `Analyzer error (${error.response?.status ?? "network"}): ${detail}`;
                    } else if (error instanceof Error) {
                      message = error.message;
                    }
                    toast.error(message);
                    setAnalysisStatus(message);
                  } finally {
                    setAnalysisLoading(false);
                  }
                };

                setAnalysisLoading(true);
                fetchData();
              }}
              loading={analysisLoading}
            >
              Analysis
            </LoadingButton>
            <Modal open={modalOpened} onClose={() => setModalOpened(false)}>
              <Box
                component="div"
                sx={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  transform: "translate(-50%, -50%)",
                  boxShadow: 10,
                }}
              >
                <Stack component={Paper} sx={{ p: 4 }} rowGap={3}>
                  <Typography variant="h5">
                    Saving Trajectory Analysis Response
                  </Typography>
                  <TextField
                    label="name"
                    variant="outlined"
                    value={savingName}
                    onChange={(event) => setSavingName(event.target.value)}
                  />
                  <LoadingButton
                    variant="contained"
                    loading={analysisSavingLoading}
                    disabled={trajectoryAnalysis == null}
                    onClick={() => {
                      const saveAnalysis = async () => {
                        if (trajectoryAnalysis == null) {
                          toast.error(
                            "Nothing to save — run Analysis first and wait for it to finish.",
                          );
                          return;
                        }
                        try {
                          const zip = new JSZip();
                          // Ensure uniqueResultIndices are in the zip (analyzer may
                          // already have set them; otherwise compute once here).
                          const { analysis: toSave } =
                            ensureTrajectoryAnalysisUniqueness(
                              structuredClone(trajectoryAnalysis) as Record<
                                string,
                                any
                              >,
                            );
                          // Keep in-memory analysis in sync so Clustering Selection
                          // can skip the client uniqueness loop without reload.
                          dispatch(
                            batchSlice.actions.setTrajectoryAnalysis(toSave),
                          );
                          zip.file(
                            "trajectories.json",
                            JSON.stringify(toSave),
                          );

                          // Persist the user's current cluster selection so that
                          // dataset_builder.py can reproduce it without heuristics.
                          if (selectedClusteringResults != null) {
                            const selectedEntries: Record<string, {
                              egoName: string;
                              durationMode: string;
                              clusteringIndex: number | null;
                              task: ClusteringResult["task"] | null;
                            }> = {};
                            for (const [egoName, result] of Object.entries(selectedClusteringResults)) {
                              if (result == null) continue;
                              const egoData = (trajectoryAnalysis as Record<string, any>)?.[egoName];
                              const clusteringList: ClusteringResult[] =
                                egoData?.mfpca?.full?.clustering ?? [];
                              const idx = clusteringList.findIndex(
                                (c) => JSON.stringify(c?.task) === JSON.stringify(result.task),
                              );
                              selectedEntries[egoName] = {
                                egoName,
                                durationMode: "full",
                                clusteringIndex: idx >= 0 ? idx : null,
                                task: result.task ?? null,
                              };
                            }
                            if (Object.keys(selectedEntries).length > 0) {
                              zip.file("selected.json", JSON.stringify(selectedEntries, null, 2));
                            }
                          }
                          const zipBlob = await zip.generateAsync({
                            type: "blob",
                            compression: "DEFLATE",
                          });
                          const zipFilename = savingName + ".zip";
                          const form = new FormData();
                          form.append("file", zipBlob, zipFilename);
                          const uploadResponse = await postDocument(form);
                          const doc = (uploadResponse.data as { doc?: {
                            id: number;
                            url?: string | null;
                            filename?: string | null;
                          } }).doc;
                          if (doc?.id == null) {
                            throw new Error(
                              "Upload succeeded but document id is missing.",
                            );
                          }
                          const existingIds = (saveItems ?? [])
                            .map((item) => Number(item?.id))
                            .filter((id) => Number.isFinite(id));
                          await appendBatchTrajectoryAnalysisSave(
                            Number(batchId),
                            Number(doc.id),
                            existingIds,
                          );
                          setSaveItems((prev) => [
                            ...(prev ?? []),
                            {
                              id: Number(doc.id),
                              url: doc.url ?? null,
                              filename: doc.filename ?? zipFilename,
                            },
                          ]);
                          toast.success(
                            `Saved "${zipFilename}" and linked to batch ${batchId}.`,
                          );
                          setModalOpened(false);
                        } catch (error) {
                          console.error(error);
                          toast.error(
                            "Failed to upload document. Is Payload reachable?",
                          );
                        } finally {
                          setAnalysisSavingLoading(false);
                        }
                      };

                      setAnalysisSavingLoading(true);
                      saveAnalysis();
                    }}
                  >
                    Save
                  </LoadingButton>
                </Stack>
              </Box>
            </Modal>
            <Button
              size="small"
              variant="outlined"
              sx={{ height: "30px" }}
              onClick={() => setModalOpened(true)}
            >
              save
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* <ToggleButton */}
      {/*   value="baseline_toggle" */}
      {/*   size="small" */}
      {/*   selected={false} */}
      {/*   onChange={(_event) => { */}
      {/*     dispatch(batchSlice.actions.setBaselineMode(!isBaseline)); */}
      {/*   }} */}
      {/* > */}
      {/*   {isBaseline ? "Baseline On" : "Baseline Off"} */}
      {/* </ToggleButton> */}
    </Stack>
  );
}
