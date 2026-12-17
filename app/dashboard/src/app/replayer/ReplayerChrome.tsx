"use client";

import { Box, Slider, Stack, Tooltip } from "@mui/material";

export type ReplayTimelineMarker = {
  key: string;
  t: number;
  background: string;
  shape: string;
  trials: string[];
  detail?: string;
  timestampSide?: "above" | "below";
  labelRow?: number;
  nudgeY?: number;
};

export function ReplayerFrameBorder({ color }: { color: string }) {
  return <Box data-replayer-frame aria-hidden="true" sx={{
    position: "absolute", inset: 0, zIndex: 10,
    boxShadow: `inset 0 0 0 10px ${color}`, pointerEvents: "none",
  }} />;
}

export function ReplayerTimeline({ value, end, step, onSeek, onMarkerSeek, selectedMarkerKey, markers = [],
  ariaLabel = "Replay time", width = "100%" }: {
  value: number;
  end: number;
  step: number;
  onSeek: (value: number) => void;
  onMarkerSeek?: (marker: ReplayTimelineMarker) => void;
  selectedMarkerKey?: string;
  markers?: ReplayTimelineMarker[];
  ariaLabel?: string;
  width?: string;
}) {
  const showTimestamps = markers.some(({ timestampSide }) => timestampSide != null);
  const labelRows = markers.reduce((rows, marker) => Math.max(rows, marker.labelRow ?? 0), 0);
  return <Box role="group" aria-label="Shared replay timeline"
    sx={{ position: "relative", width, minHeight: showTimestamps ? 64 + labelRows * 14 : 28, display: "flex", alignItems: "center" }}>
    <Slider aria-label={ariaLabel} value={value} min={0} max={end} step={step}
      sx={{
        width: "100%", p: 0,
        "& .MuiSlider-track": { transition: "none" },
        "& .MuiSlider-thumb": { transitionProperty: "box-shadow" },
      }}
      onChange={(_, next) => { if (typeof next === "number") onSeek(next); }} />
    {end > 0 && markers.length > 0 && (
      <Box sx={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 2 }}>
        {markers.map(({ key, t, background, shape, trials, detail, nudgeY = 0 }) => (
          <Tooltip key={key} placement="top" describeChild title={
            <Stack>
              <span>{t.toFixed(2)} s</span>
              {trials.map((trial) => <span key={trial}>{trial}</span>)}
              {detail ? <span>{detail}</span> : null}
            </Stack>
          }>
            <Box component="button" type="button"
              aria-label={`Jump to ${t.toFixed(2)} seconds${trials.length ? `: ${trials.join(" / ")}` : ""}`}
              aria-pressed={onMarkerSeek ? key === selectedMarkerKey : undefined}
              onClick={() => onMarkerSeek
                ? onMarkerSeek({ key, t, background, shape, trials, nudgeY })
                : onSeek(Math.min(t, end))}
              sx={{
                position: "absolute",
                left: `${Math.min(100, t / end * 100)}%`,
                top: "50%",
                width: 12, height: 12, p: 0,
                borderRadius: shape === "circle" ? "50%" : "2px",
                border: "2px solid white", background,
                boxShadow: key === selectedMarkerKey ? "0 0 0 2px #193653" : "0 0 0 1px rgba(0,0,0,0.45)",
                cursor: "pointer", pointerEvents: "auto",
                transform: `translate(-50%, calc(-50% + ${nudgeY}px)) ${shape === "diamond" ? "rotate(45deg)" : ""}`,
                "&:hover, &:focus-visible": { scale: "1.35", zIndex: 1 },
              }}
            />
          </Tooltip>
        ))}
        {markers.filter(({ timestampSide }) => timestampSide != null).map(({ key, t, timestampSide, trials, labelRow = 0 }) => (
          <Box key={key} component="span" sx={{
            position: "absolute", left: `clamp(75px, ${Math.min(100, t / end * 100)}%, calc(100% - 75px))`,
            ...(timestampSide === "above" ? { top: labelRow * 14 } : { bottom: 0 }),
            transform: "translateX(-50%)", whiteSpace: "nowrap", fontSize: 11,
            color: "text.primary", fontVariantNumeric: "tabular-nums",
          }}>
            {trials[0]} · {t.toFixed(2)} s
          </Box>
        ))}
      </Box>
    )}
  </Box>;
}
