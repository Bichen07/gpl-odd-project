import assert from "node:assert/strict";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { buildAnalysisState } from "@/app/_shared/utils/analysisState";
import { POST as jump } from "../replayer-navigation/route";
import { POST as report } from "../evidence-report/route";
import { GET as readJob, POST as analyze } from "../collision-window/route";
import { buildEvidenceReport } from "../odd-chat/evidenceReport";

const origin = "http://127.0.0.1:3000";
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const names = {
  jump: "gpl_replayer_session",
  report: "gpl_evidence_report_session",
  analyze: "gpl_collision_window_session",
};

test("Phase D routes isolate approval purposes and publish only confirmed browser-bound results", async (t) => {
  const batchId = String(randomInt(1_000_000_000, 9_999_999_999));
  const run = "3_cluster_s=0.8032";
  const batch = path.resolve("../../results", `batch${batchId}`);
  const directory = path.join(batch, run);
  const journals = mkdtempSync(path.join(tmpdir(), "phase-d-integration-"));
  t.after(() => rmSync(journals, { recursive: true, force: true }));
  mkdirSync(batch);
  t.after(() => rmSync(batch, { recursive: true, force: true }));

  const env = {
    GPL_REPLAYER_APPROVAL_ENABLED: "1",
    GPL_REPLAYER_APPROVAL_SECRET: "fixture-only-secret-not-used-by-a-running-dashboard",
    GPL_REPLAYER_APPROVAL_JOURNAL: path.join(journals, "jump"),
    GPL_EVIDENCE_REPORT_JOURNAL: path.join(journals, "report"),
    GPL_COLLISION_WINDOW_JOURNAL: path.join(journals, "analyze"),
  };
  const savedEnv = Object.entries(env).map(([key]) => [key, process.env[key]] as const);
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of savedEnv) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const state = buildAnalysisState({
    batchId, run, egoName: "ITRI", trialIds: ["8026"], filteredCount: 1, mode: "time", seconds: 1, paused: true,
  });
  const relative = "cluster0/processed/action_annotations.yaml";
  const source = JSON.stringify({
    schema_version: "action-annotations/v1", trial_id: "8026",
    annotations: [{
      actor: { name: "Ego", track_id: 0 }, verb: "collision", short_label: "Collision",
      start_time: 2, end_time: 2, evidence: { status: "derived", source: "processed/action.yaml" },
    }],
  });
  const evidenceSha256 = digest(source);
  const annotationPath = path.join(directory, relative);
  mkdirSync(path.dirname(annotationPath), { recursive: true });
  writeFileSync(annotationPath, source);
  writeFileSync(path.join(directory, "manifest.json"), JSON.stringify({
    batch_id: batchId, ego_name: "ITRI",
    clusters: [{ label: 0, trial_id: "8026", action_annotations: { path: relative, sha256: evidenceSha256 } }],
  }));
  const reportTarget = buildEvidenceReport(directory, state)?.target;
  assert.ok(reportTarget);

  const session = randomUUID();
  function request(route: string, body?: object, cookieName?: string, requestOrigin = origin, sessionId = session) {
    return new NextRequest(origin + route, {
      method: body ? "POST" : "GET",
      headers: { host: "127.0.0.1:3000", origin: requestOrigin, "content-type": "application/json",
        ...(cookieName ? { cookie: `${cookieName}=${sessionId}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }
  const jumpPath = "/api/replayer-navigation";
  const reportPath = "/api/evidence-report";
  const analysisPath = "/api/collision-window";
  const base = { state, sourceRevision: 1 };
  const jumpBody = { ...base, seconds: 2, trialId: "8026", evidenceSha256 };
  const reportBody = { ...base, reportSha256: reportTarget.reportSha256 };
  const analysisBody = { ...base, markerSeconds: 2, evidenceSha256 };

  for (const [handler, route, body] of [
    [jump, jumpPath, jumpBody], [report, reportPath, reportBody], [analyze, analysisPath, analysisBody],
  ] as const) {
    assert.equal((await handler(request(route, { ...body, stage: "review" }, undefined, "https://elsewhere.invalid"))).status, 403);
    assert.equal((await handler(request(route, { ...body, stage: "review", path: "/tmp/arbitrary" }))).status, 400);
    assert.equal((await handler(request(route, { ...body, stage: "review", oversized: "x".repeat(17 * 1024) }))).status, 400);
  }

  const jumpGrant = await (await jump(request(jumpPath, { ...jumpBody, stage: "review" }, names.jump))).json();
  const reportGrant = await (await report(request(reportPath, { ...reportBody, stage: "review" }, names.report))).json();
  const analysisGrant = await (await analyze(request(analysisPath, { ...analysisBody, stage: "review" }, names.analyze))).json();
  assert.deepEqual(readdirSync(journals), []);
  assert.equal((await report(request(reportPath, { ...reportBody, stage: "confirm", token: jumpGrant.token }, names.report))).status, 409);
  assert.equal((await analyze(request(analysisPath, { ...analysisBody, stage: "confirm", token: reportGrant.token }, names.analyze))).status, 409);
  assert.equal((await jump(request(jumpPath, { ...jumpBody, stage: "confirm", token: analysisGrant.token }, names.jump))).status, 409);

  writeFileSync(annotationPath, source + "\n");
  assert.equal((await analyze(request(analysisPath, { ...analysisBody, stage: "confirm", token: analysisGrant.token }, names.analyze))).status, 409);
  writeFileSync(annotationPath, source);
  assert.deepEqual(readdirSync(journals), []);

  const jumpResult = await jump(request(jumpPath, { ...jumpBody, stage: "confirm", token: jumpGrant.token }, names.jump));
  assert.equal(jumpResult.status, 200);
  assert.equal((await jumpResult.json()).target.seconds, 2);

  const download = await report(request(reportPath, { ...reportBody, stage: "confirm", token: reportGrant.token }, names.report));
  assert.equal(download.status, 200);
  assert.equal(digest((await download.json()).markdown), reportTarget.reportSha256);

  const confirm = () => analyze(request(analysisPath, { ...analysisBody, stage: "confirm", token: analysisGrant.token }, names.analyze));
  const responses = await Promise.all([confirm(), confirm()]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  const { jobId } = await responses.find((response) => response.ok)!.json();
  const jobPath = `${analysisPath}?jobId=${jobId}`;
  assert.equal((await readJob(request(jobPath))).status, 403);
  assert.equal((await readJob(request(jobPath, undefined, names.analyze, origin, randomUUID()))).status, 404);
  const result = await readJob(request(jobPath, undefined, names.analyze));
  assert.equal(result.status, 200);
  const output = await result.json();
  assert.equal(output.result.actors[0].uncoveredSeconds, 4);
  assert.equal(output.resultSha256, digest(JSON.stringify(output.result)));

  const rateSession = randomUUID();
  for (let i = 0; i < 24; i++) {
    assert.equal((await report(request(reportPath, { ...reportBody, stage: "review" }, names.report, origin, rateSession))).status, 200);
  }
  assert.equal((await report(request(reportPath, { ...reportBody, stage: "review" }, names.report, origin, rateSession))).status, 429);

  process.env.GPL_REPLAYER_APPROVAL_ENABLED = "0";
  assert.equal((await readJob(request(jobPath, undefined, names.analyze))).status, 403);
  assert.equal((await report(request(reportPath, { ...reportBody, stage: "review" }, names.report))).status, 403);
});
