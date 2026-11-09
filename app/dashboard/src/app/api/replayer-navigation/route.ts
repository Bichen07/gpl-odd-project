import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { readResultRunDirectory } from "../_lib/resultsBatchDir";
import { isResultEgo, validateAnalysisState } from "@/app/_shared/utils/analysisState";
import { APPROVAL_ID as UUID, APPROVAL_TTL_MS as TTL_MS, APPROVAL_RETENTION_MS as RETENTION_MS, APPROVAL_COMMIT_BUDGET_MS, allowApprovalRequest, labApprovalConfig, readApprovalRequest } from "../_lib/labApproval";
import { createReplayerApprovalPolicy } from "../_lib/replayerApproval";
import { resolveNavigationMarker } from "../odd-chat/agentPreview";

export const dynamic = "force-dynamic";

const COOKIE = "gpl_replayer_session";



function settings(request: NextRequest) {
  const config = labApprovalConfig(request);
  if (!config) return null;
  const journalDir = process.env.GPL_REPLAYER_APPROVAL_JOURNAL || path.join(config.results, ".agent-audit", "replayer");
  return { ...config, journalDir };
}

export async function GET(request: NextRequest) {
  return NextResponse.json({ enabled: settings(request) !== null }, { headers: { "Cache-Control": "no-store" } });
}

async function pruneJournal(journal: string) {
  let entries;
  try {
    entries = await readdir(journal, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  const cutoff = Date.now() - RETENTION_MS;
  for (const entry of entries) {
    const observed = entry.name.endsWith(".observed.json");
    const suffix = observed ? ".observed.json" : ".json";
    if (!entry.isFile() || !entry.name.endsWith(suffix) || !UUID.test(entry.name.slice(0, -suffix.length))) continue;
    const file = path.join(journal, entry.name);
    try {
      if ((await stat(file)).mtimeMs > cutoff) continue;
      let record;
      try {
        record = JSON.parse(await readFile(file, "utf8"));
      } catch (error) {
        if (error instanceof SyntaxError) continue;
        throw error;
      }
      if (record?.version === "replayer-approval/v1" &&
          record.event === (observed ? "browser_seek_observed" : "approval_consumed") &&
          `${record.nonce}${suffix}` === entry.name && Number.isSafeInteger(record.at) && record.at <= cutoff) {
        await unlink(file);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

export async function POST(request: NextRequest) {
  const config = settings(request);
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!config) return fail("Replayer navigation is disabled on this Dashboard.", 403);
  if (request.headers.get("origin") !== config.origin ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return fail("A same-origin confirmation is required.", 403);
  }

  const cookie = request.cookies.get(COOKIE)?.value;
  if (!allowApprovalRequest("jump", cookie && UUID.test(cookie) ? cookie : null)) {
    return fail("Too many approval requests. Try again in a minute.", 429);
  }
  const body = await readApprovalRequest(request);
  if (body?.stage === "observe") {
    if (Object.keys(body).length !== 4 || typeof body.approvalId !== "string" || !UUID.test(body.approvalId) ||
        !Number.isSafeInteger(body.sourceRevision) || body.sourceRevision < 0 ||
        typeof body.seconds !== "number" || !Number.isFinite(body.seconds) || body.seconds < 0) {
      return fail("Invalid Replayer observation.", 400);
    }
    const session = request.cookies.get(COOKIE)?.value;
    if (!session || !UUID.test(session)) return fail("The original browser session is required.", 403);
    try {
      const policy = createReplayerApprovalPolicy({ secret: config.secret, journalDir: config.journalDir, ttlMs: TTL_MS });
      await policy.acknowledge(body.approvalId, session, String(body.sourceRevision), body.seconds);
      return NextResponse.json({ observed: true }, { headers: { "Cache-Control": "no-store" } });
    } catch {
      return fail("Could not link the observation to the current approval.", 409);
    }
  }
  const allowed = ["stage", "state", "sourceRevision", "seconds", "trialId", "evidenceSha256", "token"];
  if (!body || typeof body !== "object" || Object.keys(body).some((key) => !allowed.includes(key)) ||
      !["review", "confirm"].includes(body.stage) ||
      !Number.isSafeInteger(body.sourceRevision) || body.sourceRevision < 0 ||
      typeof body.seconds !== "number" || !Number.isFinite(body.seconds) || body.seconds < 0 ||
      typeof body.trialId !== "string" || !/^\d{1,16}$/.test(body.trialId) ||
      typeof body.evidenceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(body.evidenceSha256) ||
      (body.stage === "confirm" ? typeof body.token !== "string" : body.token !== undefined)) {
    return fail("Invalid Replayer navigation request.", 400);
  }
  const { batchId, run, egoName = "ITRI" } = body.state ?? {};
  if (!isResultEgo(egoName) || typeof batchId !== "string" || !/^\d{1,16}$/.test(batchId) ||
      typeof run !== "string" || !/^\d+_cluster(?:_s=-?\d+(?:\.\d+)?)?$/.test(run)) {
    return fail("Invalid batch or run.", 400);
  }

  let state;
  try {
    state = validateAnalysisState(body.state, batchId, run, egoName);
  } catch {
    return fail("Invalid Dashboard context.", 400);
  }
  if (state.replayer.seconds == null) return fail("Load the Replayer before reviewing a jump.", 409);
  const runDir = readResultRunDirectory(config.results, batchId, egoName, run);
  const marker = runDir ? resolveNavigationMarker(runDir, state, body.seconds) : null;
  if (!marker || marker.target.trialId !== body.trialId || marker.target.evidenceSha256 !== body.evidenceSha256) {
    return fail("The verified marker or active selection changed. Request a new preview.", 409);
  }

  const existing = request.cookies.get(COOKIE)?.value;
  const sessionId = existing && UUID.test(existing) ? existing : null;
  if (body.stage === "confirm" && !sessionId) return fail("Review the marker in this browser first.", 403);
  const currentSession = sessionId ?? randomUUID();
  const { evidenceSha256, ...target } = marker.target;
  const binding = {
    sessionId: currentSession, saveRevision: String(body.sourceRevision), evidenceSha256, target,
    stateSha256: createHash("sha256").update(JSON.stringify(state)).digest("hex"),
  };
  try {
    const policy = createReplayerApprovalPolicy({ secret: config.secret, journalDir: config.journalDir, ttlMs: TTL_MS });
    if (body.stage === "review") {
      const response = NextResponse.json({ token: policy.issue(binding), target, ttlMs: TTL_MS },
        { headers: { "Cache-Control": "no-store" } });
      response.cookies.set(COOKIE, currentSession, {
        httpOnly: true, sameSite: "strict", path: "/api/replayer-navigation", secure: request.nextUrl.protocol === "https:",
      });
      return response;
    }
    const deadline = Date.now() + APPROVAL_COMMIT_BUDGET_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const confirmation = (async () => {
        await pruneJournal(config.journalDir);
        if (Date.now() >= deadline) throw new Error("Approval timed out.");
        return policy.consume(body.token, binding, () => {
          if (Date.now() >= deadline) throw new Error("Approval timed out.");
        });
      })();
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Approval timed out.")), APPROVAL_COMMIT_BUDGET_MS);
      });
      const result = await Promise.race([confirmation, timeout]);
      if (Date.now() >= deadline) throw new Error("Approval timed out.");
      return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/expired|already used|context changed|signature|invalid approval token/i.test(message)) {
      return fail(message, 409);
    }
    if (message === "Approval timed out.") return fail("Approval timed out. Review the jump again.", 503);
    return fail("Approval storage is unavailable. The Replayer was not changed.", 503);
  }
}
