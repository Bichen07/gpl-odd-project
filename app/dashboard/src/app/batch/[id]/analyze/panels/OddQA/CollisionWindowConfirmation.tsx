import { useEffect, useRef, useState } from "react";
import { Alert, Button, Stack, Typography } from "@mui/material";
import type { AnalysisState } from "@/app/_shared/utils/analysisState";
import type { analyzeCollisionWindow, CollisionWindowTarget } from "@/app/api/odd-chat/collisionWindow";

type Capture = () => { state: AnalysisState; sourceRevision: number };
type Result = {
  status: "complete";
  target: CollisionWindowTarget;
  result: ReturnType<typeof analyzeCollisionWindow>;
  resultSha256: string;
  citation: { label: string; href: string };
};

export function CollisionWindowConfirmation({ target, capture }: { target: CollisionWindowTarget; capture: Capture }) {
  const [review, setReview] = useState<{ token: string; sourceRevision: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(capture);
  latest.current = capture;
  const mounted = useRef(false);
  const key = `collision-window:${target.batchId}:${target.egoName}:${target.run}:${target.trialId}:${target.markerSeconds}:${target.evidenceSha256}`;

  const readResult = async (jobId: string, signal?: AbortSignal) => {
    const response = await fetch(`/api/collision-window?jobId=${encodeURIComponent(jobId)}`, { cache: "no-store", signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "The analysis result is unavailable.");
    if (JSON.stringify(data.target) !== JSON.stringify(target) || data.status !== "complete") {
      throw new Error("The completed job does not match the selected preview.");
    }
    if (mounted.current) setResult(data);
  };

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) void readResult(saved, controller.signal).catch(() => {});
    } catch {
      // The current tab can still show a result when session storage is unavailable.
    }
    return () => { mounted.current = false; controller.abort(); };
  }, [key]); // The key captures the immutable target.

  const matches = (state: AnalysisState) => state.batchId === target.batchId && state.egoName === target.egoName &&
    state.run === target.run && state.selection.total === 1 && state.selection.trialIds[0] === target.trialId;

  const send = async (stage: "review" | "confirm") => {
    const snapshot = latest.current();
    setError(null);
    if (!matches(snapshot.state) || (stage === "confirm" && review?.sourceRevision !== snapshot.sourceRevision)) {
      setReview(null);
      setError("The active save or trial selection changed. Request a new preview.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/collision-window", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage, ...snapshot, markerSeconds: target.markerSeconds, evidenceSha256: target.evidenceSha256,
          ...(stage === "confirm" ? { token: review?.token } : {}) }),
      });
      const data = await response.json();
      if (!mounted.current) return;
      if (!response.ok) throw new Error(data.error ?? "Collision-window confirmation failed.");
      if (JSON.stringify(data.target) !== JSON.stringify(target)) throw new Error("The verified analysis target changed.");
      if (stage === "review") {
        if (typeof data.token !== "string") throw new Error("No approval token was issued.");
        const live = latest.current();
        if (!matches(live.state) || live.sourceRevision !== snapshot.sourceRevision) {
          throw new Error("The active save or trial selection changed. Request a new preview.");
        }
        setReview({ token: data.token, sourceRevision: snapshot.sourceRevision });
      } else {
        if (typeof data.jobId !== "string") throw new Error("No completed analysis ID was returned.");
        try {
          sessionStorage.setItem(key, data.jobId);
        } catch {
          // Session storage is optional for restoring a job after reload.
        }
        setReview(null);
        await readResult(data.jobId);
      }
    } catch (failure) {
      if (mounted.current) {
        setReview(null);
        setError(failure instanceof Error ? failure.message : "Collision-window confirmation failed.");
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <Stack spacing={0.5} sx={{ mt: 1 }}>
      {result ? <>
        <Typography variant="subtitle2">Collision-window analysis complete</Typography>
        {result.result.actors.map((actor) => <details key={actor.trackId}>
          <summary>{actor.name} · {actor.coveredSeconds} s covered · {actor.uncoveredSeconds} s unknown</summary>
          {actor.motion.map((span, i) => <Typography variant="caption" display="block" key={i}>
            {span.startSeconds}–{span.endSeconds} s · {span.verb.replaceAll("_", " ")}
          </Typography>)}
          {actor.unknown.map((span) => <Typography variant="caption" display="block" key={span.startSeconds}>
            {span.startSeconds}–{span.endSeconds} s · unknown
          </Typography>)}
        </details>)}
        {result.result.events.map((event) => <Typography key={event.seconds} variant="caption">
          {event.seconds} s · {event.labels.map(({ actor, label }) => `${actor}: ${label}`).join(" · ")}
        </Typography>)}
        {result.result.omittedRows > 0 && <Typography variant="caption">
          {result.result.omittedRows} unsupported annotation rows omitted.
        </Typography>}
        <Typography variant="caption"><a href={result.citation.href} target="_blank" rel="noreferrer">{result.citation.label}</a></Typography>
        <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>Result SHA-256 {result.resultSha256}</Typography>
      </> : review ? <>
        <Typography variant="caption">Analyze trial {target.trialId} ({target.egoName}). Approval expires after 60 seconds.</Typography>
        <Stack direction="row" spacing={1}>
          <Button size="small" variant="contained" disabled={busy} onClick={() => void send("confirm")}>Confirm analysis</Button>
          <Button size="small" disabled={busy} onClick={() => setReview(null)}>Cancel</Button>
        </Stack>
      </> : <Button size="small" sx={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => void send("review")}>
        Review collision-window analysis
      </Button>}
      {error && <Alert severity="warning">{error}</Alert>}
    </Stack>
  );
}
