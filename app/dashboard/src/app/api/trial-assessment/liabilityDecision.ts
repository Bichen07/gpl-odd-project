import type { SelectedAnalysis } from "./selectedAnalysis";

type Roles = { A: string; B: string };
export type ReviewedLiability = {
  analysisSha256: string;
  reviewer: string;
  jurisdiction: string;
  ruleDate: string;
  speedLimitVerified: boolean;
  rules: Record<string, { roles: Roles }>;
};

type ShareSources = {
  allocation: { id: string; item: string; page: number; excerpt: string; url: string };
  duties: { id: string; label: string; url: string; excerpt?: string }[];
};

export function eligibleLiabilityRows(_analysis: SelectedAnalysis, _review?: ReviewedLiability) {
  return [] as { row: { id: string; shares: { A: number; B: number }; sources: ShareSources }; roles: Roles; support: { predicate_id: string; fact_id: string; marker_id: string; source_ids: string[] }[] }[];
}

export function validateLiabilityResponse(_output: unknown, _eligible: ReturnType<typeof eligibleLiabilityRows>, _analysis: SelectedAnalysis): {
  status: "assigned";
  rule_id: string;
  sources: ShareSources;
  shares: { actor: string; percentage: number }[];
  reasons: { text: string; time_s: number; marker_id: string; source_ids: string[] }[];
} | null {
  return null;
}

export function candidateLiabilitySources(_analysis: SelectedAnalysis): { family: string; sources: ShareSources }[] {
  return [];
}
