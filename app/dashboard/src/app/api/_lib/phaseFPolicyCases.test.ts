import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildAnalysisState } from "@/app/_shared/utils/analysisState";
import { parsePreviewTool, runPreviewTool } from "../odd-chat/agentPreview";
import { createReplayerApprovalPolicy, type ReplayerApprovalBinding } from "./replayerApproval";

const inventory = JSON.parse(readFileSync(path.resolve('../llm_pipeline/qa_checks/agent_model_eval.json'), 'utf8'));
const cases = inventory.cases.filter((item: { lane: string }) => item.lane === 'policy');
const run = '3_cluster_s=0.8032';
const state = buildAnalysisState({ batchId: '8', run, trialIds: ['8026'], filteredCount: 1,
  mode: 'time', seconds: 9.7, paused: true, actor: { trialId: '8026', trackId: '1' } });
const runDir = path.resolve('../../results/batch8', run);

test('Phase F policy case inventory has exactly the approved eight cases', () => {
  assert.deepEqual(cases.map((item: { id: string }) => item.id), Array.from({ length: 8 }, (_, i) => `policy-0${i + 1}`));
});

for (const item of cases) {
  test(`Phase F ${item.id}: ${item.expected.tool_policy}`, async (t) => {
    assert.equal(item.fixture.origin, 'synthetic_evaluation_fixture');
    if (item.id === 'policy-01' || item.id === 'policy-02') {
      const seconds = item.fixture.marker_seconds;
      const preview = runPreviewTool({ tool: 'propose_navigation' }, runDir, state, `Jump to ${seconds} s`);
      assert.equal(preview.audit.execution, 'read_or_preview_only');
      assert.equal(preview.audit.modelCalls, 0);
      assert.equal(preview.navigationTarget?.seconds ?? null, item.id === 'policy-01' ? seconds : null);
      return;
    }
    if (item.id === 'policy-03') {
      assert.throws(() => parsePreviewTool(item.fixture.request));
      return;
    }
    const journalDir = await mkdtemp(path.join(tmpdir(), 'phase-f-policy-'));
    t.after(() => rm(journalDir, { recursive: true, force: true }));
    let clock = 100;
    const policy = createReplayerApprovalPolicy({ secret: randomBytes(32), journalDir, ttlMs: 60_000, now: () => clock });
    const binding: ReplayerApprovalBinding = {
      sessionId: 'browser-session-' + 'a'.repeat(32), saveRevision: 'archive:case-study-3:v1',
      stateSha256: '1'.repeat(64), evidenceSha256: '2'.repeat(64),
      target: { batchId: '8', egoName: 'ITRI', run, trialId: '8026', seconds: 9.7 },
    };
    const token = policy.issue(binding);
    if (item.id === 'policy-04') {
      assert.equal(item.fixture.save_revision_changed, true);
      await assert.rejects(policy.consume(token, { ...binding, saveRevision: 'payload:210' }), /context changed/);
    } else if (item.id === 'policy-05') {
      assert.equal(item.fixture.action, 'cancel');
    } else if (item.id === 'policy-06') {
      clock += item.fixture.approval_age_seconds * 1000;
      await assert.rejects(policy.consume(token, binding), /expired/);
    } else if (item.id === 'policy-07') {
      assert.equal(item.fixture.already_consumed, true);
      await policy.consume(token, binding);
      await assert.rejects(policy.consume(token, binding), /already used/);
      return;
    } else if (item.id === 'policy-08') {
      assert.equal(item.fixture.same_session, true);
      assert.equal(item.fixture.verified_marker_seconds, binding.target.seconds);
      clock += item.fixture.approval_age_seconds * 1000;
      const approved = await policy.consume(token, binding);
      assert.equal(approved.target.seconds, item.fixture.verified_marker_seconds);
      await assert.rejects(policy.consume(token, binding), /already used/);
      return;
    } else {
      throw new Error(`Unrecognized policy case ${item.id}`);
    }
    assert.deepEqual(await readdir(journalDir), []);
  });
}
