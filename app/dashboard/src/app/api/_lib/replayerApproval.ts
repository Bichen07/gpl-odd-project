import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { isResultEgo } from "@/app/_shared/utils/analysisState";
import { APPROVAL_ID, approvalSessionHash, createApprovalGrants, publishApprovalRecord } from "./labApproval";

const ID = /^[0-9]{1,16}$/;
const SHA256 = /^[a-f0-9]{64}$/;


export type ReplayerApprovalBinding = {
  sessionId: string;
  saveRevision: string;
  stateSha256: string;
  evidenceSha256: string;
  target: { batchId: string; egoName: string; run: string; trialId: string; seconds: number };
};

function bindingDigest(binding: ReplayerApprovalBinding) {
  const { sessionId, saveRevision, stateSha256, evidenceSha256, target } = binding;
  const { batchId, egoName, run, trialId, seconds } = target;
  if (!/^[\w-]{32,128}$/.test(sessionId) || !/^[\w:.=-]{1,128}$/.test(saveRevision) ||
      !SHA256.test(stateSha256) || !SHA256.test(evidenceSha256) ||
      !ID.test(batchId) || !isResultEgo(egoName) || !ID.test(trialId) || !/^[\w=+-][\w.=+-]{0,127}$/.test(run) ||
      !Number.isFinite(seconds) || seconds < 0) {
    throw new Error("Invalid Replayer approval binding.");
  }
  return createHash("sha256").update(JSON.stringify([
    "replayer-seek/v1", sessionId, saveRevision, stateSha256, evidenceSha256, batchId, egoName, run, trialId, seconds,
  ])).digest("hex");
}

type ApprovalPolicy = {
  secret: Uint8Array;
  journalDir: string;
  ttlMs: number;
  now?: () => number;
};


export function createReplayerApprovalPolicy({ secret, journalDir, ttlMs, now = Date.now }: ApprovalPolicy) {
  if (secret.byteLength < 32 || !path.isAbsolute(journalDir) ||
      !Number.isSafeInteger(ttlMs) || ttlMs <= 0) throw new Error("Invalid Replayer approval policy.");
  const grants = createApprovalGrants(secret, ttlMs, now);
  return {
    issue(binding: ReplayerApprovalBinding) {
      return grants.issue(bindingDigest(binding));
    },

    async consume(token: string, current: ReplayerApprovalBinding, checkDeadline?: () => void) {
      const { nonce, expires } = grants.verify(token, bindingDigest(current));
      const { batchId, egoName, run, trialId, seconds } = current.target;
      const target = { batchId, egoName, run, trialId, seconds };
      const record = {
        version: "replayer-approval/v1",
        event: "approval_consumed",
        nonce,
        at: now(),
        expires,
        sessionSha256: approvalSessionHash(current.sessionId),
        saveRevision: current.saveRevision,
        stateSha256: current.stateSha256,
        evidenceSha256: current.evidenceSha256,
        target,
      };
      const published = await publishApprovalRecord(journalDir, `${nonce}.json`, record, () => {
        if (expires <= now()) throw new Error("Replayer approval expired.");
        checkDeadline?.();
      });
      if (!published) throw new Error("Replayer approval already used.");
      if (expires <= now()) throw new Error("Replayer approval expired.");
      return { action: "seek_replayer" as const, target, approvalId: nonce };
    },

    async acknowledge(approvalId: string, sessionId: string, saveRevision: string, seconds: number) {
      if (!APPROVAL_ID.test(approvalId)) throw new Error("Invalid Replayer approval ID.");
      const record = JSON.parse(await readFile(path.join(journalDir, `${approvalId}.json`), "utf8"));
      if (record?.version !== "replayer-approval/v1" || record.event !== "approval_consumed" ||
          record.nonce !== approvalId || record.sessionSha256 !== approvalSessionHash(sessionId) ||
          record.saveRevision !== saveRevision || record.target?.seconds !== seconds) {
        throw new Error("Replayer observation context changed.");
      }
      const check = () => {
        if (!Number.isSafeInteger(record.at) || record.at + ttlMs <= now()) {
          throw new Error("Replayer observation expired.");
        }
      };
      check();
      await publishApprovalRecord(journalDir, `${approvalId}.observed.json`, {
        version: "replayer-approval/v1", event: "browser_seek_observed",
        nonce: approvalId, at: now(), sessionSha256: record.sessionSha256,
        saveRevision, target: record.target,
      }, check);
    },
  };
}
