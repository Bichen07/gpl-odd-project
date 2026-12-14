"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, Link, Paper, Stack, TextField, ToggleButton, Typography } from "@mui/material";
import EgoTimelineBox from "@/app/_shared/components/EgoTimelineBox";
import { AVOIDABILITY_SAVED, avoidabilityEndpoint, avoidabilityListEndpoint, bundledAvoidabilityTrials, type AvoidabilityScope } from "./avoidabilityScope";

import AvoidabilityCharts, { type ComparisonTrace } from "./AvoidabilityCharts";
import AvoidabilityMap from "./AvoidabilityMap";
import { type Frame } from "./avoidabilitySeries";
import { ReplayerTimeline, type ReplayTimelineMarker } from "./ReplayerChrome";

type Tracks = Record<string, Frame[]>;
type Alternative = {
  id: string;
  label: string;
  csv?: string;
  resolved?: boolean;
  intervention: number;
  ego: Frame[];
  clearanceFromIntervention?: boolean;
  finding?: string;
  limitation?: string;
  evaluationEnd?: number;
  clearanceLowerBounds: Record<string, number>;
  parameters?: { brakeStart?: number };
  summary: string;
  reason: string;
  requestText?: string;
};
type LatestStart = {
  id: string;
  action: "brake" | "accelerate";
  rateMps2: number;
  targetSpeedMps: number | null;
  vsccReference: boolean;
  conflictActor: string;
  evaluationEnd: number;
  modeledTraffic: boolean;
  testedStarts: number;
  unresolvedStarts: number;
  status: "passed" | "no_pass" | "unresolved" | "no_eligible_start";
  startTime?: number;
  leadTime?: number;
  startGapM?: number;
  startSpeedMps?: number;
  stoppingDistanceM?: number;
  clearTime?: number;
  clearSpeedMps?: number;
  nextLaterTest?: { time: number; status: "failed" | "unresolved" } | null;
};
type Replay = {
  conflictActor: string;
  impactTime?: number;
  generated?: boolean;
  evidenceFingerprint?: string;
  recordedEnd: number;
  evaluationEnd: number;
  continuation: string;
  scriptedTrafficEarliest?: number;
  original: Tracks;
  traffic: Tracks;
  alternatives: Alternative[];
  latestStarts?: LatestStart[];
  conditionalSavedTraffic?: boolean;
  sourceRecording?: string;
  donors?: Record<string, string>;
  minimumClearanceM?: number;
  liability?: string;
};

type GenerationResult = { status: string; message?: string; replay?: Replay; cached?: boolean; savedTrafficAvailable?: boolean; manualId?: string; csv?: string };
type Maneuver = { action: string; startTime: number; rate: number; targetSpeed: number };

function speedAlternative(candidate: Alternative) {
  const offset = (candidate.parameters as { leftOffsetTargetM?: number } | undefined)?.leftOffsetTargetM;
  return candidate.id !== "left" && candidate.id !== "right" && candidate.id !== "stop"
    && !candidate.id.startsWith("program-") && !candidate.label.toLowerCase().startsWith("shift")
    && (offset == null || offset === 0);
}

function pathsSeparated(track: Frame[], others: Frame[][], gap = 0.5) {
  return others.every((other) => {
    const count = Math.min(track.length, other.length);
    if (!count) return true;
    let peak = 0;
    for (let index = 0; index < count; index += 1) {
      const distance = Math.hypot(track[index][1] - other[index][1], track[index][2] - other[index][2]);
      if (distance > peak) peak = distance;
    }
    return peak >= gap;
  });
}

const colors = { original: "#ce4961", fallback: "#64748b" };
// Paul Tol's vibrant set, ordered so neighboring paths stay far apart in hue.
// Red and magenta are left out because the recorded path already uses that range.
const alternativeColors = ["#0077BB", "#EE7733", "#009988", "#332288", "#BB5500", "#33BBEE"];
const alternativeDashes = [undefined, "2 3", "8 3", "9 3 2 3", "2 2 5 2", "12 4"];
const VSCC_SOURCE = {
  url: "https://www.vscc.org.tw/Home/Content/3505",
  section: "Attachment 100 §5.2.1.2, PDF p. 4 (1150626 edition)",
};
const latestStatus = {
  no_pass: "No tested start cleared the encounter.",
  unresolved: "No pass demonstrated. Some starts could not be resolved.",
  no_eligible_start: "No eligible recorded start for this profile.",
};
const manualDefaults = { action: "brake", startTime: "0", rate: "2", targetSpeed: "4" };

function comparisonAlternatives(replay: Replay, preferred?: string | null) {
  const candidates = replay.alternatives.filter(speedAlternative);
  const preferredTrace = candidates.find((candidate) => candidate.id === preferred);
  const kept: Alternative[] = [];
  for (const candidate of preferredTrace ? [preferredTrace, ...candidates.filter((item) => item !== preferredTrace)] : candidates) {
    if (pathsSeparated(candidate.ego, kept.map((item) => item.ego))) kept.push(candidate);
  }
  return kept;
}

function ReplayScene({ data, time, selected, traces, borderColor }: {
  data: Replay; time: number; selected?: Alternative; traces: ComparisonTrace[]; borderColor: string;
}) {
  const visible = traces.filter((trace) => trace.visible);
  const focus = (selected && visible.find((trace) => trace.id === selected.id))
    ?? visible.find((trace) => trace.id !== "original") ?? visible[0];
  return <Paper variant="outlined" sx={{ overflow: "hidden", flexShrink: 0 }}>
    <AvoidabilityMap traces={traces} focus={focus?.frames ?? data.original.Ego} original={data.original.Ego} traffic={data.traffic}
      conflictActor={data.conflictActor} time={time} intervention={focus?.intervention ?? selected?.intervention ?? 0}
      borderColor={borderColor} />
  </Paper>;
}

export default function TrialReplay({ trialId, scope, initialTime, recordedColor, recordedCluster, recordedEvents = [] }: {
  trialId: string;
  scope?: AvoidabilityScope;
  initialTime?: number;
  recordedColor?: string;
  recordedCluster?: string;
  recordedEvents?: { t: number; text: string }[];
}) {
  const endpoint = scope ? avoidabilityEndpoint(scope, { trial: trialId }) : null;
  const hasExample = scope
    ? bundledAvoidabilityTrials[scope.batch]?.includes(trialId)
    : Object.values(bundledAvoidabilityTrials).some((ids) => ids.includes(trialId));
  const files = `/trial-replays/${trialId}`;
  const [data, setData] = useState<Replay | null>(null);
  const [previewReplay, setPreviewReplay] = useState<Replay | null>(null);
  const [downloadFingerprint, setDownloadFingerprint] = useState<string>();
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState(manualDefaults);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [savedTrafficAvailable, setSavedTrafficAvailable] = useState(false);
  const [feedback, setFeedback] = useState<{ severity: "info" | "error"; text: string } | null>(null);
  const [maneuver, setManeuver] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showRecordedAnalysis, setShowRecordedAnalysis] = useState(false);
  const clock = useRef(time);

  const applyReplay = useCallback((replay: Replay, choice?: string, startTime?: number) => {
    setData(replay);
    const alternatives = comparisonAlternatives(replay, choice);
    const candidate = alternatives.find((item) => item.id === choice) ?? alternatives[0];
    setManeuver(candidate?.id ?? null);
    setHidden(new Set(alternatives.filter((item) => item.id !== candidate?.id).map((item) => item.id)));
    setPlaying(false);
    clock.current = startTime == null ? candidate?.intervention ?? 0 : Math.max(0, Math.min(startTime, replay.evaluationEnd));
    setTime(clock.current);
  }, [scope?.batch, trialId]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    void (async () => {
      try {
        const requests = await Promise.all([
          endpoint ? fetch(endpoint, { signal }).then((r) => r.ok ? r.json() as Promise<GenerationResult> : null).catch(() => null) : null,
          hasExample ? fetch(files + "/replay.json", { signal }).then((r) => r.ok ? r.json() as Promise<Replay> : null).catch(() => null) : null,
        ]);
        if (signal.aborted) return;
        const [stored, example] = requests;
        if (stored?.replay?.generated && stored.replay.alternatives.length === 0) {
          setFeedback({ severity: "info", text: "The previous search found no candidate that passed the clearance and road checks." });
        }
        if (stored?.status === "unavailable" && stored.message) {
          setFeedback({ severity: "error", text: stored.message });
        }
        const replay = stored?.replay?.latestStarts || stored?.replay?.alternatives.length
          ? stored.replay : example ?? stored?.replay;
        setDownloadFingerprint(stored?.replay?.latestStarts ? stored.replay.evidenceFingerprint : undefined);
        if (replay) applyReplay(replay, undefined, initialTime);
        if (!endpoint && !replay) setFeedback({ severity: "error", text: `The trial ${trialId} replay could not be loaded.` });
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [applyReplay, endpoint, files, hasExample, initialTime, trialId]);

  async function generate(maneuver?: Maneuver, useSavedTraffic = false) {
    if (!endpoint) return;
    setGenerating(true);
    setPlaying(false);
    setFeedback(null);
    try {
      const response = await fetch(maneuver ? `${endpoint}&manual=1` : useSavedTraffic ? `${endpoint}&savedTraffic=1` : endpoint, {
        method: "POST",
        ...(maneuver ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(maneuver) } : {}),
      });
      const result = await response.json() as GenerationResult;
      if (!useSavedTraffic) setSavedTrafficAvailable(result.savedTrafficAvailable === true);
      if (response.ok && result.status === "ok" && result.replay?.generated && scope) {
        window.dispatchEvent(new CustomEvent(AVOIDABILITY_SAVED, { detail: avoidabilityListEndpoint(scope.batch, scope.ego) }));
      }
      if (!response.ok || result.status !== "ok" || !result.replay) {
        setFeedback({ severity: "error", text: result.message ?? "The avoidance generator could not complete the search." });
      } else if (result.manualId && result.replay) {
        const replay = result.replay;
        const existing = previewReplay?.evidenceFingerprint === replay.evidenceFingerprint
          ? previewReplay?.alternatives.filter((candidate) => candidate.id.startsWith("manual-") && candidate.id !== result.manualId) ?? []
          : [];
        const next = { ...replay, alternatives: [...existing, ...replay.alternatives] };
        setPreviewReplay(next);
        setManualOpen(false);
        applyReplay(next, result.manualId);
      } else {
        setDownloadFingerprint(result.replay.evidenceFingerprint);
        applyReplay(result.replay);
        setFeedback({ severity: "info", text: result.replay.conditionalSavedTraffic ? "Compared against the saved traffic model."
          : result.cached ? "Loaded the previously generated result." : "Generated and saved the avoidance candidates." });
      }
    } catch {
      setFeedback({ severity: "error", text: "The avoidance generator is unavailable." });
    } finally {
      setGenerating(false);
    }
  }

  useEffect(() => {
    if (!playing || !data) return;
    let previous: number | undefined;
    let request = 0;
    const tick = (now: number) => {
      if (previous !== undefined) {
        clock.current = Math.min(data.evaluationEnd, clock.current + (now - previous) / 1000);
        setTime(clock.current);
      }
      previous = now;
      if (clock.current < data.evaluationEnd) request = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [data, playing]);

  function seek(value: number) {
    clock.current = value;
    setPlaying(false);
    setTime(value);
  }

  const alternatives = useMemo(() => data ? comparisonAlternatives(data, data.latestStarts?.some((profile) => profile.id === maneuver) ? maneuver : null) : [], [data, maneuver]);
  const visibleAlternatives = alternatives.filter((candidate) => !hidden.has(candidate.id));
  const selected = visibleAlternatives.find((candidate) => candidate.id === maneuver)
    ?? visibleAlternatives[0] ?? alternatives[0];
  const traces = useMemo<ComparisonTrace[]>(() => {
    if (!data) return [];
    return [
      { id: "original", label: "Original Ego", color: recordedColor ?? colors.original, dash: "5 4",
        frames: data.original.Ego, actors: data.original, visible: !hidden.has("original") },
      ...alternatives.map((candidate, index) => ({
        id: candidate.id, label: candidate.label, frames: candidate.ego, actors: data.traffic,
        color: alternativeColors[index % alternativeColors.length],
        dash: alternativeDashes[index % alternativeDashes.length],
        intervention: candidate.intervention, brakeStart: candidate.parameters?.brakeStart,
        visible: !hidden.has(candidate.id),
      })),
    ];
  }, [alternatives, data, hidden, recordedColor]);

  const changeManual = (key: keyof typeof manual, value: string) => setManual((current) => ({ ...current, [key]: value }));
  const generator = endpoint && <Stack spacing={1} sx={{ flexShrink: 0 }}>
    <Stack direction="row" flexWrap="wrap" gap={1}>
      <Button size="small" variant="outlined" disabled={loading || generating} onClick={() => void generate()}>
        {generating ? "Evaluating…" : "Generate avoidance trajectories"}
      </Button>
      {savedTrafficAvailable && !data?.conditionalSavedTraffic &&
        <Button size="small" variant="outlined" disabled={generating} onClick={() => void generate(undefined, true)}>
          Compare with saved traffic
        </Button>}
      <Button size="small" aria-expanded={manualOpen} disabled={loading || generating} onClick={() => {
        if (!manualOpen) changeManual("startTime", clock.current.toFixed(2));
        setManualOpen(!manualOpen);
      }}>Try a maneuver</Button>
    </Stack>
    {manualOpen && <Stack component="form" direction="row" alignItems="center" flexWrap="wrap" gap={1}
      onSubmit={(event) => {
        event.preventDefault();
        void generate({ action: manual.action, startTime: Number(manual.startTime), rate: Number(manual.rate),
          targetSpeed: Number(manual.targetSpeed) });
      }}>
      <TextField select label="Maneuver" size="small" value={manual.action} onChange={(event) => {
        const action = event.target.value;
        setManual((current) => ({ ...current, action, rate: action === "accelerate" ? "0.75" : "2" }));
      }} slotProps={{ select: { native: true } }} sx={{ minWidth: 138 }}>
        <option value="brake">Brake</option>
        <option value="accelerate">Accelerate</option>
      </TextField>
      <TextField required size="small" type="number" label="Start time [s]" value={manual.startTime}
        onChange={(event) => changeManual("startTime", event.target.value)}
        slotProps={{ htmlInput: { min: 0, max: 60, step: "any" } }} sx={{ width: 125 }} />
      <TextField required size="small" type="number"
        label={manual.action === "brake" ? "Deceleration [m/s²]" : "Acceleration [m/s²]"}
        value={manual.rate} onChange={(event) => changeManual("rate", event.target.value)}
        slotProps={{ htmlInput: { min: 0.2, max: manual.action === "brake" ? 5 : 2, step: "any" } }} sx={{ width: 155 }} />
      {manual.action === "accelerate" && <TextField required size="small" type="number" label="Target speed [m/s]"
        value={manual.targetSpeed} onChange={(event) => changeManual("targetSpeed", event.target.value)}
        slotProps={{ htmlInput: { min: 0.1, max: 15, step: "any" } }} sx={{ width: 150 }} />}
      <Button type="submit" size="small" variant="contained" disabled={generating}>Preview maneuver</Button>
    </Stack>}
    {feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
  </Stack>;
  if (loading) return <Typography role="status" sx={{ p: 2 }}>Loading trial {trialId}…</Typography>;
  if (!data) return <Stack spacing={1} sx={{ p: 2, overflow: "auto" }}>
    {generator}
    {!endpoint && feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
    {endpoint && !feedback && <Typography variant="body2">The recorded trial could not be loaded.</Typography>}
  </Stack>;

  const clearance = selected ? Object.entries(selected.clearanceLowerBounds)
    .map(([actor, value]) => `${value.toFixed(2)} m to ${actor}`).join(" and ") : "";
  const selectedEnd = selected?.evaluationEnd ?? data.evaluationEnd;
  const borderColor = recordedColor ?? colors.fallback;
  const events = recordedEvents.filter(({ t }) => Number.isFinite(t) && t >= 0 && t <= data.recordedEnd)
    .sort((a, b) => a.t - b.t);
  const recordedTitle = recordedCluster == null ? `Trial ${trialId}` : `C${recordedCluster} · Trial ${trialId}`;
  const recordedMarkers: ReplayTimelineMarker[] = showRecordedAnalysis
    ? Array.from(new Set(events.map(({ t }) => t))).map((t) => ({
      key: `recorded-${t}`, t, background: borderColor, shape: "circle", trials: [recordedTitle],
    }))
    : [];
  const showBehavior = visibleAlternatives.length > 0;
  const impactTime = data.impactTime;
  const behaviorMarks = visibleAlternatives.map((candidate) => ({
    id: candidate.id,
    time: candidate.intervention,
    label: data.latestStarts?.some((profile) => profile.id === candidate.id)
      ? `Latest tested ${candidate.parameters?.brakeStart != null ? "brake" : "acceleration"} start · ${candidate.label}`
      : candidate.label,
    color: traces.find((trace) => trace.id === candidate.id)?.color ?? colors.fallback,
  })).sort((a, b) => a.time - b.time || a.label.localeCompare(b.label));
  const behaviorMarkers: ReplayTimelineMarker[] = behaviorMarks.map((mark) => {
    const group = behaviorMarks.filter((other) => Math.abs(other.time - mark.time) < 0.05);
    const place = group.findIndex((other) => other.id === mark.id);
    return {
      key: `behavior-${mark.id}`, t: mark.time, background: mark.color, shape: "diamond",
      trials: [`Behavior change · ${mark.label}`], nudgeY: (place - (group.length - 1) / 2) * 10,
    };
  });
  const timelineMarkers: ReplayTimelineMarker[] = [
    ...recordedMarkers.filter(({ t }) => t !== impactTime && !behaviorMarks.some((mark) => Math.abs(mark.time - t) < 0.01)),
    ...behaviorMarkers,
    ...(impactTime == null ? [] : [{ key: "impact", t: impactTime, background: recordedColor ?? colors.original, shape: "circle" as const,
      trials: ["Impact"] }]),
  ];
  const markers = [
    ...behaviorMarks.map((mark) => ({ time: mark.time, label: mark.label, color: mark.color })),
    ...(impactTime == null ? [] : [{ time: impactTime, label: "Impact", color: recordedColor ?? colors.original }]),
    ...(impactTime == null || data.recordedEnd !== impactTime ? [{ time: data.recordedEnd, label: "End of recording", color: "#64748b" }] : []),
  ];

  const showLatest = (report: LatestStart) => {
    if (report.startTime == null) return;
    setManeuver(report.id);
    setHidden((current) => {
      const next = new Set(current);
      next.delete(report.id);
      return next;
    });
    seek(report.startTime);
  };
  const downloadReport = (report: LatestStart) => {
    const reportUrl = URL.createObjectURL(new Blob([JSON.stringify({
      ...report, trialId, sourceRecording: data.sourceRecording,
      evidenceFingerprint: data.evidenceFingerprint, originalImpactTime: data.impactTime,
      recordedEnd: data.recordedEnd, minimumClearanceM: data.minimumClearanceM,
      donors: data.donors, trafficAssumptions: data.continuation,
      conditionalSavedTraffic: data.conditionalSavedTraffic,
      source: report.vsccReference ? VSCC_SOURCE : undefined,
    }, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = reportUrl;
    link.download = `trial-${trialId}-${report.id}-start-report.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(reportUrl), 1000);
  };
  const allSelected = traces.every((trace) => trace.visible);

  return <Stack spacing={1.5} sx={{
    p: 1.5, flex: 1, minHeight: 0, overflow: "hidden",
    containerType: "inline-size", containerName: "replay-comparison",
  }}>
    {generator}
    <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1.5} sx={{ flexShrink: 0 }}>
      <Stack direction="row" gap={0.5} flexWrap="wrap" alignItems="center"
        role="group" aria-label="Show trajectories" sx={{ minWidth: 0, maxWidth: "100%" }}>
        {traces.length > 1 && (
          <Button size="small" onClick={() => setHidden(new Set(allSelected ? traces.map((trace) => trace.id) : []))}>
            {allSelected ? "Unselect all" : "Select all"}
          </Button>
        )}
        {traces.map((trace) => <Button key={trace.id} size="small" aria-pressed={trace.visible}
          variant={trace.visible ? "outlined" : "text"} onClick={() => {
            if (!trace.visible && trace.id !== "original") setManeuver(trace.id);
            setHidden((current) => {
              const next = new Set(current);
              if (next.has(trace.id)) next.delete(trace.id);
              else next.add(trace.id);
              return next;
            });
          }} sx={{ color: trace.color, maxWidth: "100%", textAlign: "left" }}>
          <svg aria-hidden="true" width={18} height={8} viewBox="0 0 18 8"
            style={{ display: "block", marginRight: 6, flexShrink: 0 }}>
            <line x1="0" x2="18" y1="4" y2="4" stroke="currentColor" strokeWidth="2" strokeDasharray={trace.dash} />
          </svg>
          {trace.label}
        </Button>)}
      </Stack>
    </Stack>
    <Box sx={{
      flex: 1, minHeight: 0, display: "grid", gap: 2, alignItems: "stretch", overflow: "hidden",
      gridTemplateColumns: "minmax(0, 1fr)",
      "@container replay-comparison (min-width: 900px)": { gridTemplateColumns: "minmax(0, 5fr) minmax(0, 4fr)" },
    }}>
      <Stack spacing={1} sx={{ minWidth: 0, minHeight: 0, overflowY: "auto" }}>
        <ReplayScene data={data} time={time} selected={selected} traces={traces} borderColor={borderColor} />
        <ReplayerTimeline value={time} end={data.evaluationEnd} step={0.01} markers={timelineMarkers} onSeek={seek} />
        <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
          <Typography component="output" aria-label="Current replay time" variant="body2"
            sx={{ width: 66, fontVariantNumeric: "tabular-nums" }}>{time.toFixed(2)} s</Typography>
          <Button size="small" variant="contained" onClick={() => {
            if (clock.current >= data.evaluationEnd) seek(showBehavior && selected ? selected.intervention : 0);
            setPlaying(!playing);
          }}>{playing ? "Pause" : "Play"}</Button>
          {(events.length > 0 || data.liability) && <ToggleButton size="small" value="recorded-analysis" selected={showRecordedAnalysis}
            onChange={() => setShowRecordedAnalysis((visible) => !visible)}>Recorded analysis</ToggleButton>}
          {showBehavior && <Typography variant="caption" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
            <Box component="span" aria-hidden="true" sx={{ width: 8, height: 8, bgcolor: "text.primary", transform: "rotate(45deg)" }} />
            Behavior change
          </Typography>}
          {impactTime != null && <Typography variant="caption" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
            <Box component="span" aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: recordedColor ?? colors.original }} />
            Impact
          </Typography>}
        </Stack>
        <Stack spacing={1} sx={{ minHeight: 0 }}>
          {showRecordedAnalysis && events.length > 0 && (
            <EgoTimelineBox summary={events} timeSec={Math.min(time, data.recordedEnd)}
              title={`Recorded analysis · ${recordedTitle}`} variant="chat" borderColor={borderColor} compact />
          )}
          {!!data.latestStarts?.length && <Paper variant="outlined" sx={{ p: 1.25 }}>
            <Stack spacing={0.75}>
              <Typography variant="subtitle2">Latest tested maneuver starts</Typography>
              {data.conditionalSavedTraffic && <Alert severity="warning">
                Conditional comparison. The original traffic script is missing, so other vehicles follow the saved traffic model.
                Their response to an earlier Ego maneuver is unknown.
              </Alert>}
              {data.latestStarts.map((report) => (
                <Stack key={report.id} spacing={0.25} sx={{ borderTop: 1, borderColor: "divider", pt: 0.75 }}>
                  <Typography variant="body2" fontWeight={600}>
                    {report.action === "brake" ? "Brake and hold" : "Accelerate"} · {report.rateMps2.toFixed(2)} m/s²
                    {report.targetSpeedMps != null && ` to ${report.targetSpeedMps.toFixed(2)} m/s`}
                  </Typography>
                  {report.status === "passed" && report.startTime != null
                    ? <>
                      <Stack direction="row" flexWrap="wrap" gap={0.5} alignItems="center">
                        <Button size="small" onClick={() => showLatest(report)} sx={{ px: 0, minWidth: 0 }}>
                          {report.startTime.toFixed(3)} s
                        </Button>
                        <Typography variant="body2">· {report.leadTime?.toFixed(3)} s before impact</Typography>
                        {endpoint && downloadFingerprint != null && downloadFingerprint === data.evidenceFingerprint &&
                          <Button size="small" href={`${endpoint}&csv=${report.id}${data.conditionalSavedTraffic ? "&savedTraffic=1" : ""}`}>CSV</Button>}
                        <Button size="small" onClick={() => downloadReport(report)}>Report</Button>
                      </Stack>
                      <Typography variant="caption">
                        {report.startGapM?.toFixed(2)} m lower-bound body gap to {report.conflictActor} · Ego {report.startSpeedMps?.toFixed(2)} m/s
                        {report.stoppingDistanceM != null && ` · ${report.stoppingDistanceM.toFixed(2)} m to stop`}
                        {report.clearTime != null && ` · clears ${report.conflictActor} at ${report.clearTime.toFixed(3)} s at ${report.clearSpeedMps?.toFixed(2)} m/s`}
                      </Typography>
                      {report.nextLaterTest && <Typography variant="caption" color="text.secondary">
                        Next tested start {report.nextLaterTest.time.toFixed(3)} s · {report.nextLaterTest.status === "failed" ? "failed checks" : "unresolved"}
                        {report.unresolvedStarts > 0 && ` · ${report.unresolvedStarts} later starts unresolved`}
                      </Typography>}
                    </>
                    : <Typography variant="body2">{latestStatus[report.status === "passed" ? "unresolved" : report.status]}</Typography>}
                </Stack>
              ))}
              <Typography variant="caption" color="text.secondary">
                Starts refer to recorded actuation samples. Results use {data.latestStarts[0].modeledTraffic
                  ? `modeled traffic after ${data.recordedEnd.toFixed(2)} s` : "recorded traffic"}.
              </Typography>
              <Typography variant="caption" color="text.secondary">
                The 5.0 m/s² profile uses the minimum brake command in the specified AEBS test as a reference.
                The replay assumes Ego achieves that deceleration. Actual capability and test compliance require vehicle evidence.{" "}
                <Link href="/api/collision-avoidability?reference=vscc-100#page=4" target="_blank" rel="noopener noreferrer">VSCC {VSCC_SOURCE.section}</Link>
              </Typography>
            </Stack>
          </Paper>}
          {showBehavior && <Alert severity={selected.finding ? "warning" : "info"}>
            {selected.finding || (selected.resolved === false
              ? `No contact through ${selectedEnd.toFixed(2)} s. Full encounter avoidance is unresolved.`
              : `No contact in the modeled encounter through ${selectedEnd.toFixed(2)} s.`)}
            {selected.limitation && ` ${selected.limitation}`}
            {" "}Conservative clearance bounds{selected.clearanceFromIntervention ? " from the behavior change" : ""} were {clearance}. {data.continuation}
          </Alert>}
          {showBehavior && alternatives.length > 1 && <Stack direction="row" gap={0.5} flexWrap="wrap" role="group" aria-label="Choose maneuver details">
            {alternatives.map((candidate) => <Button key={candidate.id} size="small"
              variant={selected.id === candidate.id ? "contained" : "outlined"}
              onClick={() => {
                setManeuver(candidate.id);
                setHidden((current) => {
                  const next = new Set(current);
                  next.delete(candidate.id);
                  return next;
                });
              }}>{candidate.label}</Button>)}
          </Stack>}
          {showBehavior && selected.requestText && <Typography variant="body2"><strong>Input</strong> · {selected.requestText}</Typography>}
          {showBehavior && <Typography variant="body2"><strong>{selected.label}</strong> · {selected.summary} {selected.reason}</Typography>}
          {showRecordedAnalysis && data.liability && <Stack spacing={0.5} component="section" aria-label="Collision liability">
            <Typography variant="subtitle2">Original collision liability</Typography>
            <Typography variant="body2">{data.liability}</Typography>
          </Stack>}
        </Stack>
      </Stack>
      <AvoidabilityCharts traces={traces} conflictActor={data.conflictActor} traffic={data.traffic}
        end={data.evaluationEnd} recordedEnd={data.recordedEnd} time={time} markers={markers} seek={seek} />
    </Box>
  </Stack>;
}
