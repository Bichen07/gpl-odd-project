"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Box, Paper, Stack, TextField, ToggleButton, Typography } from "@mui/material";
import { ACCELERATION_WINDOW_S, accelerationSeries, clearanceSeries, speedSeries, type Frame, type Sample } from "./avoidabilitySeries";

export type ComparisonTrace = {
  id: string;
  label: string;
  color: string;
  dash?: string;
  intervention?: number;
  brakeStart?: number;
  frames: Frame[];
  actors: Record<string, Frame[]>;
  visible: boolean;
};

type Marker = { time: number; label: string; color: string };
type ChartTrace = Pick<ComparisonTrace, "id" | "label" | "color" | "dash" | "visible"> & {
  samples: Sample[];
  legendGroup?: string;
};

const metrics = [
  { id: "speed", label: "Ego speed", unit: "m/s" },
  { id: "acceleration", label: "Ego longitudinal acceleration", unit: "m/s²" },
  { id: "clearance", label: "Vehicle clearance", unit: "m" },
] as const;

const W = 480;
const H = 154;
const L = 48;
const R = 14;
const T = 9;
const B = 26;
const actorColors = ["#a25300", "#3668b0", "#7a4086", "#008374", "#a33162", "#586328"];

function sampleValue(samples: Sample[], time: number) {
  if (!samples.length || time < samples[0][0] || time > samples[samples.length - 1][0]) return undefined;
  const next = samples.findIndex(([at]) => at > time);
  if (next < 0) return samples[samples.length - 1][1];
  const [a, b] = [samples[next - 1], samples[next]];
  return a[1] + (b[1] - a[1]) * (time - a[0]) / (b[0] - a[0]);
}

function Chart({ label, unit, traces, end, recordedEnd, time, markers, seek, controls, note }: {
  label: string; unit: string; traces: ChartTrace[]; end: number; recordedEnd: number;
  time: number; markers: Marker[]; seek: (time: number) => void;
  controls?: ReactNode; note?: string;
}) {
  const x = (t: number) => L + (t / end) * (W - L - R);
  const { ticks, zero, paths } = useMemo(() => {
    let low = 0;
    let high = 0;
    for (const trace of traces) {
      for (const [, value] of trace.samples) {
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    }
    if (high === low) high = low + 1;
    const y = (value: number) => H - B - (value - low) / (high - low) * (H - T - B);
    return {
      ticks: [high, (high + low) / 2, low].map((value) => ({ value, y: y(value) })),
      zero: y(0),
      paths: traces.map(({ samples, ...trace }) => ({
        ...trace, d: samples.map(([at, value], i) =>
          `${i === 0 ? "M" : "L"}${(L + at / end * (W - L - R)).toFixed(2)},${y(value).toFixed(2)}`).join(" "),
      })),
    };
  }, [end, traces]);
  return <Paper variant="outlined" component="section" aria-label={label} sx={{ p: 1, minWidth: 0 }}>
    <Typography variant="subtitle2">{label} [{unit}]</Typography>
    {controls}
    {note && <Typography variant="caption" color="text.secondary">{note}</Typography>}
    <Box component="svg" role="group" aria-label={`${label} versus time. Click to seek the Replayer.`}
      width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
      onClick={(event: React.MouseEvent<SVGSVGElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const at = ((event.clientX - rect.left) / rect.width * W - L) / (W - L - R);
        seek(Math.max(0, Math.min(end, at * end)));
      }}
      sx={{ display: "block", cursor: "crosshair", color: "text.secondary" }}>
      {recordedEnd < end && <rect x={x(recordedEnd)} y={T} width={x(end) - x(recordedEnd)} height={H - T - B}
        fill="#6385ab" opacity={0.12} />}
      {ticks.map(({ value, y }) => <g key={value}>
        <line x1={L} x2={W - R} y1={y} y2={y} stroke="currentColor" opacity={0.22} />
        <text x={L - 7} y={y + 4} textAnchor="end" fontSize={11} fill="currentColor">{Number(value.toFixed(2))}</text>
      </g>)}
      <line x1={L} x2={W - R} y1={zero} y2={zero} stroke="currentColor" opacity={0.45} />
      {[0, 1, 2, 3, 4].map((i) => {
        const t = end * i / 4;
        return <text key={i} x={x(t)} y={H - 7} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}
          fontSize={11} fill="currentColor">{Number(t.toFixed(2))} s</text>;
      })}
      {paths.filter((path) => path.visible).map((path) => <path key={path.id} data-series={path.label} d={path.d} fill="none" stroke={path.color}
        strokeWidth={2} strokeDasharray={path.dash} vectorEffect="non-scaling-stroke" />)}
      <line data-replay-cursor={time.toFixed(2)} x1={x(time)} x2={x(time)}
        y1={T} y2={H - B} stroke="currentColor" strokeWidth={1.5} />
      {markers.map((marker) => <g key={marker.label} role="button" tabIndex={0}
        aria-label={`${marker.label} · ${marker.time.toFixed(3)} s`}
        onClick={(event) => { event.stopPropagation(); seek(marker.time); }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.stopPropagation();
            seek(marker.time);
          }
        }}>
        <title>{marker.label} · {marker.time.toFixed(3)} s</title>
        <line x1={x(marker.time)} x2={x(marker.time)} y1={T} y2={H - B}
          stroke="transparent" strokeWidth={10} />
        <line x1={x(marker.time)} x2={x(marker.time)} y1={T} y2={H - B}
          stroke={marker.color} strokeDasharray="3 3" />
      </g>)}
    </Box>
    <Stack direction="row" gap={1.5} flexWrap="wrap" sx={{ minHeight: 17 }}>
      {traces.filter((trace) => trace.visible).filter((trace, index, visible) => (
        trace.legendGroup == null || visible.findIndex((item) => item.legendGroup === trace.legendGroup) === index
      )).map((trace) => {
        const value = trace.legendGroup == null ? sampleValue(trace.samples, time) : undefined;
        return <Typography key={trace.legendGroup ?? trace.id} variant="caption"
          sx={{ color: trace.color, display: "inline-flex", alignItems: "center", gap: 0.5 }}>
          <svg aria-hidden="true" width="18" height="8">
            <line x1="0" x2="18" y1="4" y2="4" stroke="currentColor" strokeWidth="2" strokeDasharray={trace.dash} />
          </svg>
          {trace.legendGroup == null && value != null ? `${trace.label} · ${value.toFixed(2)} ${unit}`
            : trace.legendGroup == null ? `${trace.label} · —` : trace.label}
        </Typography>;
      })}
    </Stack>
  </Paper>;
}

export default function AvoidabilityCharts({ traces, conflictActor, traffic, end, recordedEnd, time, markers, seek }: {
  traces: ComparisonTrace[]; conflictActor: string; traffic: Record<string, Frame[]>;
  end: number; recordedEnd: number; time: number; markers: Marker[]; seek: (time: number) => void;
}) {
  const [metric, setMetric] = useState<(typeof metrics)[number]["id"]>("speed");
  const [selectedActors, setSelectedActors] = useState<string[] | null>(null);
  const actors = useMemo(() => Object.keys(traffic), [traffic]);
  const actorSelection = useMemo(() => selectedActors ?? [conflictActor], [selectedActors, conflictActor]);
  const kinematics = useMemo(() => ({
    speed: traces.map(({ frames, ...trace }) => ({ ...trace, samples: speedSeries(frames) })),
    acceleration: traces.map(({ frames, intervention, brakeStart, ...trace }) => {
      const boundaries = [intervention, brakeStart].filter((time): time is number => time !== undefined);
      return { ...trace, samples: accelerationSeries(frames, boundaries) };
    }),
  }), [traces]);
  const clearance = useMemo(() => actors.flatMap((actor, index) => {
    if (!actorSelection.includes(actor)) return [];
    return traces.flatMap(({ frames, actors, ...trace }) => {
      const samples = clearanceSeries(frames, actors[actor]);
      return samples.length ? [{
        ...trace, id: JSON.stringify([trace.id, actor]),
        label: trace.id === "original" ? trace.label : `${trace.label} → ${actor}`,
        color: trace.id === "original" ? trace.color : actorColors[index % actorColors.length],
        legendGroup: trace.id === "original" ? "original" : undefined,
        samples,
      }] : [];
    });
  }), [actorSelection, actors, traces]);
  const controls = <Stack direction="row" gap={0.75} flexWrap="wrap" alignItems="center"
    role="group" aria-label="Clearance to" sx={{ my: 0.75 }}>
    <Typography variant="caption">Clearance to</Typography>
    {actors.map((actor, index) => {
      const selected = actorSelection.includes(actor);
      return <ToggleButton key={actor} value={actor} size="small" selected={selected} aria-pressed={selected}
        sx={{ maxWidth: "100%", textTransform: "none", overflowWrap: "anywhere", color: actorColors[index % actorColors.length] }}
        onClick={() => setSelectedActors(selected
          ? actorSelection.filter((name) => name !== actor) : [...actorSelection, actor])}>{actor}</ToggleButton>;
    })}
  </Stack>;

  return <Stack spacing={1} component="aside" aria-label="Trajectory comparison charts"
    sx={{ minWidth: 0, minHeight: 0, height: "100%", pt: 1, pb: 1, overflowY: "auto" }}>
    <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
      <TextField select size="small" label="Graph" value={metric}
        onChange={(event) => setMetric(event.target.value as typeof metric)}
        slotProps={{ select: { native: true } }} sx={{ width: 265, maxWidth: "100%", "@container replay-comparison (min-width: 900px)": { display: "none" } }}>
        {metrics.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </TextField>
      {recordedEnd < end && <Typography variant="caption" color="text.secondary">
        Shading marks modeled traffic after {recordedEnd.toFixed(2)} s.
      </Typography>}
    </Stack>
    {metrics.map(({ id, label, unit }) => (
      <Box key={id} sx={{ display: metric === id ? "block" : "none",
        "@container replay-comparison (min-width: 900px)": { display: "block" } }}>
        <Chart label={label} unit={unit} traces={id === "clearance" ? clearance : kinematics[id]} end={end}
          controls={id === "clearance" ? controls : undefined}
          note={id === "acceleration" ? `Speed change averaged over ${ACCELERATION_WINDOW_S.toFixed(1)} s.`
            : id === "clearance" && clearance.length === 0 ? "Select a vehicle to plot its clearance." : undefined}
          recordedEnd={recordedEnd} time={time} markers={markers} seek={seek} />
      </Box>
    ))}
  </Stack>;
}
