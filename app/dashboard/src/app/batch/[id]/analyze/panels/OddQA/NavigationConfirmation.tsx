import { useEffect, useRef, useState } from "react";
import { Alert, Button, Stack, Typography } from "@mui/material";
import type { AnalysisState } from "@/app/_shared/utils/analysisState";
import type { NavigationTarget } from "@/app/api/odd-chat/agentPreview";

export function NavigationConfirmation({ target, capture, apply, observed }: {
  target: NavigationTarget;
  capture: () => { state: AnalysisState; sourceRevision: number };
  apply: (seconds: number) => number;
  observed: (trialId: string, seconds: number, revision: number) => boolean;
}) {
  const [review, setReview] = useState<{ token: string; binding: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const latest = useRef({ target, capture, apply, observed });
  latest.current = { target, capture, apply, observed };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const current = () => {
    const { target, capture } = latest.current;
    return { ...capture(), seconds: target.seconds, trialId: target.trialId, evidenceSha256: target.evidenceSha256 };
  };
  const send = async (stage: "review" | "confirm") => {
    const snapshot = current();
    const binding = JSON.stringify(snapshot);
    if (snapshot.state.egoName !== target.egoName) {
      setReview(null);
      setMessage({ text: "The selected Ego changed. Request a new preview.", error: true });
      return;
    }
    const token = review?.token;
    setMessage(null);
    if (stage === "confirm" && review?.binding !== binding) {
      setReview(null);
      setMessage({ text: "The current view changed. Review the jump again.", error: true });
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/replayer-navigation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage, ...snapshot, ...(stage === "confirm" ? { token } : {}) }),
      });
      const result = await response.json();
      if (!mounted.current) return;
      if (!response.ok) throw new Error(result.error ?? "Replayer confirmation failed.");
      if (binding !== JSON.stringify(current())) throw new Error("The current view changed. Review the jump again.");
      if (result.target?.batchId !== target.batchId || result.target?.egoName !== target.egoName || result.target?.run !== target.run ||
          result.target?.trialId !== target.trialId || result.target?.seconds !== target.seconds) {
        throw new Error("The verified target changed. Request a new preview.");
      }
      if (stage === "review") {
        if (typeof result.token !== "string") throw new Error("No approval token was issued.");
        setReview({ token: result.token, binding });
      } else {
        if (result.action !== "seek_replayer" || typeof result.approvalId !== "string") {
          throw new Error("The server did not authorize a Replayer jump.");
        }
        const revision = latest.current.apply(target.seconds);
        setReview(null);
        const deadline = performance.now() + 3_000;
        while (mounted.current && performance.now() < deadline) {
          const live = current();
          const state = { ...live.state, replayer: { ...live.state.replayer, seconds: snapshot.state.replayer.seconds } };
          if (live.sourceRevision !== snapshot.sourceRevision || JSON.stringify(state) !== JSON.stringify(snapshot.state)) {
            throw new Error("The view changed before the Replayer frame could be verified.");
          }
          if (latest.current.observed(target.trialId, target.seconds, revision)) {
            const stored = await fetch("/api/replayer-navigation", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ stage: "observe", approvalId: result.approvalId,
                sourceRevision: snapshot.sourceRevision, seconds: target.seconds }),
            }).then((response) => response.ok).catch(() => false);
            if (mounted.current) setMessage(stored
              ? { text: `Jumped to ${target.seconds.toFixed(3)} s.`, error: false }
              : { text: `Jumped to ${target.seconds.toFixed(3)} s. The observation could not be saved.`, error: true });
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        throw new Error("The Replayer frame could not be verified.");
      }
    } catch (error) {
      if (mounted.current) {
        setReview(null);
        setMessage({ text: error instanceof Error ? error.message : "Replayer confirmation failed.", error: true });
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <Stack spacing={0.5} sx={{ mt: 1 }}>
      {review ? <>
        <Typography variant="caption">
          Confirm jump to {target.seconds.toFixed(3)} s for trial {target.trialId} ({target.egoName}). The approval expires after 60 seconds.
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button size="small" variant="contained" disabled={busy} onClick={() => void send("confirm")}>Confirm jump</Button>
          <Button size="small" disabled={busy} onClick={() => setReview(null)}>Cancel</Button>
        </Stack>
      </> : <Button size="small" sx={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => void send("review")}>
        Review jump
      </Button>}
      {message && <Alert severity={message.error ? "warning" : "success"}>{message.text}</Alert>}
    </Stack>
  );
}
