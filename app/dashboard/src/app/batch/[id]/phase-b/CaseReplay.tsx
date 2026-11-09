"use client";

import { useMemo, useState } from "react";
import { Box, Button, Dialog, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";

export type CaseAnnotation = {
  id: string;
  actor: { track_id: number | string; name: string; role: string };
  short_label: string;
  start_time: number;
  end_time: number;
  evidence: { status: string; source: string; method: string };
  measurements: { key: string; value: number; unit: string; status: string }[];
};
type Frame = { track: number; time: number; x: number; y: number; heading: number };

export default function CaseReplay({ frames, annotations, verdict, detection, visibility }: {
  frames: Frame[]; annotations: CaseAnnotation[]; verdict: string; detection: string; visibility: string;
}) {
  const times = useMemo(() => [...new Set(frames.map((frame) => frame.time))].sort((a, b) => a - b), [frames]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<CaseAnnotation | null>(null);
  const time = times[index];
  const actors = frames.filter((frame) => frame.time === time);
  const active = annotations.filter((annotation) =>
    time >= annotation.start_time - 0.001 && time <= annotation.end_time + 0.001 &&
    actors.some((actor) => String(actor.track) === String(annotation.actor.track_id)));
  const minX = Math.min(...frames.map((frame) => frame.x));
  const maxX = Math.max(...frames.map((frame) => frame.x));
  const minY = Math.min(...frames.map((frame) => frame.y));
  const maxY = Math.max(...frames.map((frame) => frame.y));
  const scale = Math.min(470 / Math.max(1, maxX - minX), 380 / Math.max(1, maxY - minY));
  const project = (frame: Frame) => [(frame.x - minX) * scale + 50, (maxY - frame.y) * scale + 60];
  const jump = (target: number) => {
    const next = times.findIndex((value) => value >= target - 0.0001);
    if (next >= 0) setIndex(next);
  };
  return (
    <Stack component="main" spacing={2} sx={{ p: 3, maxWidth: 1000, mx: "auto" }}>
      <Typography variant="h5">Phase B · Archived case Replayer</Typography>
      <Typography>Local source batch 9 / index 3054 · archive under Batch 8</Typography>
      <Box component="svg" aria-label="Bird’s-eye trajectory" viewBox="0 0 700 480"
        sx={{ width: "100%", maxHeight: 490, bgcolor: "#eef2f7", borderRadius: 1 }}>
        {actors.map((actor) => {
          const [x, y] = project(actor);
          return <g key={actor.track} transform={`translate(${x},${y})`}>
            <rect x="-12" y="-6" width="24" height="12" rx="3" fill={actor.track === 0 ? "#1565c0" : "#455a64"}
              transform={`rotate(${-actor.heading * 180 / Math.PI})`} />
            <text x="15" y="5" fontSize="12" fill="#172535">{annotations.find((a) => String(a.actor.track_id) === String(actor.track))?.actor.name ?? actor.track}</text>
            {active.filter((a) => String(a.actor.track_id) === String(actor.track)).map((annotation, i) =>
              <text key={annotation.id} role="button" tabIndex={0}
                aria-label={`${annotation.actor.name}: ${annotation.short_label}`}
                onClick={() => setSelected(annotation)}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setSelected(annotation); }}
                x="15" y={-12 - 18 * i} fill="#124782" fontSize="14" fontWeight="bold"
                style={{cursor: "pointer", paintOrder: "stroke", stroke: "#eef2f7", strokeWidth: 4}}>
                {annotation.short_label}
              </text>)}
          </g>;
        })}
      </Box>
      <label>Time {time.toFixed(2)} s
        <input aria-label="Replay time" type="range" min={0} max={times.length - 1} value={index}
          onChange={(event) => setIndex(Number(event.target.value))} style={{display: "block", width: "100%"}} />
      </label>
      <Stack direction="row" gap={1} flexWrap="wrap">
        {[3, 11, 14.64].map((target) => <Button key={target} variant="outlined" onClick={() => jump(target)}>{target} s</Button>)}
      </Stack>
      <Typography variant="body2">Capability {verdict} · First detection {detection} · Visibility {visibility}</Typography>
      <Dialog open={selected !== null} onClose={() => setSelected(null)}>
        <DialogTitle>{selected?.actor.name} · {selected?.short_label}</DialogTitle>
        <DialogContent>
          {selected && <Stack spacing={1}>
            <Typography>{selected.start_time}–{selected.end_time} s · {selected.evidence.status}</Typography>
            <Typography>{selected.evidence.source} · {selected.evidence.method}</Typography>
            {selected.measurements.map((measurement) =>
              <Typography key={measurement.key}>{measurement.key} {measurement.value} {measurement.unit} ({measurement.status})</Typography>)}
            <Typography>Causal relationship unavailable</Typography>
            <Button onClick={() => setSelected(null)}>Close evidence</Button>
          </Stack>}
        </DialogContent>
      </Dialog>
    </Stack>
  );
}
