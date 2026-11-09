import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { isResultEgo, validateAnalysisState } from "@/app/_shared/utils/analysisState";
import {
  APPROVAL_COMMIT_BUDGET_MS, APPROVAL_ID, APPROVAL_RETENTION_MS, APPROVAL_TTL_MS, approvalSessionHash, createApprovalGrants,
  allowApprovalRequest, labApprovalConfig, pruneApprovalJournal, publishApprovalRecord, readApprovalRequest,
} from "../_lib/labApproval";
import { readResultRunDirectory } from "../_lib/resultsBatchDir";
import { analyzeCollisionWindow, readCollisionWindow } from "../odd-chat/collisionWindow";

export const dynamic = "force-dynamic";
const COOKIE = "gpl_collision_window_session";
const SUFFIX = ".window.json";
const noStore = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: noStore });
const journal = (results: string) => process.env.GPL_COLLISION_WINDOW_JOURNAL ||
  path.join(results, ".agent-audit", "collision-window");
const browserSession = (request: NextRequest) => {
  const value = request.cookies.get(COOKIE)?.value;
  return value && APPROVAL_ID.test(value) ? value : null;
};

export async function GET(request: NextRequest) {
  const config = labApprovalConfig(request);
  const jobId = request.nextUrl.searchParams.get("jobId");
  if (jobId == null) return NextResponse.json({ enabled: config !== null }, { headers: noStore });
  if (!config) return fail("Collision-window analysis is disabled on this Dashboard.", 403);
  if (!APPROVAL_ID.test(jobId)) return fail("Invalid analysis job ID.", 400);
  const session = browserSession(request);
  if (!session) return fail("The original browser session is required.", 403);
  try {
    const record = JSON.parse(await readFile(path.join(journal(config.results), jobId + SUFFIX), "utf8"));
    if (record.version === "collision-window/v1" && record.jobId === jobId &&
        record.sessionSha256 === approvalSessionHash(session) &&
        Number.isSafeInteger(record.at) && record.at + APPROVAL_RETENTION_MS > Date.now()) {
      const { result, target, citation, resultSha256 } = record;
      if (createHash("sha256").update(JSON.stringify(result)).digest("hex") !== resultSha256) {
        return fail("Analysis result fingerprint could not be verified.", 503);
      }
      return NextResponse.json({ jobId, status: "complete", result, target, citation, resultSha256 }, { headers: noStore });
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return fail("Analysis result could not be read.", 503);
  }
  return fail("Analysis result is unavailable.", 404);
}

export async function POST(request: NextRequest) {
  const config = labApprovalConfig(request);
  if (!config) return fail("Collision-window analysis is disabled on this Dashboard.", 403);
  if (request.headers.get("origin") !== config.origin ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return fail("A same-origin confirmation is required.", 403);
  }
  const approvalCookie = request.cookies.get(COOKIE)?.value;
  if (!allowApprovalRequest("window", approvalCookie && APPROVAL_ID.test(approvalCookie) ? approvalCookie : null)) {
    return fail("Too many approval requests. Try again in a minute.", 429);
  }
  const body = await readApprovalRequest(request);
  if (!body || typeof body !== "object" || !["review", "confirm"].includes(body.stage) ||
      Object.keys(body).some((key) => !["stage", "state", "sourceRevision", "markerSeconds", "evidenceSha256", "token"].includes(key)) ||
      !Number.isSafeInteger(body.sourceRevision) || body.sourceRevision < 0 ||
      typeof body.markerSeconds !== "number" ||
      typeof body.evidenceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(body.evidenceSha256) ||
      (body.stage === "confirm" ? typeof body.token !== "string" : body.token !== undefined)) {
    return fail("Invalid collision-window request.", 400);
  }
  const { batchId, egoName, run } = body.state ?? {};
  if (typeof batchId !== "string" || !/^\d{1,16}$/.test(batchId) || !isResultEgo(egoName) ||
      typeof run !== "string" || !/^\d+_cluster(?:_s=-?\d+(?:\.\d+)?)?$/.test(run)) {
    return fail("Invalid collision-window context.", 400);
  }
  let state;
  try {
    state = validateAnalysisState(body.state, batchId, run, egoName);
  } catch {
    return fail("Invalid collision-window context.", 400);
  }
  const session = browserSession(request);
  if (body.stage === "confirm" && !session) return fail("Review the analysis in this browser first.", 403);
  const sessionId = session ?? randomUUID();
  const deadline = Date.now() + APPROVAL_COMMIT_BUDGET_MS;
  const runDir = readResultRunDirectory(config.results, batchId, egoName, run);
  const window = runDir && readCollisionWindow(runDir, state, body.markerSeconds);
  if (!window || window.target.evidenceSha256 !== body.evidenceSha256) {
    return fail("The selected trial, event or source changed. Request a new preview.", 409);
  }
  const { target, citation } = window;
  const binding = createHash("sha256").update(JSON.stringify([
    "local-collision-window/v1", sessionId, body.sourceRevision, target,
  ])).digest("hex");
  const grants = createApprovalGrants(config.secret, APPROVAL_TTL_MS);
  if (body.stage === "review") {
    const response = NextResponse.json({ token: grants.issue(binding), target, ttlMs: APPROVAL_TTL_MS }, { headers: noStore });
    response.cookies.set(COOKIE, sessionId, {
      httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/api/collision-window",
    });
    return response;
  }

  try {
    const { nonce, expires } = grants.verify(body.token, binding);
    const started = performance.now();
    const result = analyzeCollisionWindow(window.annotations, target);
    const serialized = JSON.stringify(result);
    if (Buffer.byteLength(serialized) > 128 * 1024) return fail("The analysis result exceeds the supported size.", 422);
    const resultSha256 = createHash("sha256").update(serialized).digest("hex");
    const directory = journal(config.results);
    await pruneApprovalJournal(directory, SUFFIX);
    const check = () => {
      if (expires <= Date.now()) throw new Error("Approval expired.");
      if (deadline <= Date.now()) throw new Error("Approval timed out.");
    };
    const published = await publishApprovalRecord(directory, nonce + SUFFIX, {
      version: "collision-window/v1", event: "analysis_completed", jobId: nonce, at: Date.now(),
      sessionSha256: approvalSessionHash(sessionId), sourceRevision: body.sourceRevision,
      target, citation, result, resultSha256, latencyMs: Math.round(performance.now() - started), modelCalls: 0,
    }, check);
    if (!published) return fail("Approval already used.", 409);
    return NextResponse.json({ jobId: nonce, status: "complete", target }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/approval (?:expired|context changed|signature|token)/i.test(message)) return fail(message, 409);
    if (message === "Approval timed out.") return fail("Approval timed out. Review the analysis again.", 503);
    return fail("Analysis audit storage is unavailable.", 503);
  }
}
