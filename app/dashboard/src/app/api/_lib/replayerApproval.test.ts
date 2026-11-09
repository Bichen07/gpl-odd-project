import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createReplayerApprovalPolicy, type ReplayerApprovalBinding } from "./replayerApproval";

const binding: ReplayerApprovalBinding = {
  sessionId: "browser-session-" + "a".repeat(32),
  saveRevision: "archive:case-study-3:v1",
  stateSha256: "1".repeat(64),
  evidenceSha256: "2".repeat(64),
  target: { batchId: "8", egoName: "ITRI", run: "3_cluster_s=0.8032", trialId: "8026", seconds: 9.7 },
};

async function fixture(t: { after: (callback: () => Promise<void>) => void }) {
  const journalDir = await mkdtemp(path.join(tmpdir(), "replayer-approval-"));
  t.after(() => rm(journalDir, { recursive: true, force: true }));
  let time = 100;
  const options = { secret: randomBytes(32), ttlMs: 60_000, journalDir, now: () => time };
  return { options, policy: createReplayerApprovalPolicy(options), advance: (ms: number) => { time += ms; } };
}

test("publishes one complete audit record across concurrent policy instances", async (t) => {
  const { policy, options } = await fixture(t);
  const token = policy.issue(binding);
  const competing = createReplayerApprovalPolicy(options);
  const results = await Promise.allSettled([policy.consume(token, binding), competing.consume(token, binding)]);
  const success = results.find((result) => result.status === "fulfilled");
  const denial = results.find((result) => result.status === "rejected");
  assert.equal(success?.value.action, "seek_replayer");
  assert.deepEqual(success?.value.target, binding.target);
  assert.match(String(denial?.reason), /already used/);
  const names = await readdir(options.journalDir);
  assert.deepEqual(names, [`${success?.value.approvalId}.json`]);
  const record = await readFile(path.join(options.journalDir, names[0]), "utf8");
  assert.equal(JSON.parse(record).event, "approval_consumed");
  assert.equal(JSON.parse(record).evidenceSha256, binding.evidenceSha256);
  assert.ok(!record.includes(binding.sessionId) && !record.includes(token));
});

test("a missed confirmation deadline publishes no approval record", async (t) => {
  const { policy, options } = await fixture(t);
  const token = policy.issue(binding);
  await assert.rejects(policy.consume(token, binding, () => {
    throw new Error("Approval timed out.");
  }), /timed out/);
  assert.deepEqual(await readdir(options.journalDir), []);
});

test("rejects expiry, signature changes, and changed session, save, state, evidence or target", async (t) => {
  const { policy, options, advance } = await fixture(t);
  const token = policy.issue(binding);
  const variants = [
    { ...binding, sessionId: "browser-session-" + "b".repeat(32) },
    { ...binding, saveRevision: "payload:210" },
    { ...binding, stateSha256: "3".repeat(64) },
    { ...binding, evidenceSha256: "4".repeat(64) },
    { ...binding, target: { ...binding.target, egoName: "ITRILatest" } },
    { ...binding, target: { ...binding.target, trialId: "7300" } },
    { ...binding, target: { ...binding.target, seconds: 10 } },
  ];
  for (const variant of variants) await assert.rejects(policy.consume(token, variant), /context changed/);
  const [payload, signature] = token.split(".");
  const flipped = (signature[0] === "A" ? "B" : "A") + signature.slice(1);
  await assert.rejects(policy.consume(`${payload}.${flipped}`, binding), /signature/);
  advance(options.ttlMs);
  await assert.rejects(policy.consume(token, binding), /expired/);
  assert.deepEqual(await readdir(options.journalDir), []);
});

test("fails closed on invalid target or unavailable journal", async (t) => {
  const { policy, options } = await fixture(t);
  assert.throws(() => policy.issue({ ...binding, target: { ...binding.target, seconds: NaN } }), /invalid/i);
  assert.throws(() => policy.issue({ ...binding, target: { ...binding.target, run: "../other" } }), /invalid/i);
  const journalFile = path.join(options.journalDir, "not-a-directory");
  await writeFile(journalFile, "");
  const unavailable = createReplayerApprovalPolicy({ ...options, journalDir: journalFile });
  await assert.rejects(unavailable.consume(unavailable.issue(binding), binding), { code: "EEXIST" });
});

test("records one linked browser observation and rejects a different session, revision or time", async (t) => {
  const { policy, options, advance } = await fixture(t);
  const approved = await policy.consume(policy.issue(binding), binding);
  const { approvalId } = approved;
  await assert.rejects(policy.acknowledge(approvalId, "different-session", binding.saveRevision, 9.7), /context changed/);
  await assert.rejects(policy.acknowledge(approvalId, binding.sessionId, "different-save", 9.7), /context changed/);
  await assert.rejects(policy.acknowledge(approvalId, binding.sessionId, binding.saveRevision, 9.71), /context changed/);
  const observe = () => policy.acknowledge(approvalId, binding.sessionId, binding.saveRevision, 9.7);
  await Promise.all([observe(), observe()]);
  const record = await readFile(path.join(options.journalDir, `${approvalId}.observed.json`), "utf8");
  const parsed = JSON.parse(record);
  assert.equal(parsed.event, "browser_seek_observed");
  assert.equal(parsed.nonce, approvalId);
  assert.deepEqual(parsed.target, binding.target);
  assert.ok(!record.includes(binding.sessionId));
  assert.equal((await readdir(options.journalDir)).length, 2);
  advance(options.ttlMs);
  await assert.rejects(observe(), /expired/);
});
