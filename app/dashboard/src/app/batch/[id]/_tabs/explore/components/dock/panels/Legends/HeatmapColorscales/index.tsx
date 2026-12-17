import { Box, Stack, Typography } from "@mui/material";
import chroma from "chroma-js";
import { useAppSelector } from "../../../../../redux/hooks";
import { heatmapAttributeTitle, heatmapImageUrl } from "../../Heatmap/attributes";

type Range = [number, number];

type Scale = {
  colors: string[];
  labels: [string, string] | [string, string, string];
  discrete?: boolean;
  bins?: string[];
};

const speedColors = [
  "#f7fbff", "#d6e5f4", "#abcfe5", "#6baed6", "#3787c0", "#105ba4", "#08306b",
];

// The analyzer's BoundaryNorm selects seven entries from its ten-color map.
const distanceColors = [
  "#fcffa4", "#f7d13d", "#ed6925", "#cf4446", "#781c6d", "#4a0c6b", "#000004",
];
const distanceBins = ["0", "0.1", "0.3", "1", "3", "10", "≥30"];
const distanceRanges = ["0–<0.1", "0.1–<0.3", "0.3–<1", "1–<3", "3–<10", "10–<30", "≥30"];
const hueColors = ["#ff0000", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff", "#ff0000"];
const formatValue = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

function heatmapUnit(attribute: string) {
  if (/Speed|Velocity/i.test(attribute)) return "m/s";
  if (/Acceleration/i.test(attribute)) return "m/s²";
  if (/YawRate/i.test(attribute)) return "°/s";
  if (/Theta|Yaw/i.test(attribute)) return "°";
  if (/Ttc/i.test(attribute)) return "s";
  if (/Spret/i.test(attribute)) return "s²";
  return "m";
}

function heatmapScale(attribute: string, range?: Range): Scale | null {
  if (attribute.includes("RelativeDistance")) {
    return { colors: distanceColors, labels: ["0", "≥30"], bins: distanceRanges, discrete: true };
  }
  if (attribute.includes("EgoSpeed")) {
    return {
      colors: speedColors,
      labels: [formatValue.format(range?.[0] ?? 0), range ? formatValue.format(range[1]) : "High"],
      discrete: true,
      bins: range && speedColors.map((_, i) => {
        const step = (range[1] - range[0]) / speedColors.length;
        return `${formatValue.format(range[0] + i * step)}–${formatValue.format(range[0] + (i + 1) * step)}`;
      }),
    };
  }

  let colors: string[];
  let limits = range;
  let fallbackLabels: Scale["labels"] = ["Low", "High"];
  if (/Ttc|Spret/.test(attribute)) {
    colors = [...chroma.brewer.OrRd].reverse();
    if (attribute.includes("Spret")) limits ??= [0, 5];
  } else if (range && range[0] >= 0) {
    colors = chroma.brewer.Purples;
  } else if (attribute.includes("YawRate")) {
    colors = chroma.brewer.PiYG;
    limits ??= [-15.001 * Math.PI / 180, 15.001 * Math.PI / 180];
  } else if (/Offset|RelativeYaw/.test(attribute)) {
    colors = chroma.brewer.BrBG;
    fallbackLabels = ["Negative", "0", "Positive"];
  } else if (attribute.includes("Acceleration")) {
    colors = chroma.brewer.RdBu;
    if (attribute.includes("EgoAcc")) limits ??= [-5, 5];
  } else if (range) {
    colors = hueColors;
  } else {
    return null;
  }

  if (!limits) return { colors, labels: fallbackLabels };
  const factor = /Theta|Yaw/.test(attribute) ? 180 / Math.PI : 1;
  const low = formatValue.format(limits[0] * factor);
  const high = formatValue.format(limits[1] * factor);
  const symmetric = limits[0] < 0 && Math.abs(limits[0] + limits[1]) < 1e-6;
  return { colors, labels: symmetric ? [low, "0", high] : [low, high] };
}

function ColorScale({ scale, attribute }: { scale: Scale; attribute: string }) {
  if (attribute.includes("RelativeDistance")) {
    return (
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
        {scale.colors.map((color, i) => (
          <Box key={color} title={`${distanceRanges[i]} m`} sx={{ minWidth: 0 }}>
            <Box sx={{ bgcolor: color, height: 16 }} />
            <Typography variant="caption" component="div" textAlign="center">
              {distanceBins[i]}
            </Typography>
          </Box>
        ))}
      </Box>
    );
  }

  return (
    <>
      {scale.discrete ? (
        <Stack direction="row">
          {scale.colors.map((color, i) => (
            <Box key={color} title={scale.bins?.[i]} sx={{ flex: 1, bgcolor: color, height: 16 }} />
          ))}
        </Stack>
      ) : (
        <Box sx={{ height: 16, background: `linear-gradient(to right, ${scale.colors.join(", ")})` }} />
      )}
      <Stack direction="row" justifyContent="space-between">
        {scale.labels.map((label, i) => (
          <Typography key={i} variant="caption">{label}</Typography>
        ))}
      </Stack>
    </>
  );
}

export default function HeatmapColorscales() {
  const attributes = useAppSelector((state) => state.batch.attributes);
  const selectedAttributes = useAppSelector((state) => state.batch.filteredAttributes);
  const analysis = useAppSelector((state) => state.batch.trajectoryAnalysis);
  const egos = useAppSelector((state) => state.batch.egos);
  const axis = useAppSelector((state) => state.batch.timeOrS);

  const hasRelativeAngle = attributes.some((attribute) =>
    attribute.includes("RelativeTheta") && egos.some((ego) => {
      const data = analysis?.[ego];
      return data && heatmapImageUrl(data, attribute, axis);
    }),
  );
  const selected = new Set(selectedAttributes);
  const otherAttributes = attributes.filter((attribute) => !selected.has(attribute));
  const entries = [...selectedAttributes, ...otherAttributes].flatMap((attribute) => {
    if (attribute.includes("RelativeTheta")) return [];

    const groups = new Map<string, { scale: Scale | null; egos: string[] }>();
    for (const ego of egos) {
      const data = analysis?.[ego];
      if (!data || !heatmapImageUrl(data, attribute, axis)) continue;

      const rawRange = data.bound?.[attribute]?.range;
      const range = rawRange?.length === 2 && rawRange.every(Number.isFinite) ? rawRange : undefined;
      const scale = heatmapScale(attribute, range);
      const key = JSON.stringify(scale);
      const group = groups.get(key);
      if (group) group.egos.push(ego);
      else groups.set(key, { scale, egos: [ego] });
    }
    return [...groups.values()].map((group) => ({
      ...group,
      attribute,
      title: groups.size > 1
        ? `${heatmapAttributeTitle(attribute)} · ${group.egos.join(", ")}`
        : heatmapAttributeTitle(attribute),
    }));
  });

  if (!entries.length && !hasRelativeAngle) return null;

  const showing = entries.filter(({ attribute }) => selected.has(attribute));
  const other = entries.filter(({ attribute }) => !selected.has(attribute));
  const otherCount = new Set(other.map(({ attribute }) => attribute)).size;
  const renderEntry = ({ attribute, title, scale }: (typeof entries)[number]) => (
    <Box key={title} data-heatmap-legend={attribute}>
      <Typography variant="body2">{title} [{heatmapUnit(attribute)}]</Typography>
      {scale
        ? <ColorScale scale={scale} attribute={attribute} />
        : <Typography variant="caption" color="text.secondary">Color scale unavailable</Typography>}
    </Box>
  );

  return (
    <Stack role="group" aria-label="Heatmap colors" gap={1} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1 }}>
      {showing.map(renderEntry)}
      {hasRelativeAngle && (
        <Box>
          <Typography variant="body2">Relative Angle [°]</Typography>
          <Box
            component="img"
            src="/theta.png"
            alt="Relative angle color wheel for all actors"
            sx={{ display: "block", width: "100%", maxWidth: 200, height: "auto" }}
          />
        </Box>
      )}
      {otherCount > 0 && (
        <Box component="details" sx={{ borderTop: 1, borderColor: "divider", pt: 0.75 }}>
          <Typography component="summary" variant="body2" sx={{ cursor: "pointer" }}>
            Other heatmap attributes ({otherCount})
          </Typography>
          <Stack gap={1} sx={{ mt: 1 }}>
            {other.map(renderEntry)}
          </Stack>
        </Box>
      )}
      <Stack direction="row" spacing={0.75} alignItems="center">
        <Box sx={{ bgcolor: "#555", width: 12, height: 12 }} />
        <Typography variant="caption">No plotted value</Typography>
      </Stack>
    </Stack>
  );
}
