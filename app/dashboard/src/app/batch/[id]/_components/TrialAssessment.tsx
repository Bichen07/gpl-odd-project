"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Box, Button, LinearProgress, Stack, Typography } from "@mui/material";
import type { TrajectoryResponseData } from "@/app/_shared/graphql/queries/trials";
import type { EvidenceFact } from "@/app/api/trial-assessment/evidence";
import type { candidateLiabilitySources, validateLiabilityResponse } from "@/app/api/trial-assessment/liabilityDecision";
import type { validateModelLiability, validateCombinedLiability } from "@/app/api/trial-assessment/modelLiability";
import type { SelectedAnalysis } from "@/app/api/trial-assessment/selectedAnalysis";
import type { ComparisonSettings } from "@/app/api/collision-comparison/settings";
import { useAnalysisModel } from "../analyze/modelSettings";
import { useAppDispatch } from "../_tabs/explore/redux/hooks";
import { batchSlice } from "../_tabs/explore/redux/slices/batch";

type LiabilityCandidates = ReturnType<typeof candidateLiabilitySources>;
type Usage = { model: string; input_tokens: number; output_tokens: number; estimated_usd: number };
type Share = (NonNullable<ReturnType<typeof validateLiabilityResponse>> | { status: "no_match"; reason: string }) & {
  model_usage?: Usage | null;
};

function SourceLink({ id, label, href }: { id: string; label: string; href: string }) {
  const [unavailable, setUnavailable] = useState(false);
  return <Box>
    <Typography variant="body2" component="a" href={href} target="_blank" rel="noreferrer"
      onClick={() => {
        setUnavailable(false);
        void fetch(`/api/trial-assessment/source?id=${encodeURIComponent(id)}`)
          .then(async (response) => setUnavailable(!response.ok || !((await response.json()).available)))
          .catch(() => setUnavailable(true));
      }}
      sx={{ fontSize: 13, lineHeight: 1.45, color: "#1F4E79", textDecoration: "none", overflowWrap: "anywhere",
        "&:hover": { textDecoration: "underline" } }}>{label}</Typography>
    {unavailable && <Typography role="status" variant="caption" component="div" sx={{ overflowWrap: "anywhere" }}>
      Source unavailable to open from the Dashboard. Copy the source address to retry. {href}
    </Typography>}
  </Box>;
}

function Sources({ sources }: { sources: NonNullable<ReturnType<typeof validateLiabilityResponse>>["sources"] }) {
  const { allocation, duties } = sources;
  return <Box component="details">
    <summary>NLIA · PDF p. {allocation.page} · Item {allocation.item}</summary>
    <Stack spacing={0.5} sx={{ mt: 0.5 }}>
      <Typography variant="body2"><mark lang="zh-Hant">{allocation.excerpt}</mark></Typography>
      <SourceLink id={allocation.item} label={`Open PDF page ${allocation.page}`} href={allocation.url} />
      {duties.map((duty) => <Box key={duty.id}>
        <SourceLink id={duty.id} label={duty.label} href={duty.url} />
        {duty.excerpt && <Typography variant="body2"><mark lang="zh-Hant">{duty.excerpt}</mark></Typography>}
      </Box>)}
    </Stack>
  </Box>;
}

type Report = {
  facts: EvidenceFact[];
  report_status?: "saved" | "storage_failed" | "unavailable";
  analysis_artifact?: { sha256: string; contact_status: SelectedAnalysis["contact_status"]; markers: SelectedAnalysis["markers"];
    trial_timeline: SelectedAnalysis["markers"]; replay_timeline?: SelectedAnalysis["markers"];
    legacy_timeline?: { time_s: number; description: string }[];
    timeline_origin?: "generated" | "replay_evidence"; workflow?: "selected_trial" | "legacy" };
  timeline_model_usage?: Usage | null;
  liability_review?: ReturnType<typeof validateModelLiability> | ReturnType<typeof validateCombinedLiability>;
  liability_usage?: Usage | null;
  liability_review_status?: "complete" | "invalid_response" | "not_run";
  selected_analysis?: Pick<SelectedAnalysis, "decision_timeline" | "motive_summary" | "verified_contacts">;
  bev_frames?: number;
  liability_candidates?: LiabilityCandidates;

};

const stamp = (time: number) => `${time.toFixed(2)} s`;
const SHARE_COLORS = ["#1F4E79", "#E09F3E"];
const TIME_IN_TEXT = /(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?\s*s\b/g;

function statuteLinks(statute: string) {
  const links: { label: string; href: string }[] = [];
  const seen = new Set<string>();
  for (const clause of statute.split("。")) {
    const kind = clause.includes("道安") ? "道安" : clause.includes("條例") ? "條例" : "";
    if (!kind) continue;
    const pcode = kind === "條例" ? "K0040012" : "K0040013";
    const law = kind === "條例" ? "道路交通管理處罰條例" : "道路交通安全規則";
    for (const match of clause.matchAll(/第(\d+)條/g)) {
      const href = `https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=${pcode}&flno=${match[1]}`;
      if (seen.has(href)) continue;
      seen.add(href);
      links.push({ label: `${law}第${match[1]}條`, href });
    }
  }
  return links;
}

function ShareBar({ shares }: { shares: { actor: string; percentage: number }[] }) {
  return <Box>
    <Stack direction="row" justifyContent="space-between" alignItems="flex-end" gap={1}>
      {shares.map(({ actor, percentage }, index) => <Box key={actor}
        sx={{ minWidth: 0, textAlign: index === shares.length - 1 ? "right" : "left" }}>
        <Stack direction="row" alignItems="center" justifyContent={index === shares.length - 1 ? "flex-end" : "flex-start"} gap={0.75}>
          <Box aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: "2px", flexShrink: 0,
            bgcolor: SHARE_COLORS[index % SHARE_COLORS.length] }} />
          <Typography sx={{ fontSize: 12, lineHeight: 1.2, color: "#757575" }}>{actor}</Typography>
        </Stack>
        <Typography sx={{ fontSize: 28, fontWeight: 600, lineHeight: 1.15, color: "#212121" }}>{percentage}%</Typography>
      </Box>)}
    </Stack>
    <Stack direction="row" aria-hidden="true" sx={{ mt: 1, height: 14, borderRadius: "4px", overflow: "hidden",
      gap: shares.filter((share) => share.percentage > 0).length > 1 ? "1px" : 0 }}>
      {shares.map((share, index) => share.percentage > 0 && <Box key={share.actor} sx={{
        flexGrow: share.percentage, flexShrink: 1, flexBasis: 0,
        bgcolor: SHARE_COLORS[index % SHARE_COLORS.length],
      }} />)}
    </Stack>
  </Box>;
}

function ReasonText({ text, seek }: { text: string; seek?: (time: number) => void }) {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(TIME_IN_TEXT)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(text.slice(last, index));
    const time = Number(match[1]);
    nodes.push(seek ? <Box key={index} component="button" type="button" onClick={() => seek(time)}
      sx={{ border: 0, p: 0, bgcolor: "transparent", color: "#1F4E79", font: "inherit", cursor: "pointer",
        textDecoration: "underline" }}>{match[0]}</Box> : match[0]);
    last = index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <Box sx={{ fontSize: 14, lineHeight: 1.55, color: "#212121", overflowWrap: "anywhere" }}>{nodes}</Box>;
}

function RuleBasis({ allocation }: { allocation: {
  id?: string; item: string; page: number; url: string; text?: string; statute?: string; excerpt?: string;
} }) {
  const title = allocation.id || allocation.item;
  const quote = allocation.text || allocation.excerpt;
  const links = statuteLinks(allocation.statute ?? "");
  return <Box component="details" sx={{ "& summary": { cursor: "pointer", color: "#1F4E79", fontSize: 13, lineHeight: 1.45 } }}>
    <summary>{title} · PDF p. {allocation.page}</summary>
    <Stack spacing={0.75} sx={{ mt: 0.75 }}>
      {quote && <Typography sx={{ fontSize: 14, lineHeight: 1.55, overflowWrap: "anywhere" }}>
        <mark lang="zh-Hant">{quote}</mark>
      </Typography>}
      {allocation.statute && <Typography sx={{ fontSize: 13, lineHeight: 1.45, color: "#212121", overflowWrap: "anywhere" }}>
        {allocation.statute}
      </Typography>}
      <SourceLink id={title} label={`Open PDF page ${allocation.page}`} href={allocation.url} />
      {links.map((link) => <Typography key={link.href} component="a" href={link.href} target="_blank" rel="noreferrer"
        sx={{ fontSize: 13, lineHeight: 1.45, color: "#1F4E79", textDecoration: "none", overflowWrap: "anywhere",
          "&:hover": { textDecoration: "underline" } }}>{link.label}</Typography>)}
    </Stack>
  </Box>;
}
const defaultAssumptions: ComparisonSettings = {
  perception: "reference", fov_deg: 120, range_m: 40, delay_s: 0.5, brake_mps2: 5,
};

export default function TrialAssessment({ batch, trial, ego, run, trajectory, seek, archivedMotion,
  jumpHint, onTimeline }: {
  batch: string; trial: string; ego?: string; run?: string;
  archivedMotion?: boolean;
  jumpHint?: string;
  onTimeline: (markers: SelectedAnalysis["markers"], origin?: "generated" | "replay_evidence") => void;
  trajectory?: TrajectoryResponseData | null; seek?: (time: number) => void;
}) {
  const { apiKey, model } = useAnalysisModel();
  const dispatch = useAppDispatch();
  const supportedModel = model === "gpt-6-luna" || model === "gemini-3.1-flash-lite";
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, message: "Starting assessment" });
  const [error, setError] = useState("");
  const [result, setResult] = useState<Report | null>(null);
  const [share, setShare] = useState<Share | null>(null);
  const assumptions = defaultAssumptions;
  const pending = useRef<AbortController | null>(null);
  const reloadAssessedHighlights = useCallback((controller: AbortController) => {
    if (!ego || !run) return Promise.resolve();
    const lookup = new URLSearchParams({ batchId: batch, egoName: ego, run });
    return fetch(`/api/collision-assessments?${lookup}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data?.trial_ids)) {
          dispatch(batchSlice.actions.setCollisionAssessedTrialIds(data.trial_ids.map(String)));
        }
      }).catch(() => {});
  }, [batch, ego, run, dispatch]);
  const analyze = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setError("");
    setLoading(true);
    setProgress({ percent: 0, message: "Starting assessment" });
    const job = crypto.randomUUID();
    let progressRequestPending = false;
    const timer = window.setInterval(async () => {
      if (progressRequestPending || controller.signal.aborted) return;
      progressRequestPending = true;
      try {
        const response = await fetch(`/api/trial-assessment?purpose=progress&job=${job}`, { signal: controller.signal });
        const update = response.ok ? await response.json() : null;
        if (update && !controller.signal.aborted) setProgress(update);
      } catch { /* The primary assessment request reports errors. */ }
      finally { progressRequestPending = false; }
    }, 750);
    const actors = Object.fromEntries(Object.entries(trajectory?.trajectory ?? {}).map(([name, track]) => [
      name, trajectory!.time.flatMap((t, i) => {
        const pose = track[i];
        return pose && [t, pose.x, pose.y, pose.yaw].every(Number.isFinite) ? [[t, pose.x, pose.y, pose.yaw]] : [];
      }),
    ]));
    try {
      const response = await fetch("/api/trial-assessment", {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json", "X-Assessment-Job": job },
        body: JSON.stringify({ batch, trial, ego, run, actors, assumptions, archivedMotion,
          workflow: "selected_trial", model, apiKey }),
      });
      const report = await response.json();
      if (!response.ok) throw new Error(report.message || "Assessment failed.");
      if (!controller.signal.aborted) {
        setShare(null);
        setResult(report);
        onTimeline(report.analysis_artifact?.trial_timeline ?? []);
        if (report.analysis_artifact?.sha256 && report.report_status === "saved") {
          dispatch(batchSlice.actions.markCollisionAssessed(trial));
          void reloadAssessedHighlights(controller);
        }
      }
    } catch (issue) {
      if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : "Assessment failed.");
    } finally {
      window.clearInterval(timer);
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [batch, trial, ego, run, trajectory, assumptions, archivedMotion, dispatch, model, apiKey, onTimeline, reloadAssessedHighlights]);

  const [refreshing, setRefreshing] = useState(false);
  const loadSaved = useCallback((controller: AbortController) => {
    const highlights = reloadAssessedHighlights(controller);
    if (!archivedMotion || !ego || !run) return highlights;
    const query = new URLSearchParams({ batch, ego, run, trial, purpose: "assessment" });
    const saved = fetch(`/api/trial-assessment?${query}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((report) => {
        if (!controller.signal.aborted && report) {
          setResult(report);
          setShare(null);
          const artifact = report.analysis_artifact;
          if (artifact?.replay_timeline) onTimeline(artifact.replay_timeline, artifact.timeline_origin);
        }
      }).catch(() => {});
    return Promise.all([highlights, saved]).then(() => undefined);
  }, [archivedMotion, batch, ego, run, trial, onTimeline, reloadAssessedHighlights]);

  useEffect(() => {
    if (!archivedMotion || !ego || !run) return;
    const controller = new AbortController();
    pending.current = controller;
    void loadSaved(controller);
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [archivedMotion, batch, ego, run, trial, loadSaved]);

  const refreshSaved = () => {
    if (loading || refreshing) return;
    const controller = new AbortController();
    pending.current?.abort();
    pending.current = controller;
    setRefreshing(true);
    void loadSaved(controller).finally(() => {
      if (!controller.signal.aborted) setRefreshing(false);
    });
  };

  const analysisHash = result?.analysis_artifact?.sha256;
  const isCombined = result?.liability_review?.schema_version === "model-liability-review/v2";
  useEffect(() => {
    if (!analysisHash || isCombined) return;
    const controller = new AbortController();
    void fetch("/api/trial-assessment/share", {
      method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batch, ego, run, trial, workflow: result?.analysis_artifact?.workflow ?? "selected_trial", analysisSha256: analysisHash }),
    }).then((response) => response.ok ? response.json() : null).then((stored) => {
      if (!controller.signal.aborted && stored?.status === "assigned") {
        setShare((current) => current ?? stored);
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [analysisHash, batch, ego, run, trial, result?.analysis_artifact?.workflow, isCombined]);

  const modelReview = result?.liability_review;
  const contacts = result?.facts.filter((row) => row.kind === "contact") ?? [];
  const savedReplayEvidence = result?.analysis_artifact?.timeline_origin === "replay_evidence";
  const assignedShare = share?.status === "assigned" ? share : null;
  const reviewShares = modelReview && (modelReview.status === "assigned" || modelReview.status === "conditional_split") && modelReview.shares.length === 2
    ? modelReview.shares : null;
  const shownShares = assignedShare?.shares ?? reviewShares;
  const shownAllocation = assignedShare ? assignedShare.sources.allocation
    : modelReview?.status === "assigned" ? modelReview.allocation
      : modelReview?.status === "conditional_split" ? modelReview.sources.allocation : undefined;
  const fallbackReason = result?.analysis_artifact?.contact_status === "verified"
    ? "The applicable road rules and required case facts need verification."
    : contacts.length ? "Contact is unverified for an insurance-table match."
      : "Contact is unavailable for this assessment.";
  const shownReason = modelReview?.reason
    ?? (share && share.status !== "assigned" ? share.reason : undefined)
    ?? (shownShares ? undefined : result ? fallbackReason : undefined);
  const quiet = { fontSize: 12, lineHeight: 1.4, color: "#757575" } as const;
  return <Stack sx={{ flex: 1, minHeight: 0 }} spacing={0}>
    <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
      <Stack spacing={2}>
        <Typography sx={quiet}>Trial {trial}</Typography>
        {loading && <Box>
          <Typography role="status" variant="body2">{progress.message} · {progress.percent}%</Typography>
          <LinearProgress aria-label="Trial analysis progress" variant="determinate" value={progress.percent} />
        </Box>}
        {error && <Alert severity="error">{error}</Alert>}
        {result && <Box aria-live="polite">
          <Stack spacing={2}>
            {savedReplayEvidence && <Typography sx={quiet}>Saved replay assessment</Typography>}
            {result.report_status === "storage_failed" && <Alert severity="warning">The assessment could not be saved.</Alert>}
            {modelReview?.status === "conditional_split" && <Typography sx={quiet}>Conditional insurance-table split</Typography>}
            {shownShares ? <ShareBar shares={shownShares} /> : result && <Typography sx={quiet}>
              {modelReview?.status === "insufficient_evidence" ? "Insufficient evidence" : "No share assigned"}
            </Typography>}
            {shownReason && <ReasonText text={shownReason} seek={seek} />}
            {shownAllocation && !assignedShare && <RuleBasis allocation={shownAllocation} />}
            {modelReview?.schema_version === "model-liability-review/v2" && modelReview.candidate_validation?.status === "partial" &&
              <Typography sx={quiet}>{modelReview.candidate_validation.rejected_branches.join(" · ")}</Typography>}
            {modelReview?.duties.map((duty) => "label" in duty && duty.label && "url" in duty && duty.url
              ? <SourceLink key={duty.id} id={duty.id} label={duty.label} href={duty.url} /> : null)}
            {modelReview?.status === "conditional_split" && <Box component="details">
              <Typography component="summary" sx={quiet}>Required rule checks</Typography>
              <Typography sx={quiet}>{modelReview.requiredChecks.map((check) => check.replaceAll("_", " ")).join(" · ")}</Typography>
            </Box>}
            {!modelReview && <Typography sx={quiet}>
              {result.liability_review_status === "invalid_response"
                ? "The model response did not pass evidence and schema validation."
                : "This saved result predates the LLM liability review. Analyze again to run it."}
            </Typography>}
            {assignedShare && !modelReview?.reason && assignedShare.reasons.map(({ text, time_s, marker_id, source_ids }) =>
              <Typography key={marker_id + text + source_ids.join()} component="div" sx={{ fontSize: 14, lineHeight: 1.55 }}>
                {seek ? <Button size="small" onClick={() => seek(time_s)}>{stamp(time_s)}</Button> : stamp(time_s)}
                {" "}{text}
                {assignedShare.sources.duties.filter(({ id }) => source_ids.includes(id)).map((duty) =>
                  <Typography key={duty.id} component="a" variant="caption" href={duty.url} target="_blank" rel="noreferrer"
                    sx={{ display: "block" }}>{duty.label}</Typography>)}
              </Typography>)}
            {jumpHint && <Typography sx={quiet}>{jumpHint}</Typography>}
            {assignedShare && <Sources sources={assignedShare.sources} />}
            {!shownShares && !!result.liability_candidates?.length && <Box>
              <Typography sx={{ ...quiet, mb: 0.5 }}>Candidate rules for review</Typography>
              {result.liability_candidates.map(({ sources }) => <Sources key={sources.allocation.item} sources={sources} />)}
            </Box>}
          </Stack>
        </Box>}
      </Stack>
    </Box>
    <Stack spacing={1} sx={{ flexShrink: 0, pt: 1.5, mt: 1.5, borderTop: 1, borderColor: "divider" }}>
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
        <Button size="small" variant="contained" disabled={loading || refreshing || !archivedMotion || !run || !apiKey || !supportedModel}
          onClick={() => void analyze()}>{result ? "Analyze again" : "Analyze"}</Button>
        <Button size="small" variant="outlined" disabled={loading || refreshing || !archivedMotion || !run}
          onClick={refreshSaved}>{refreshing ? "Refreshing" : "Refresh"}</Button>
      </Stack>
      {!archivedMotion || !run ? <Typography sx={quiet}>This selection has no verified replay archive.</Typography>
        : !supportedModel ? <Typography sx={quiet}>Choose Luna or Gemini 3.1 Flash-Lite in Analysis → Model setup.</Typography>
          : !apiKey && <Typography sx={quiet}>Add a provider key in Analysis → Model setup.</Typography>}
      {result?.timeline_model_usage && <Typography sx={quiet}>
        {isCombined ? "Combined analysis" : "Timeline"} · {result.timeline_model_usage.input_tokens} input / {result.timeline_model_usage.output_tokens} output tokens
        {" "}· US${result.timeline_model_usage.estimated_usd.toFixed(6)} estimated
      </Typography>}
      {result?.liability_usage && <Typography sx={quiet}>
        Liability review · {result.liability_usage.input_tokens} input / {result.liability_usage.output_tokens} output tokens
        {" "}· US${result.liability_usage.estimated_usd.toFixed(6)} estimated
      </Typography>}
      {share?.model_usage && <Typography sx={quiet}>
        {share.model_usage.model} · {share.model_usage.input_tokens} input / {share.model_usage.output_tokens} output tokens
        {" "}· US${share.model_usage.estimated_usd.toFixed(6)} estimated
      </Typography>}
    </Stack>
  </Stack>;
}
