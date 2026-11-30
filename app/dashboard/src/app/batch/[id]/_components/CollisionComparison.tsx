"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import type { TrajectoryResponseData } from "@/app/_shared/graphql/queries/trials";
import { buildReplayInput } from "@/app/api/collision-comparison/replayInput";
import { parseSettings, type ComparisonSettings } from "@/app/api/collision-comparison/settings";

type Side = {
  conflict_trigger_s: number | null;
  modeled_response_s: number | null;
  first_sampled_overlap_s: number | null;
  sampled_overlap: boolean | null;
  reason?: string;
};

type Comparison = {
  collision_time_s: number | null;
  evaluation_end_s: number;
  replay_overlap_coverage: "sampled" | "incomplete";
  configurations: [Side, Side];
  changed_inputs: string[];
  setting_sources: [Record<string, string>, Record<string, string>];
};

const preset: ComparisonSettings = {
  perception: "reference", fov_deg: 120, range_m: 40, delay_s: 0.5, brake_mps2: 5,
};
const fields = [
  { key: "delay_s", label: "Delay (s)", min: 0, max: 5 },
  { key: "brake_mps2", label: "Braking (m/s²)", min: 0, max: 12 },
  { key: "fov_deg", label: "FOV (°)", min: 0, max: 360 },
  { key: "range_m", label: "Range (m)", min: 0, max: 200 },
] as const;
const time = (value: number) => `${value.toFixed(2)} s`;
function outcome(side: Side) {
  if (side.sampled_overlap === true) return `Sampled overlap at ${time(side.first_sampled_overlap_s!)}`;
  if (side.sampled_overlap === false) return "No sampled overlap";
  return side.reason ?? "Outcome unavailable";
}

export default function CollisionComparison({ trialId, trajectory, seek }: {
  trialId: string; trajectory: TrajectoryResponseData; seek?: (time: number) => void;
}) {
  const targets = Object.keys(trajectory.trajectory).filter((name) => name !== "Ego");
  const [selectedTarget, setSelectedTarget] = useState("");
  const target = targets.includes(selectedTarget) ? selectedTarget : targets.length === 1 ? targets[0] : "";
  const replay = useMemo(() => buildReplayInput(trajectory, target), [trajectory, target]);
  const [sides, setSides] = useState<[ComparisonSettings, ComparisonSettings]>([preset, { ...preset, delay_s: 1 }]);
  const [result, setResult] = useState<Comparison | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    setResult(null);
    setError("");
    setLoading(false);
    return () => pending.current?.abort();
  }, [replay]);
  function edit(index: number, patch: Partial<ComparisonSettings>) {
    if (patch.perception === "perfect") {
      const { fov_deg, range_m } = sides[index];
      if (!(fov_deg > 0 && fov_deg <= 360)) patch.fov_deg = preset.fov_deg;
      if (!(range_m > 0 && range_m <= 200)) patch.range_m = preset.range_m;
    }
    setSides(([a, b]) => index === 0 ? [{ ...a, ...patch }, b] : [a, { ...b, ...patch }]);
    setResult(null);
    setError("");
  }
  async function compare() {
    const [a, b] = sides.map(parseSettings);
    if (!a || !b || !replay) {
      setError("Check the selected target and the input limits under Method.");
      return;
    }
    const controller = new AbortController();
    pending.current?.abort();
    pending.current = controller;
    setResult(null);
    setError("");
    setLoading(true);
    try {
      const response = await fetch(`/api/collision-comparison?trial=${encodeURIComponent(trialId)}`, {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ a, b, replay }),
      });
      const document = await response.json();
      if (!response.ok) throw new Error(document.message || "Comparison failed.");
      if (!controller.signal.aborted) setResult(document);
    } catch (issue) {
      if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : "Comparison failed.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  function download() {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...result, replay_input: replay }, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `trial-${trialId}-collision-comparison.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <Paper variant="outlined" sx={{ p: 1.5, my: 1, flexShrink: 0 }}>
    <Stack spacing={1}>
      <Typography variant="subtitle2">Trial {trialId} · Liability attribution</Typography>
      <Typography variant="caption">Simplified from the recorded motion. Not a police, insurance, or court finding.</Typography>
      {targets.length > 0 && <TextField select size="small" label="Target vehicle" value={target} disabled={loading}
        onChange={(event) => setSelectedTarget(event.target.value)}>
        <MenuItem value="" disabled>Choose a target</MenuItem>
        {targets.map((name) => <MenuItem key={name} value={name}>{name}</MenuItem>)}
      </TextField>}
      {target && !replay && <Alert severity="info">This pair has insufficient replay motion.</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 1.5 }}>
        {sides.map((settings, index) => {
          const label = index === 0 ? "A" : "B";
          const side = result?.configurations[index];
          return <Stack key={label} component="fieldset" spacing={1} disabled={loading}
            sx={{ m: 0, p: 1, minWidth: 0, border: 1, borderColor: "divider", borderRadius: 1 }}>
            <legend>Configuration {label}</legend>
            <TextField select size="small" disabled={loading} label={`${label} Perception`} value={settings.perception}
              onChange={(event) => edit(index, { perception: event.target.value as ComparisonSettings["perception"] })}>
              <MenuItem value="perfect">Perfect perception</MenuItem>
              <MenuItem value="reference">Reference sensor</MenuItem>
            </TextField>
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 1 }}>
              {fields.filter(({ key }) => settings.perception !== "perfect" || (key !== "fov_deg" && key !== "range_m")).map(({ key, label: name, min, max }) => (
                <TextField key={key} size="small" label={`${label} ${name}`} type="number"
                  slotProps={{ htmlInput: { min, max, step: "any" } }}
                  value={Number.isFinite(settings[key]) ? settings[key] : ""}
                  onChange={(event) => edit(index, { [key]: event.target.value === "" ? NaN : Number(event.target.value) })} />
              ))}
            </Box>
            <Stack direction="row" flexWrap="wrap">
              {[0, 5, 8.2].map((value) => <Button key={value} size="small" disabled={loading}
                onClick={() => edit(index, { brake_mps2: value })}>{value === 5 ? "5 · VSCC" : value}</Button>)}
              <Button size="small" disabled={loading} onClick={() => edit(1 - index, settings)}>Copy to {index === 0 ? "B" : "A"}</Button>
            </Stack>
            {side && <Box>
              <Typography variant="body2" fontWeight={600}>{outcome(side)}</Typography>
              {side.conflict_trigger_s != null && <Typography variant="caption" component="div">
                Conflict {time(side.conflict_trigger_s)}{side.modeled_response_s != null && ` · Response ${time(side.modeled_response_s)}`}
              </Typography>}
              {seek && side.conflict_trigger_s != null && <Button size="small" onClick={() => seek(side.conflict_trigger_s!)}>
                Go to conflict
              </Button>}
            </Box>}
          </Stack>;
        })}
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
        <Button variant="contained" disabled={loading || !replay} onClick={compare}>{loading ? "Comparing…" : "Compare"}</Button>
        {result && <Button onClick={download}>Download JSON</Button>}
      </Stack>
      {result && <Typography variant="body2" role="status">
        {result.collision_time_s == null
          ? result.replay_overlap_coverage === "incomplete" ? "Replay motion coverage is incomplete."
            : `Replay geometry: no overlap of the assumed footprints through ${time(result.evaluation_end_s)}.`
          : `Replay geometry: first overlap of the assumed footprints at ${time(result.collision_time_s)}.`}
      </Typography>}
      <Box component="details">
        <summary>Method</summary>
        <Typography variant="caption" component="p">
          Estimates speed from preceding replay poses. Predicts conflict over 2 s, then tests assumed braking at the sampled times.
          Pose and overlap estimates use fixed vehicle footprints. Actual detection and occlusion are unavailable.
        </Typography>
        <Typography variant="caption" component="p">
          Limits: delay 0–5 s, braking 0–12 m/s², FOV above 0° through 360°, range above 0 through 200 m.
          The 5 m/s² preset uses the VSCC brake-command reference. Achieved deceleration is assumed.
        </Typography>
        <a href="https://www.vscc.org.tw/Home/Content/3505" target="_blank" rel="noreferrer">VSCC Attachment 100</a>
      </Box>
    </Stack>
  </Paper>;
}
