"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ToggleButton, Tooltip, Typography } from "@mui/material";
import { AVOIDABILITY_SAVED, avoidabilityListEndpoint } from "@/app/replayer/avoidabilityScope";

type Result = { endpoint: string; ids: Set<string> | null };
const HighlightContext = createContext<{
  endpoint: string | null;
  enabled: boolean;
  toggle: () => void;
  result?: Result;
} | null>(null);

export function AvoidabilityHighlightsProvider({ batchId, children }: { batchId: string; children: ReactNode }) {
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState<Result>();
  const endpoint = ["7", "8", "9"].includes(batchId)
    ? avoidabilityListEndpoint(batchId)
    : null;

  useEffect(() => {
    if (!endpoint) return;
    const url = endpoint;
    let request: AbortController | undefined;
    async function load() {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      try {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error("Could not load avoidance results");
        const { trialIds } = await response.json() as { trialIds: string[] };
        if (!signal.aborted) setLoaded({ endpoint: url, ids: new Set(trialIds) });
      } catch {
        if (!signal.aborted) setLoaded({ endpoint: url, ids: null });
      }
    }
    function refresh(event: Event) {
      if ((event as CustomEvent<string>).detail === url) void load();
    }
    window.addEventListener(AVOIDABILITY_SAVED, refresh);
    void load();
    return () => {
      window.removeEventListener(AVOIDABILITY_SAVED, refresh);
      request?.abort();
    };
  }, [endpoint]);

  const result = loaded?.endpoint === endpoint ? loaded : undefined;
  return <HighlightContext.Provider value={{
    endpoint, enabled, result,
    toggle: () => setEnabled((current) => !current),
  }}>{children}</HighlightContext.Provider>;
}

export function AvoidabilityToggle({ egoName }: { egoName: string }) {
  const highlights = useContext(HighlightContext);
  if (!highlights?.endpoint || egoName !== "ITRI") return null;
  const { enabled, result, toggle } = highlights;
  return <>
    <Tooltip describeChild title="Teal rings mark trials with a saved avoidance result in this batch.">
      <ToggleButton value="collision-avoidability" size="small" selected={enabled} aria-pressed={enabled}
        onChange={toggle} sx={{ textWrap: "nowrap" }}>
        Collision Avoidability{result?.ids ? ` (${result.ids.size})` : ""}
      </ToggleButton>
    </Tooltip>
    {enabled && !result?.ids && (
      <Typography role="status" variant="caption" sx={{ alignSelf: "center", mx: 0.5 }}>
        {result ? "Could not load avoidance results" : "Loading avoidance results…"}
      </Typography>
    )}
  </>;
}

export function AvoidabilityMarkers({ egoName, order, filteredTrialIds, scatterplot }: {
  egoName: string;
  order: string[];
  filteredTrialIds: string[];
  scatterplot: { getScreenPosition: (index: number) => [number, number] | undefined } | null;
}) {
  const highlights = useContext(HighlightContext);
  const ids = highlights?.enabled ? highlights.result?.ids : undefined;
  const indices = useMemo(() => {
    if (egoName !== "ITRI" || !ids?.size) return [];
    const filtered = new Set(filteredTrialIds.map(String));
    return order.flatMap((id, index) => ids.has(id) && (!filtered.size || filtered.has(id)) ? [{ id, index }] : []);
  }, [egoName, filteredTrialIds, ids, order]);

  return indices.map(({ id, index }) => {
    try {
      const point = scatterplot?.getScreenPosition(index);
      if (!point) return null;
      const [cx, cy] = point;
      return <g key={id} data-avoidability-trial={id}>
        <circle cx={cx} cy={cy} r={13} fill="none" stroke="white" strokeWidth={4} />
        <circle cx={cx} cy={cy} r={13} fill="none" stroke="#00796b" strokeWidth={2.5} />
      </g>;
    } catch {
      return null;
    }
  });
}
