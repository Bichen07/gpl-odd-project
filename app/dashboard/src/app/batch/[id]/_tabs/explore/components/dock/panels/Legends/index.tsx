import { Stack } from "@mui/material";
import HeatmapColorscales from "./HeatmapColorscales";
import ScatterGroups from "./ScatterGroups";

export default function Legends() {
  return (
    <Stack sx={{ padding: 1 }} rowGap={1}>
      <HeatmapColorscales />
      <ScatterGroups />
    </Stack>
  );
}
