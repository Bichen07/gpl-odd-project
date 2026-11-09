import chroma from "chroma-js";
import { SxProps, useTheme } from "@mui/material/styles";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useAppDispatch, useAppSelector } from "../../../../../redux/hooks";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  MenuItem,
  OutlinedInput,
  Select,
  SelectChangeEvent,
  Slider,
  Stack,
  Typography,
} from "@mui/material";
import { batchSlice, ClusterInfo } from "../../../../../redux/slices/batch";
import { scaleOrdinal, scaleThreshold } from "@visx/scale";
import { LegendThreshold } from "@visx/legend";
import { toTitleSpaceCase } from "@/app/_shared/utils";
import { interactionSlice } from "../../../../../redux/slices/interaction";
import { TRIAL_DRAG_TYPE, useChatUi } from "../../../chatContext";
import { ClusteringResult } from "@/app/_shared/graphql/queries/clustering";
import { Trial } from "@/app/_shared/graphql/queries/trials";
import { computeBoundaries } from "../../../../../lib/boundaryExport";

export default function Filtering() {
  const theme = useTheme();
  const dispatch = useAppDispatch();
  const routeParams = useParams();
  const batchIdParam = Array.isArray(routeParams?.id)
    ? routeParams?.id[0]
    : (routeParams?.id as string | undefined);

  const batch = useAppSelector((state) => state.batch.batch);
  const egos = useAppSelector((state) => state.batch.egos);

  const [clusterChecked, setClusterChecked] = useState<{
    [egoName: string]: Set<string>;
  }>({});
  const [plotChecked, setPlotChecked] = useState<boolean>(true);
  const [changeChecked, setChangeChecked] = useState<boolean>(false);
  const [onPassFailBoundaryChecked, setOnPassFailBoundaryChecked] =
    useState(false);
  const [onClusterBoundaryChecked, setOnClusterBoundaryChecked] =
    useState(false);
  const [loading, setLoading] = useState<boolean>(false);
  // Default lowered 25 -> 10 (see implementation_plan.md §2.2 "S2 bugfix
  // pass" for the border/boundary-instance-detection rationale — small k
  // keeps the neighborhood local to the actual pass/fail surface).
  const [kNN, setKNN] = useState(5);
  const [changeThreshold, setChangeThreshold] = useState(0);

  const [passFailChecked, setPassFailChecked] = useState<Set<string>>(
    new Set(),
  );

  // S2 — ODD boundary export (odd_boundary_export.json).
  const [exportEgoChoice, setExportEgoChoice] = useState("");
  const exportEgo = egos.includes(exportEgoChoice) ? exportEgoChoice : egos.includes("ITRI") ? "ITRI" : egos[0] ?? "";
  const exportTree = useAppSelector((state) => state.batch.tree[exportEgo]);
  const exportTreePoints = useAppSelector((state) => state.batch.treePoints[exportEgo]);
  const exportFolder = useAppSelector((state) => state.batch.clusterAnalysisByEgo?.[exportEgo]?.folder);
  const [exportStatus, setExportStatus] = useState<
    | { kind: "idle" }
    | { kind: "running" }
    | { kind: "done"; message: string }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  // const trials = useAppSelector((state) => {
  //   let result: Trial[] = [];
  //   for (const egoTrials of Object.values(state.batch.trials)) {
  //     result = [...result, ...egoTrials];
  //   }
  //   return result;
  // });
  const trajectoryAnalysis = useAppSelector(
    (state) => state.batch.trajectoryAnalysis,
  );

  const trials: { [trialId: string]: Trial } = useMemo(() => {
    if (!trajectoryAnalysis) {
      return {};
    }
    let result = {};
    for (const egoName of Object.keys(trajectoryAnalysis)) {
      result = { ...result, ...trajectoryAnalysis[egoName].trials };
    }
    return result;
  }, [trajectoryAnalysis]);

  const clusterInfo = useAppSelector(
    (state) => state.batch.selectedClusterInfos,
  );
  const clusteringResult = useAppSelector(
    (state) => state.batch.selectedClusteringResults,
  );

  const selectedTrialIds = useAppSelector(
    (state) => state.batch.selectedTrialIds,
  );
  const chat = useChatUi();
  const filteredTrialIds = useAppSelector(
    (state) => state.batch.filteredTrialIds,
  );
  const tree = useAppSelector((state) => state.batch.tree["ITRI"]);
  const treePoints = useAppSelector((state) => state.batch.treePoints["ITRI"]);
  const boundaryMetric = useAppSelector(
    (state) => state.batch.selectedSafetyBoundaryMetric,
  );
  const selectedMetric = useAppSelector((state) => state.batch.selectedMetric);

  const nColorSegments = 100; // Number of segments
  const metricGradMagColorscale = useMemo(() => {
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
    // inferno.reverse();
    const scale = chroma.scale(inferno);
    if (selectedMetric && selectedMetric.kpi.rule === "lessThan") {
      return scale.domain([0, 1]);
    }
    return scale;
  }, [selectedMetric, trajectoryAnalysis]);
  const metricGradMagScale = useMemo(
    () =>
      scaleThreshold({
        domain: Array.from(
          { length: nColorSegments },
          (_, i) => i / nColorSegments,
        ),
        range: Array.from({ length: nColorSegments }, (_, i) =>
          metricGradMagColorscale(i / nColorSegments).hex(),
        ),
      }),
    [metricGradMagColorscale],
  );

  const passFailColorLegendScale = useMemo(() => {
    return scaleOrdinal({
      domain:
        boundaryMetric?.kpi.name === "collision" ? ["0", "1", "2"] : ["0", "1"],
      range: (boundaryMetric?.kpi.name === "collision"
        ? ["0", "1", "2"]
        : ["0", "1"]
      ).map((v) => {
        return v === "1"
          ? theme.palette.success.light
          : v === "2"
            ? theme.palette.warning.light
            : theme.palette.error.light;
      }),
    });
  }, [boundaryMetric]);

  const resetClusterChecked = useCallback(() => {
    const result: typeof clusterChecked = {};
    for (const egoName of Object.keys(trajectoryAnalysis ?? {})) {
      const newChecked = new Set<string>();
      if (clusterInfo != null) {
        for (const label of Object.keys(clusterInfo[egoName] ?? {})) {
          newChecked.add(label);
        }
      }
      result[egoName] = newChecked;
    }
    setClusterChecked(result);
  }, [clusterInfo]);

  const resetPassFailChecked = useCallback(() => {
    const newChecked = new Set<string>();
    const array =
      boundaryMetric?.kpi.name === "collision" ? ["0", "1", "2"] : ["0", "1"];
    for (const option of array) {
      newChecked.add(option);
    }
    setPassFailChecked(newChecked);
  }, [clusterInfo]);

  const reset = () => {
    dispatch(
      // batchSlice.actions.setFilteredTrialIds(trials.map((t) => String(t?.id)))
      batchSlice.actions.setFilteredTrialIds(Object.keys(trials)),
    );
    dispatch(batchSlice.actions.setFreeformTrialIds([]));
    dispatch(batchSlice.actions.setHighlightRolesByTrialId({}));
    dispatch(batchSlice.actions.setSelectedTrialIds({ by: "", value: [] }));
    dispatch(batchSlice.actions.setSelectedTrialId(null));
    resetClusterChecked();
    resetPassFailChecked();
  };

  // Full filter reset only when a new analysis is loaded — NOT on every
  // Clustering Selection click. Resetting filteredTrialIds on clusterInfo
  // used to cascade into Heatmap recrop + Replayer WebGL rebuild and freeze
  // batch-7 dual-ego when switching between k=4 results.
  useEffect(() => {
    reset();
  }, [trajectoryAnalysis]);

  useEffect(() => {
    resetClusterChecked();
  }, [clusterInfo]);

  useEffect(() => {
    if (trajectoryAnalysis == null || loading === false) {
      setLoading(false);
      return;
    }
    setLoading(true);

    // const trialIds = (trials ?? []).map((t) => String(t?.id));
    let newFilteredTrialIds = [...Object.keys(trials)];
    if (selectedTrialIds != null && selectedTrialIds.value.length > 0) {
      newFilteredTrialIds = selectedTrialIds.value;
    }
    newFilteredTrialIds = newFilteredTrialIds.filter((trialId, trialIndex) => {
      if (
        plotChecked &&
        selectedTrialIds.value.length > 0 &&
        !selectedTrialIds.value.includes(String(trialId))
      ) {
        return false;
      }

      let label = "";
      let foundCluster = false;
      for (const egoName of Object.keys(trajectoryAnalysis ?? {})) {
        if (
          clusteringResult != null &&
          clusterChecked[egoName] != null &&
          clusteringResult[egoName] != null &&
          trialId in clusteringResult[egoName].data
        ) {
          label = clusteringResult[egoName].data[trialId].label ?? "";
          if (clusterChecked[egoName].has(label)) {
            foundCluster = true;
            break;
          }
        }
      }

      if (!foundCluster) {
        return clusteringResult == null || clusteringResult["ITRI"] == null
          ? true
          : false;
      }

      // const trial = trials[trialId];
      //
      // let trialCollisionType = "1";
      //
      // const passed = Number(
      //   trial?.testObjectives?.criticalityMetrics.find(
      //     (m) => m.keyPerformanceIndicator.id === boundaryMetric?.kpi?.id
      //   )?.passed
      // );
      //
      // if (!passed) {
      //   trialCollisionType = "0";
      //   if (
      //     trial != null &&
      //     boundaryMetric != null &&
      //     boundaryMetric.kpi.name === "collision" &&
      //     trajectoryAnalysis != null &&
      //     "collision_type" in trial &&
      //     trial["collision_type"] == 2
      //   ) {
      //     trialCollisionType = "2";
      //   }
      // }
      //
      // if (!passFailChecked.has(trialCollisionType)) {
      //   return false;
      // }

      return true;
    });

    if (
      changeChecked &&
      selectedMetric != null &&
      selectedMetric.gradMin != null &&
      selectedMetric.gradMax != null
    ) {
      console.log(
        trajectoryAnalysis["ITRI"].metricGradients[selectedMetric.kpi.name],
      );

      const changeTrials: string[] = [];
      for (const trialId of newFilteredTrialIds) {
        // console.log(trialId);
        // console.log(
        //   trialId in
        //     trajectoryAnalysis["ITRI"].metricGradients[selectedMetric.kpi.name]
        // );
        // console.log(
        //   String(trialId) in
        //     trajectoryAnalysis["ITRI"].metricGradients[selectedMetric.kpi.name]
        // );
        if (
          !(
            trialId in
            trajectoryAnalysis["ITRI"].metricGradients[selectedMetric.kpi.name]
          )
        ) {
          console.log(`${trialId} not in metricGradients`);
          continue;
        }
        const grad =
          trajectoryAnalysis["ITRI"].metricGradients[selectedMetric.kpi.name][
          trialId
          ];

        let change = Math.sqrt(grad[0] * grad[0] + grad[1] * grad[1]);
        if (change >= changeThreshold) {
          changeTrials.push(trialId);
        }
      }
      newFilteredTrialIds = [...new Set(changeTrials)];
    }

    if (onPassFailBoundaryChecked && treePoints != null && tree != null) {
      const onBoundaryTrials: string[] = [];
      for (const trialId of newFilteredTrialIds) {
        const trial = trials[trialId];
        const currentTreePoint = treePoints.find(
          (p) => Number(p.trial?.id) === Number(trial?.id),
        );
        if (currentTreePoint == null) {
          console.log("currentTreePoint is null, conitnue..");
          continue;
        }
        const nearestTreePointIndices = tree
          ?.nearest(currentTreePoint.parameters, kNN + 1)
          .map((item) => item[0]["treeIndex"]);
        const nearestTreePoints = nearestTreePointIndices.map((i) =>
          treePoints != null ? treePoints[i] : null,
        );

        const currentLabel = clusteringResult
          ? String(clusteringResult["ITRI"]?.data[trial?.id ?? ""].label)
          : null;
        const currentPassed = trial?.testObjectives?.criticalityMetrics.find(
          (m: any) =>
            `${m.keyPerformanceIndicator.id}` ===
            String(boundaryMetric?.kpi.id),
        )?.passed;
        for (const treePoint of nearestTreePoints) {
          if (Number(treePoint?.trial?.id) === Number(trial?.id)) {
            continue;
          }
          const neighborLabel =
            clusteringResult &&
              treePoint?.trial?.id &&
              clusteringResult["ITRI"]?.data[treePoint?.trial?.id ?? ""]
              ? clusteringResult["ITRI"]?.data[treePoint?.trial?.id ?? ""].label
              : null;
          const neighborPassed =
            treePoint?.trial?.testObjectives?.criticalityMetrics.find(
              (m: any) =>
                `${m.keyPerformanceIndicator.id}` ===
                String(boundaryMetric?.kpi.id),
            )?.passed;
          if (
            currentPassed !== neighborPassed &&
            clusterChecked["ITRI"].has(currentLabel ?? "") &&
            clusterChecked["ITRI"].has(neighborLabel ?? "")
          ) {
            onBoundaryTrials.push(trialId);
            break;
          }
        }
      }
      newFilteredTrialIds = [...new Set(onBoundaryTrials)];
    }

    if (onClusterBoundaryChecked && treePoints != null && tree != null) {
      const onBoundaryTrials: string[] = [];
      for (const trialId of newFilteredTrialIds) {
        const trial = trials[trialId];
        const currentTreePoint = treePoints.find(
          (p) => Number(p.trial?.id) === Number(trial?.id),
        );
        if (currentTreePoint == null) {
          console.log("currentTreePoint is null, conitnue..");
          continue;
        }
        const nearestTreePointIndices = tree
          ?.nearest(currentTreePoint.parameters, kNN + 1)
          .map((item) => item[0]["treeIndex"]);
        const nearestTreePoints = nearestTreePointIndices.map((i) =>
          treePoints != null ? treePoints[i] : null,
        );

        const currentLabel = clusteringResult
          ? clusteringResult["ITRI"]?.data[trial?.id ?? ""].label
          : null;
        for (const treePoint of nearestTreePoints) {
          if (Number(treePoint?.trial?.id) === Number(trial?.id)) {
            continue;
          }
          const neighborLabel =
            clusteringResult &&
              treePoint?.trial?.id &&
              clusteringResult["ITRI"]?.data[treePoint?.trial?.id ?? ""]
              ? clusteringResult["ITRI"]?.data[treePoint?.trial?.id ?? ""].label
              : null;

          if (
            clusterChecked["ITRI"].has(currentLabel ?? "") &&
            clusterChecked["ITRI"].has(neighborLabel ?? "") &&
            currentLabel !== neighborLabel &&
            currentLabel != null &&
            neighborLabel != null
          ) {
            onBoundaryTrials.push(trialId);
            break;
          }
        }
      }
      newFilteredTrialIds = [...new Set(onBoundaryTrials)];
    }

    console.log(newFilteredTrialIds);
    dispatch(batchSlice.actions.setFilteredTrialIds(newFilteredTrialIds));
    dispatch(interactionSlice.actions.record("filtering" + ".filter"));
    setLoading(false);
  }, [loading]);

  // S2 — export odd_boundary_export.json using the exact tree/metric this
  // panel's checkboxes already use, across ALL trials (not the current UI
  // subset) so the file is reproducible on its own.
  const exportBoundary = useCallback(() => {
    if (!batchIdParam) {
      setExportStatus({ kind: "error", message: "No batch id in route." });
      return;
    }
    if (exportTree == null || exportTreePoints == null) {
      setExportStatus({
        kind: "error",
        message: "No parameter kd-tree yet — load a batch + clustering result first.",
      });
      return;
    }
    const egoClusterInfo = clusterInfo?.[exportEgo];
    const egoClusteringResult = clusteringResult?.[exportEgo];
    const silhouette = (
      egoClusteringResult?.scores as Record<string, number> | undefined
    )?.silhouetteScore;
    const k = egoClusterInfo
      ? "-1" in egoClusterInfo
        ? Object.keys(egoClusterInfo).length - 1
        : Object.keys(egoClusterInfo).length
      : 0;
    if (k < 1 || silhouette == null || egoClusteringResult == null) {
      setExportStatus({
        kind: "error",
        message: "Select a clustering result with k/silhouette first.",
      });
      return;
    }
    if (boundaryMetric == null) {
      setExportStatus({ kind: "error", message: "No boundary KPI selected." });
      return;
    }
    const folder = exportFolder ?? `${k}_cluster_s=${silhouette.toFixed(4)}`;
    const egoTrials = trajectoryAnalysis?.[exportEgo]?.trials ?? {};
    const egoBatch = Object.values(trajectoryAnalysis?.[exportEgo]?.batches ?? {})[0];

    // Payload parameterId (Mongo hash) -> human scenario parameter name, so
    // the export is readable without cross-referencing the GraphQL schema.
    // NOTE: trial.parameters[].parameterId does not match
    // batch.scenario.parameters[].id in this dataset (stale/orphaned ids —
    // see calculateDistance in redux/slices/batch.ts for the same finding).
    // Match by array position instead, same fix, same assumption: both
    // arrays are built in the same scenario-parameter order.
    const paramNameById: Record<string, string> = {};
    const firstTrialParams = Object.values(egoTrials)[0]?.parameters ?? [];
    const scenarioParams = egoBatch?.scenario?.parameters ?? [];
    firstTrialParams.forEach((tp, idx) => {
      const name = scenarioParams[idx]?.name;
      if (tp?.parameterId != null && name) {
        paramNameById[String(tp.parameterId)] = name;
      }
    });

    const labelByTrialId = (trialId: string): string | null => {
      const label = egoClusteringResult.data[trialId]?.label;
      return label != null ? String(label) : null;
    };
    const passedByTrialId = (trialId: string): boolean | null => {
      const trial = egoTrials[trialId];
      const metric = trial?.testObjectives?.criticalityMetrics.find(
        (m: any) =>
          `${m.keyPerformanceIndicator.id}` === String(boundaryMetric.kpi.id),
      );
      return metric?.passed ?? null;
    };

    setExportStatus({ kind: "running" });
    let result;
    try {
      result = computeBoundaries({
        treePoints: exportTreePoints,
        tree: exportTree,
        kNN,
        paramNameById,
        labelByTrialId,
        passedByTrialId,
      });
    } catch (e) {
      setExportStatus({ kind: "error", message: `Compute failed: ${String(e)}` });
      return;
    }

    fetch("/api/odd-boundary-export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        batchId: batchIdParam,
        egoName: exportEgo,
        folder,
        kNN,
        kpi: boundaryMetric.kpi,
        clustersIncluded: Object.keys(egoClusterInfo ?? {}).filter(
          (l) => l !== "-1",
        ),
        nTrialsConsidered: result.n_trials_considered,
        nTrialsWithoutClusterLabel: result.n_trials_without_cluster_label,
        collision_boundary: result.collision_boundary,
        cluster_boundary: result.cluster_boundary,
        all_trials: result.all_trials,
      }),
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d?.error ?? `HTTP ${r.status}`);
        return d;
      })
      .then(() => {
        setExportStatus({
          kind: "done",
          message: `Saved ${exportEgo} / ${folder}/odd/output/odd_boundary_export.json (+ odd_all_trials.json, + .kNN${kNN} snapshot) — ${result!.collision_boundary.boundary_trials.length} collision-boundary, ${result!.cluster_boundary.boundary_trials.length} cluster-boundary trials (kNN=${kNN}). ${result!.n_trials_without_cluster_label} of ${result!.n_trials_considered} trials have no cluster label (not part of the clustering fit) and are excluded from collision-boundary matching.`,
        });
      })
      .catch((e) => setExportStatus({ kind: "error", message: String(e) }));
  }, [
    batchIdParam,
    exportEgo,
    exportFolder,
    exportTree,
    exportTreePoints,
    trajectoryAnalysis,
    clusterInfo,
    clusteringResult,
    boundaryMetric,
    kNN,
  ]);

  return (
    <Stack rowGap={1}>
      <Stack>
        <Typography fontWeight="bold">Showing AVs</Typography>
        <Select<string[]>
          sx={{ width: "auto" }}
          size="small"
          label="Attributes"
          labelId="attributes-chip-label"
          multiple
          value={egos}
          onChange={(event: SelectChangeEvent<string[]>) => {
            const {
              target: { value },
            } = event;
            dispatch(
              batchSlice.actions.setEgos(
                // On autofill we get a stringified value.
                typeof value === "string" ? value.split(",") : value,
              ),
            );
          }}
          input={<OutlinedInput id="select-multiple-chip" label="Chip" />}
          renderValue={(selected) => (
            <Box
              component="div"
              sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}
            >
              {selected.map((value) => (
                <Chip
                  key={value}
                  label={value == "ITRI" ? "System A" : value}
                />
              ))}
            </Box>
          )}
          MenuProps={{
            PaperProps: {
              style: {
                maxHeight: 48 * 4.5 + 8,
                width: 250,
              },
            },
          }}
        >
          {batch?.egos?.map((e) => (
            <MenuItem
              key={e.name}
              value={e.name}
              style={getStyles(
                e.name,
                batch?.egos?.map((e) => e.name) ?? [],
                theme,
              )}
            >
              {e.name === "ITRI" ? "System A" : e.name}
            </MenuItem>
          ))}
        </Select>
      </Stack>
      <Stack
        sx={{
          minWidth: "200px",
          // borderStyle: "solid",
          // borderWidth: "1px",
          // borderColor: "divider",
        }}
      >
        <Typography fontWeight="bold">Cluster Selection</Typography>
        {Object.keys(trajectoryAnalysis ?? {}).map((egoName) => {
          let indeterminate = false;
          let checked = false;
          let checkedCount = 0;
          if (clusterInfo == null || !(egoName in clusterInfo)) {
            return null;
          }
          for (const label of Object.keys(clusterInfo[egoName] ?? {})) {
            if (
              clusterChecked[egoName] != null &&
              clusterChecked[egoName].has(label)
            ) {
              checkedCount += 1;
            }
          }
          if (
            clusterChecked[egoName] != null &&
            checkedCount === Object.keys(clusterInfo[egoName] ?? {}).length
          ) {
            checked = true;
          }
          if (checkedCount > 0 && !checked) {
            indeterminate = true;
          }
          return (
            <Stack key={egoName}>
              <Stack direction="row" alignItems="center">
                <Checkbox
                  sx={{ p: 0.5 }}
                  indeterminate={indeterminate}
                  checked={checked}
                  onChange={(event) => {
                    if (event.target.checked) {
                      setClusterChecked((prev) => {
                        return {
                          ...prev,
                          [egoName]: new Set([
                            ...Object.keys(clusterInfo[egoName] ?? {}),
                          ]),
                        };
                      });
                    } else {
                      setClusterChecked((prev) => {
                        return {
                          ...prev,
                          [egoName]: new Set(),
                        };
                      });
                    }
                  }}
                />
                <Typography>
                  {egoName === "ITRI" ? "System A" : egoName}
                </Typography>
              </Stack>
              <Stack
                direction="row"
                columnGap={1}
                rowGap={0}
                flexWrap="wrap"
                sx={{ pl: 1 }}
              >
                {Object.keys(clusterInfo[egoName] ?? {}).map((clusterLabel) => {
                  return (
                    <Stack
                      key={`${egoName}-${clusterLabel}`}
                      direction="row"
                      alignItems="center"
                    >
                      <Checkbox
                        sx={{ p: 0.5 }}
                        checked={
                          clusterChecked[egoName] != null &&
                          clusterChecked[egoName].has(clusterLabel)
                        }
                        onChange={(event) => {
                          if (event.target.checked) {
                            setClusterChecked((prev) => {
                              const newChecked = new Set(prev[egoName]);
                              newChecked.add(clusterLabel);
                              return { ...prev, [egoName]: newChecked };
                            });
                          } else {
                            setClusterChecked((prev) => {
                              const newChecked = new Set(prev[egoName]);
                              newChecked.delete(clusterLabel);
                              return { ...prev, [egoName]: newChecked };
                            });
                          }
                        }}
                      />
                      <Stack columnGap={1} direction="row" alignItems="center">
                        <Box
                          component="div"
                          sx={{
                            width: "18px",
                            height: "18px",
                            background:
                              clusterInfo && clusterInfo[egoName]
                                ? clusterInfo[egoName][clusterLabel].color
                                : "divider",
                          }}
                        />
                        <Typography>{clusterLabel}</Typography>
                      </Stack>
                    </Stack>
                  );
                })}
              </Stack>
            </Stack>
          );
        })}
      </Stack>
      <Stack
        rowGap={1}
        columnGap={1}
        sx={{
          minWidth: "200px",
        }}
      >
        <Typography fontWeight="bold">Collision Selection</Typography>
        {
          //   boundaryMetric?.kpi.name === "collision"
          // ? ["0", "1", "2"]
          // : ["0", "1"]
          ["0", "1"].map((label) => {
            // let text = "Fault";
            // if (label === "1") {
            //   text = "Safe";
            // } else if (label === "2") {
            //   text = "Non-Fault";
            // }
            let text = "Yes (Fail)";
            if (label === "1") {
              text = "No (Pass)";
            } else if (label === "2") {
              text = "Non-Fault";
            }
            return (
              <Stack key={label} direction="row" alignItems="center">
                <Checkbox
                  sx={{ p: 0.5 }}
                  checked={passFailChecked.has(label)}
                  onChange={(event) => {
                    if (event.target.checked) {
                      setPassFailChecked((prev) => {
                        const newChecked = new Set(prev);
                        newChecked.add(label);
                        return newChecked;
                      });
                    } else {
                      setPassFailChecked((prev) => {
                        const newChecked = new Set(prev);
                        newChecked.delete(label);
                        return newChecked;
                      });
                    }
                  }}
                />
                <Typography>{text}</Typography>
              </Stack>
            );
          })
        }
      </Stack>
      <Stack
        rowGap={1}
        columnGap={1}
        sx={{
          minWidth: "200px",
          borderStyle: "solid",
          borderWidth: "1px",
          borderColor: "divider",
          p: 1,
        }}
      >
        <Stack direction="row" alignItems="center">
          <Checkbox
            sx={{ p: 0.5 }}
            checked={onPassFailBoundaryChecked}
            onChange={(event) => {
              setOnPassFailBoundaryChecked(event.target.checked);
            }}
          />
          <Typography fontWeight="bold">On Collision Boundary</Typography>
        </Stack>
        <Stack direction="row" alignItems="center">
          <Checkbox
            sx={{ p: 0.5 }}
            checked={onClusterBoundaryChecked}
            onChange={(event) => {
              setOnClusterBoundaryChecked(event.target.checked);
            }}
          />
          <Typography fontWeight="bold">On Cluster Boundary</Typography>
        </Stack>
        {(onPassFailBoundaryChecked || onClusterBoundaryChecked) &&
          filteredTrialIds.length > 0 && (
            <Button
              size="small"
              draggable
              onDragStart={(event) => {
                const payload = {
                  trialIds: filteredTrialIds.map(String),
                  source: "boundary" as const,
                  total: filteredTrialIds.length,
                };
                event.dataTransfer.setData(TRIAL_DRAG_TYPE, JSON.stringify(payload));
                event.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => {
                chat.setAttachment({
                  trialIds: filteredTrialIds.map(String),
                  source: "boundary",
                  total: filteredTrialIds.length,
                });
                chat.setOpen(true);
              }}
            >
              Ask about {filteredTrialIds.length} boundary trials
            </Button>
          )}
        <Stack
          // direction="row"
          columnGap={1}
          rowGap={1}
        // flexWrap="wrap"
        // alignItems="center"
        >
          <Typography
            sx={{ color: "text.primary" }}
          // sx={{
          //   color:
          //     onPassFailBoundaryChecked || onClusterBoundaryChecked
          //       ? "text.primary"
          //       : "text.disabled",
          // }}
          >
            K Nearest Neighbors: {kNN}
          </Typography>
          <Slider
            defaultValue={5}
            step={1}
            marks
            min={1}
            max={50}
            value={kNN}
            // disabled={!onPassFailBoundaryChecked && !onClusterBoundaryChecked}
            onChange={(_event, value) => {
              setKNN(value);
            }}
          />
        </Stack>
        {egos.length > 1 && (
          <Select size="small" value={exportEgo} aria-label="Boundary export Ego"
            disabled={exportStatus.kind === "running"}
            onChange={(event) => { setExportEgoChoice(event.target.value); setExportStatus({ kind: "idle" }); }}>
            {egos.map((ego) => <MenuItem key={ego} value={ego}>{ego}</MenuItem>)}
          </Select>
        )}
        <Button
          size="small"
          variant="outlined"
          disabled={exportStatus.kind === "running"}
          onClick={exportBoundary}
        >
          Export ODD boundary (odd_boundary_export.json)
        </Button>
        {exportStatus.kind === "done" && (
          <Alert severity="success" sx={{ py: 0 }}>
            {exportStatus.message}
          </Alert>
        )}
        {exportStatus.kind === "error" && (
          <Alert severity="error" sx={{ py: 0 }}>
            {exportStatus.message}
          </Alert>
        )}
      </Stack>
      <Stack
        rowGap={1}
        columnGap={1}
        sx={{
          minWidth: "200px",
          borderStyle: "solid",
          borderWidth: "1px",
          borderColor: "divider",
          p: 1,
        }}
      >
        <Stack direction="row" alignItems="center">
          <Checkbox
            sx={{ p: 0.5 }}
            checked={changeChecked}
            onChange={(event) => {
              setChangeChecked(event.target.checked);
            }}
          />
          <Typography fontWeight="bold">{`${toTitleSpaceCase(
            selectedMetric?.kpi.name ?? "",
          )} Gradient Magnitude`}</Typography>
        </Stack>
        <Stack>
          <Typography
            fontSize={18}
            // sx={{ color: changeChecked ? "text.primary" : "text.disabled" }}
            sx={{ color: "text.primary" }}
          >
            {`≥ ${changeThreshold}`}
          </Typography>
          <Stack>
            <Slider
              defaultValue={0}
              step={0.01}
              min={selectedMetric?.gradMin ?? 0}
              max={selectedMetric?.gradMax ?? 1}
              value={changeThreshold}
              // disabled={!changeChecked}
              onChange={(_event, value) => {
                setChangeThreshold(value);
              }}
            />
          </Stack>
          <Stack direction="row" justifyContent="center" alignItems="center">
            <LegendThreshold scale={metricGradMagScale}>
              {(labels) =>
                labels.map((label, i) => (
                  <Box
                    key={`legend-quantile-${i}`}
                    sx={{
                      flex: 1,
                      width: "10px",
                      height: "20px",
                      background: label.value,
                    }}
                  />
                ))
              }
            </LegendThreshold>
          </Stack>
          <Stack direction="row" justifyContent="space-between">
            <Typography fontSize={16} sx={{ mr: "3px" }}>
              {selectedMetric?.gradMin?.toFixed(2)}
            </Typography>
            <Typography fontSize={16} sx={{ ml: "3px" }}>
              {selectedMetric?.gradMax?.toFixed(2)}
            </Typography>
          </Stack>
        </Stack>
      </Stack>
      <Stack direction="row" alignItems="center">
        <Checkbox
          checked={plotChecked}
          onChange={(_event) => {
            setPlotChecked((prev) => !prev);
          }}
        />
        <Typography fontWeight="bold">Selection on Views</Typography>
      </Stack>
      <Stack direction="row" rowGap={1} columnGap={1}>
        <Button
          sx={{ flex: 2 }}
          variant="contained"
          loading={loading}
          onClick={() => setLoading(true)}
        >
          Filter
        </Button>
        <Button
          sx={{ flex: 1 }}
          size="small"
          variant="outlined"
          onClick={(event) => {
            reset();
          }}
        >
          Reset
        </Button>
      </Stack>
    </Stack>
  );
}

function getStyles(name: string, attributes: readonly string[], theme: any) {
  return {
    fontWeight: attributes.includes(name)
      ? theme.typography.fontWeightMedium
      : theme.typography.fontWeightRegular,
  };
}
