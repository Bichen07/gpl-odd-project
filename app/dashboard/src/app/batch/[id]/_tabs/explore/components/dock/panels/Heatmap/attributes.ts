import type { TrajectoryAnalysisResponse } from "@/app/_shared/graphql/queries/clustering";
import { toTitleSpaceCase } from "@/app/_shared/utils";

export function heatmapAttributeTitle(attribute: string) {
  if (attribute === "EgoOffset") return "Ego Lane Offset";
  return toTitleSpaceCase(attribute.replace("Theta", "Angle"));
}

export function heatmapImageUrl(
  analysis: TrajectoryAnalysisResponse,
  attribute: string,
  axis: "time" | "s",
) {
  const identifier = `_${attribute}_${axis}_`;
  return analysis.fullHeatmaps.find(
    (image) => image.filename?.includes(identifier) || image.url?.includes(identifier),
  )?.url;
}
