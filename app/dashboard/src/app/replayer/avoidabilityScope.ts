export type AvoidabilityScope = { batch: string; ego: string };

export const AVOIDABILITY_SAVED = "avoidability-saved";

// These bundled replays passed the clearance and road checks in their build scripts.
export const bundledAvoidabilityTrials: Record<string, readonly string[]> = {
  "8": ["7342"],
  "9": ["10230"],
};

export function avoidabilityListEndpoint(batch: string, ego = "ITRI") {
  return "/api/collision-avoidability?" + new URLSearchParams({ batch, ego, list: "1" });
}

export function avoidabilityEndpoint(scope: AvoidabilityScope, query: Record<string, string>) {
  return "/api/collision-avoidability?" + new URLSearchParams({ ...scope, ...query });
}
