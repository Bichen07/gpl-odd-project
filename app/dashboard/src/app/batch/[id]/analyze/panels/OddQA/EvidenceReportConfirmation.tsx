import { useEffect, useRef, useState } from "react";
import { Alert, Button, Stack, Typography } from "@mui/material";
import type { AnalysisState } from "@/app/_shared/utils/analysisState";
import type { EvidenceReportTarget } from "@/app/api/odd-chat/evidenceReport";

export function EvidenceReportConfirmation({ target, capture }: {
  target: EvidenceReportTarget;
  capture: () => { state: AnalysisState; sourceRevision: number };
}) {
  const [review, setReview] = useState<{ token: string; sourceRevision: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const latest = useRef(capture);
  latest.current = capture;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const matches = (state: AnalysisState) => state.batchId === target.batchId && state.egoName === target.egoName &&
    state.run === target.run && state.selection.total === target.trialIds.length &&
    JSON.stringify(state.selection.trialIds) === JSON.stringify(target.trialIds);

  const send = async (stage: "review" | "confirm") => {
    const snapshot = latest.current();
    setMessage(null);
    if (!matches(snapshot.state) || (stage === "confirm" && review?.sourceRevision !== snapshot.sourceRevision)) {
      setReview(null);
      setMessage({ text: "The active save or trial selection changed. Request a new preview.", error: true });
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/evidence-report", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage, ...snapshot, reportSha256: target.reportSha256,
          ...(stage === "confirm" ? { token: review?.token } : {}) }),
      });
      const result = await response.json();
      if (!mounted.current) return;
      if (!response.ok) throw new Error(result.error ?? "Evidence report confirmation failed.");
      const live = latest.current();
      if (!matches(live.state) || live.sourceRevision !== snapshot.sourceRevision) {
        throw new Error("The active save or trial selection changed. Request a new preview.");
      }
      if (result.target?.reportSha256 !== target.reportSha256) throw new Error("The report evidence changed.");
      if (stage === "review") {
        if (typeof result.token !== "string") throw new Error("No approval token was issued.");
        setReview({ token: result.token, sourceRevision: snapshot.sourceRevision });
        return;
      }
      if (typeof result.markdown !== "string" || !/^batch-[\w-]+\.md$/.test(result.filename ?? "")) {
        throw new Error("The approved Markdown file was not returned.");
      }
      const url = URL.createObjectURL(new Blob([result.markdown], { type: "text/markdown;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = result.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setReview(null);
      setMessage({ text: "The Markdown download was requested.", error: false });
    } catch (error) {
      if (mounted.current) {
        setReview(null);
        setMessage({ text: error instanceof Error ? error.message : "Evidence report confirmation failed.", error: true });
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <Stack spacing={0.5} sx={{ mt: 1 }}>
      {review ? <>
        <Typography variant="caption">
          Download evidence for trial(s) {target.trialIds.join(", ")} ({target.egoName}). Approval expires after 60 seconds.
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button size="small" variant="contained" disabled={busy} onClick={() => void send("confirm")}>Confirm download</Button>
          <Button size="small" disabled={busy} onClick={() => setReview(null)}>Cancel</Button>
        </Stack>
      </> : <Button size="small" sx={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => void send("review")}>
        Review evidence report
      </Button>}
      {message && <Alert severity={message.error ? "warning" : "success"}>{message.text}</Alert>}
    </Stack>
  );
}
