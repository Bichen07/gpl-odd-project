import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { isResultEgo, validateAnalysisState } from "@/app/_shared/utils/analysisState";
import {
  APPROVAL_COMMIT_BUDGET_MS, APPROVAL_ID, APPROVAL_TTL_MS, approvalSessionHash, createApprovalGrants,
  allowApprovalRequest, labApprovalConfig, pruneApprovalJournal, publishApprovalRecord, readApprovalRequest,
} from "../_lib/labApproval";
import { readResultRunDirectory } from "../_lib/resultsBatchDir";
import { buildEvidenceReport } from "../odd-chat/evidenceReport";

export const dynamic = "force-dynamic";
const COOKIE = "gpl_evidence_report_session";
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  return NextResponse.json({ enabled: labApprovalConfig(request) !== null }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: noStore });
  const config = labApprovalConfig(request);
  if (!config) return fail("Evidence report confirmation is disabled on this Dashboard.", 403);
  if (request.headers.get("origin") !== config.origin ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return fail("A same-origin confirmation is required.", 403);
  }
  const approvalCookie = request.cookies.get(COOKIE)?.value;
  if (!allowApprovalRequest("report", approvalCookie && APPROVAL_ID.test(approvalCookie) ? approvalCookie : null)) {
    return fail("Too many approval requests. Try again in a minute.", 429);
  }
  const body = await readApprovalRequest(request);
  if (!body || typeof body !== "object" || !["review", "confirm"].includes(body.stage) ||
      Object.keys(body).some((key) => !["stage", "state", "sourceRevision", "reportSha256", "token"].includes(key)) ||
      !Number.isSafeInteger(body.sourceRevision) || body.sourceRevision < 0 ||
      typeof body.reportSha256 !== "string" || !/^[a-f0-9]{64}$/.test(body.reportSha256) ||
      (body.stage === "confirm" ? typeof body.token !== "string" : body.token !== undefined)) {
    return fail("Invalid evidence report request.", 400);
  }
  const { batchId, egoName, run } = body.state ?? {};
  if (typeof batchId !== "string" || !/^\d{1,16}$/.test(batchId) || !isResultEgo(egoName) ||
      typeof run !== "string" || !/^\d+_cluster(?:_s=-?\d+(?:\.\d+)?)?$/.test(run)) {
    return fail("Invalid evidence report context.", 400);
  }
  let state;
  try {
    state = validateAnalysisState(body.state, batchId, run, egoName);
  } catch {
    return fail("Invalid evidence report context.", 400);
  }
  const cookie = request.cookies.get(COOKIE)?.value;
  const sessionId = cookie && APPROVAL_ID.test(cookie) ? cookie : null;
  if (body.stage === "confirm" && !sessionId) return fail("Review the report in this browser first.", 403);
  const currentSession = sessionId ?? randomUUID();
  const deadline = Date.now() + APPROVAL_COMMIT_BUDGET_MS;
  const runDir = readResultRunDirectory(config.results, batchId, egoName, run);
  const report = runDir && buildEvidenceReport(runDir, state);
  if (!report || report.target.reportSha256 !== body.reportSha256) {
    return fail("The selected trials or their evidence changed. Request a new preview.", 409);
  }

  const binding = createHash("sha256").update(JSON.stringify([
    "local-evidence-report/v1", currentSession, body.sourceRevision, report.target,
  ])).digest("hex");
  const grants = createApprovalGrants(config.secret, APPROVAL_TTL_MS);
  if (body.stage === "review") {
    const response = NextResponse.json({
      token: grants.issue(binding), target: report.target, ttlMs: APPROVAL_TTL_MS,
    }, { headers: noStore });
    response.cookies.set(COOKIE, currentSession, {
      httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/api/evidence-report",
    });
    return response;
  }
  try {
    const { nonce, expires } = grants.verify(body.token, binding);
    const directory = process.env.GPL_EVIDENCE_REPORT_JOURNAL || path.join(config.results, ".agent-audit", "evidence-report");
    await pruneApprovalJournal(directory, ".report.json");
    const check = () => {
      if (expires <= Date.now()) throw new Error("Approval expired.");
      if (deadline <= Date.now()) throw new Error("Approval timed out.");
    };
    const published = await publishApprovalRecord(directory, `${nonce}.report.json`, {
      version: "evidence-report/v1", event: "report_download_authorized", approvalId: nonce,
      at: Date.now(), sessionSha256: approvalSessionHash(currentSession), sourceRevision: body.sourceRevision,
      target: report.target, artifactHashes: report.artifactHashes, modelCalls: 0,
    }, check);
    if (!published) return fail("Approval already used.", 409);
    if (expires <= Date.now()) throw new Error("Approval expired.");
    return NextResponse.json({
      markdown: report.markdown, target: report.target, filename: `batch-${batchId}-${egoName}-evidence-${nonce}.md`,
    }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/approval (?:expired|context changed|signature|token)/i.test(message)) return fail(message, 409);
    if (message === "Approval timed out.") return fail("Approval timed out. Review the report again.", 503);
    return fail("Report audit storage is unavailable.", 503);
  }
}
