import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import { createHash } from "node:crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { runArtifactPath } from "@/app/api/_lib/runArtifactPaths";
import { readResultRunDirectory, resultsBatchDirName } from "../_lib/resultsBatchDir";
import { isResultEgo, validateAnalysisState } from "@/app/_shared/utils/analysisState";
import { classifyGuidedQuestion, explainGuidedScope, requestedReplayerTime } from "@/app/_shared/utils/guidedQa";
import { requestedCollisionWindow, runPreviewTool, wantsEvidenceReport } from "./agentPreview";
import { wantsTrialEvidenceOverview, wantsTrialSensitivity, wantsTrialTimeline } from "./selectedEvidence";
import { ANALYSIS_MODELS, analysisProvider } from "@/app/_shared/utils/analysisModels";

/**
 * S5 (part 2) — ODD Q&A over one run's `odd_chat_briefing.json`.
 *
 * GET  /api/odd-chat?batchId=8&folder=6_cluster_s=0.6113
 *   Reads back the persisted conversation for this run from
 *   `odd_chat_log.jsonl` (one line per turn, appended by every previous POST
 *   — including turns asked from a plain terminal via
 *   `python -m llm_pipeline.cli odd-chat`). This is what lets the dashboard
 *   show prior history again after closing and reopening the browser tab —
 *   the history lives in the run folder, not in browser storage.
 *
 * POST /api/odd-chat
 *   body: { batchId, folder, question, model?, apiKey?, historyTurns? }
 *   Spawns scripts/run_odd_chat.sh (analyzer conda env) -> `llm_pipeline.cli
 *   odd-chat`, which (a) re-attaches the deterministic briefing JSON fresh on
 *   every turn, (b) sends only the last `historyTurns` dialog turns (default
 *   8) as short-term memory, (c) calls the LLM, and (d) appends the new turn
 *   to odd_chat_log.jsonl itself — so this route never has to manage
 *   conversation storage; the CLI/Python side is the single source of truth.
 *
 * The API key is ephemeral: injected into the spawned process env only and
 * never written to disk or echoed back in logs (same convention as
 * /api/cluster-analyze/run).
 */

export const dynamic = "force-dynamic";

const MAX_RUN_MS = 180 * 1000; // index call, then one optional file call
const DEFAULT_CONVERSATION_ID = "default";

type ChatLogEntry = {
  timestamp: string;
  guidedAnswer?: NonNullable<ReturnType<typeof explainGuidedScope>>;
  proposal?: ReturnType<typeof runPreviewTool>["proposal"];
  audit?: ReturnType<typeof runPreviewTool>["audit"];
  context?: ReturnType<typeof validateAnalysisState>;
  navigationTarget?: ReturnType<typeof runPreviewTool>["navigationTarget"];
  collisionWindowTarget?: ReturnType<typeof runPreviewTool>["collisionWindowTarget"];
  evidenceReportTarget?: ReturnType<typeof runPreviewTool>["evidenceReportTarget"];
  conversation_id?: string;
  question: string;
  answer: string;
  citations: string[];
  requested?: { need?: string; cluster?: number; folder?: string; trial_id?: string; clusters?: number[] } | null;
  asked?: string | null;
  sent?: string | null;
  model: string;
  dry_run: boolean;
  briefing_generated_at?: string | null;
};

type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
  turnCount: number;
  pinned: boolean;
};

function findProjectRoot(start: string): string {
  let current = start;
  for (let i = 0; i < 8; i += 1) {
    if (path.basename(current) === "gpl-odd-project") return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(start, "..", "..");
}

function resolveRunDir(batchId: string, folder: string, egoName: string): string | null {
  const projectRoot = findProjectRoot(process.cwd());
  return readResultRunDirectory(path.join(projectRoot, "results"), batchId, egoName, folder);
}

function readChatLog(runDir: string): ChatLogEntry[] {
  const p = runArtifactPath(runDir, "oddChatLog");
  if (!fs.existsSync(p)) return [];
  const lines = fs.readFileSync(p, "utf-8").split("\n").filter((l) => l.trim());
  const out: ChatLogEntry[] = [];
  for (const line of lines) {
    try {
      out.push(JSON.parse(line));
    } catch {
      /* skip malformed line */
    }
  }
  return out;
}

function entryConversationId(entry: ChatLogEntry): string {
  return entry.conversation_id?.trim() || DEFAULT_CONVERSATION_ID;
}

function exchangeValue(value: string | null | undefined): string {
  const text = (value ?? "").trim();
  if (!text || text.toLowerCase() === "null") return "null";
  const stripped = text
    .replace(/^(asked|sent|send)\s*:\s*/i, "")
    .replace(/^(asked|sent|send)\s+/i, "")
    .trim();
  return stripped || "null";
}

function presentTurn(entry: ChatLogEntry): ChatLogEntry {
  return {
    ...entry,
    asked: `asked: ${exchangeValue(entry.asked)}`,
    sent: `send: ${exchangeValue(entry.sent)}`,
    citations: entry.citations ?? [],
  };
}

function conversationTitle(question: string): string {
  const normalized = question.replace(/\s+/g, " ").trim();
  return normalized.length > 56 ? `${normalized.slice(0, 56)}…` : normalized || "New conversation";
}

function titlesPath(runDir: string): string {
  return path.join(path.dirname(runArtifactPath(runDir, "oddChatLog")), "odd_chat_titles.json");
}

function readTitles(runDir: string): Record<string, string> {
  const p = titlesPath(runDir);
  if (!fs.existsSync(p)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [id, title] of Object.entries(parsed)) {
      if (typeof title === "string" && title.trim()) out[id] = title.trim();
    }
    return out;
  } catch {
    return {};
  }
}

function writeTitle(runDir: string, conversationId: string, title: string): void {
  const p = titlesPath(runDir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const titles = readTitles(runDir);
  titles[conversationId] = title;
  fs.writeFileSync(p, JSON.stringify(titles, null, 2), "utf-8");
}

function pinsPath(runDir: string): string {
  return path.join(path.dirname(runArtifactPath(runDir, "oddChatLog")), "odd_chat_pins.json");
}

function readPins(runDir: string): string[] {
  const p = pinsPath(runDir);
  if (!fs.existsSync(p)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
  } catch {
    return [];
  }
}

function writePins(runDir: string, pins: string[]): void {
  const p = pinsPath(runDir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(pins, null, 2), "utf-8");
}

function setPinned(runDir: string, conversationId: string, pinned: boolean): void {
  const pins = readPins(runDir).filter((id) => id !== conversationId);
  if (pinned) pins.unshift(conversationId);
  writePins(runDir, pins);
}

function deleteConversation(runDir: string, conversationId: string): void {
  const logPath = runArtifactPath(runDir, "oddChatLog");
  if (fs.existsSync(logPath)) {
    const kept = readChatLog(runDir).filter((entry) => entryConversationId(entry) !== conversationId);
    fs.writeFileSync(
      logPath,
      kept.length ? `${kept.map((entry) => JSON.stringify(entry)).join("\n")}\n` : "",
      "utf-8",
    );
  }
  const titles = readTitles(runDir);
  delete titles[conversationId];
  fs.mkdirSync(path.dirname(titlesPath(runDir)), { recursive: true });
  fs.writeFileSync(titlesPath(runDir), JSON.stringify(titles, null, 2), "utf-8");
  writePins(
    runDir,
    readPins(runDir).filter((id) => id !== conversationId),
  );
}

function summarizeConversations(
  entries: ChatLogEntry[],
  titles: Record<string, string>,
  pins: string[],
): ConversationSummary[] {
  const pinned = new Set(pins);
  const summaries = new Map<string, ConversationSummary>();
  for (const entry of entries) {
    const id = entryConversationId(entry);
    const existing = summaries.get(id);
    if (existing) {
      existing.updatedAt = entry.timestamp;
      existing.turnCount += 1;
    } else {
      summaries.set(id, {
        id,
        title: titles[id] || conversationTitle(entry.question),
        updatedAt: entry.timestamp,
        turnCount: 1,
        pinned: pinned.has(id),
      });
    }
  }
  return [...summaries.values()].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

// GET — hydrate prior conversation (persisted in the run folder, not the browser).
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const batchId = url.searchParams.get("batchId") ?? "";
  const folder = url.searchParams.get("folder") ?? "";
  const egoName = url.searchParams.get("egoName") ?? "ITRI";
  if (!/^\d+$/.test(batchId) || !folder || !isResultEgo(egoName)) {
    return NextResponse.json({ error: "batchId (int) and folder required" }, { status: 400 });
  }
  const runDir = resolveRunDir(batchId, folder, egoName);
  if (!runDir) {
    return NextResponse.json({ error: `Run directory not found: ${folder}` }, { status: 404 });
  }


  const briefingPath = runArtifactPath(runDir, "oddBriefing");
  const briefingAvailable = fs.existsSync(briefingPath);
  let missing: string[] = [];
  if (briefingAvailable) {
    try {
      const doc = JSON.parse(fs.readFileSync(briefingPath, "utf-8"));
      missing = doc.missing ?? [];
    } catch {
      /* leave missing empty */
    }
  }

  const allHistory = readChatLog(runDir);
  const conversations = summarizeConversations(allHistory, readTitles(runDir), readPins(runDir));
  const requestedConversationId = url.searchParams.get("conversationId")?.trim();
  const newest = [...conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const selectedConversationId =
    requestedConversationId ||
    (url.searchParams.get("latest") === "1" ? newest?.id : conversations[0]?.id) ||
    DEFAULT_CONVERSATION_ID;
  const history = allHistory
    .filter((entry) => entryConversationId(entry) === selectedConversationId)
    .map(presentTurn);
  return NextResponse.json({
    briefingAvailable,
    missing,
    conversations,
    conversationId: selectedConversationId,
    history,
  });
}

function resolveChatTarget(body: Record<string, unknown>): {
  runDir: string;
  conversationId: string;
} | NextResponse {
  const batchId = String(body.batchId ?? "");
  const folder = String(body.folder ?? "");
  const egoName = body.egoName === undefined ? "ITRI" : body.egoName;
  const conversationId =
    typeof body.conversationId === "string" ? body.conversationId.trim() : "";
  if (!/^\d+$/.test(batchId) || !folder || !isResultEgo(egoName)) {
    return NextResponse.json({ error: "batchId (int) and folder required" }, { status: 400 });
  }
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(conversationId)) {
    return NextResponse.json({ error: "conversationId is invalid" }, { status: 400 });
  }
  const runDir = resolveRunDir(batchId, folder, egoName);
  if (!runDir) {
    return NextResponse.json({ error: `Run directory not found: ${folder}` }, { status: 404 });
  }
  return { runDir, conversationId };
}

// PATCH — rename or pin one conversation. The chat log stays append-only.
export async function PATCH(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const target = resolveChatTarget(body);
  if (target instanceof NextResponse) return target;
  const title = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim() : "";
  const hasPinned = typeof body.pinned === "boolean";
  if (!title && !hasPinned) {
    return NextResponse.json({ error: "title or pinned is required" }, { status: 400 });
  }
  if (title && title.length > 80) {
    return NextResponse.json({ error: "title must be 1–80 characters" }, { status: 400 });
  }
  if (title) writeTitle(target.runDir, target.conversationId, title);
  if (hasPinned) setPinned(target.runDir, target.conversationId, Boolean(body.pinned));
  return NextResponse.json({
    conversationId: target.conversationId,
    title: title || readTitles(target.runDir)[target.conversationId] || "",
    pinned: readPins(target.runDir).includes(target.conversationId),
  });
}

// DELETE — drop one conversation's turns, title, and pin.
export async function DELETE(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const target = resolveChatTarget(body);
  if (target instanceof NextResponse) return target;
  deleteConversation(target.runDir, target.conversationId);
  const conversations = summarizeConversations(
    readChatLog(target.runDir),
    readTitles(target.runDir),
    readPins(target.runDir),
  );
  return NextResponse.json({ conversationId: target.conversationId, conversations });
}

// POST — ask one grounded question; the CLI appends it to the persisted log itself.
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const batchId = String(body.batchId ?? "");
  const folder = String(body.folder ?? "");
  const egoName = body.egoName === undefined ? "ITRI" : body.egoName;
  const question = typeof body.question === "string" ? body.question.trim() : "";
  const requestedConversationId =
    typeof body.conversationId === "string" ? body.conversationId.trim() : DEFAULT_CONVERSATION_ID;
  const conversationId = /^[A-Za-z0-9_-]{1,100}$/.test(requestedConversationId)
    ? requestedConversationId
    : DEFAULT_CONVERSATION_ID;
  const model = typeof body.model === "string" && body.model ? body.model : "gpt-6-luna";
  const apiKey = typeof body.apiKey === "string" ? body.apiKey : "";
  const historyTurns = typeof body.historyTurns === "number" ? body.historyTurns : 8;

  if (!/^\d+$/.test(batchId) || !folder || !isResultEgo(egoName)) {
    return NextResponse.json({ error: "batchId (int) and folder required" }, { status: 400 });
  }
  if (!question) {
    return NextResponse.json({ error: "question is required" }, { status: 400 });
  }
  let analysisState: { state: ReturnType<typeof validateAnalysisState>; sha256: string } | undefined;
  if (body.guided === true && body.analysisState === undefined) {
    return NextResponse.json({ error: "Guided Q&A requires Dashboard context." }, { status: 400 });
  }
  if (body.analysisState !== undefined) {
    try {
      const state = validateAnalysisState(body.analysisState, batchId, folder, egoName);
      analysisState = { state, sha256: createHash("sha256").update(JSON.stringify(state)).digest("hex") };
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid Dashboard context." }, { status: 400 });
    }
  }

  const projectRoot = findProjectRoot(process.cwd());
  const runDir = resolveRunDir(batchId, folder, egoName);
  if (!runDir) {
    return NextResponse.json({ error: `Run directory not found: ${folder}` }, { status: 404 });
  }
  const guided = body.guided === true && analysisState != null;
  if (guided && analysisState) {
    const context = analysisState.state;
    const saveLocal = (result: Pick<ChatLogEntry, "guidedAnswer" | "proposal" | "audit" | "navigationTarget" | "evidenceReportTarget" | "collisionWindowTarget"> & {
      guidedAnswer: NonNullable<ChatLogEntry["guidedAnswer"]>;
    }) => {
      const logPath = runArtifactPath(runDir, "oddChatLog");
      const entry: ChatLogEntry = {
        timestamp: new Date().toISOString(), conversation_id: conversationId, question,
        answer: result.guidedAnswer.answer, citations: result.guidedAnswer.citations.map(({ label }) => label),
        model: "local", dry_run: false, context, ...result,
      };
      try {
        fs.mkdirSync(path.dirname(logPath), { recursive: true });
        fs.appendFileSync(logPath, JSON.stringify(entry) + "\n", "utf8");
      } catch {
        return NextResponse.json({ error: "Could not save the conversation. Your question can be retried." }, { status: 500 });
      }
      return NextResponse.json({ ...result, analysisState, local: true });
    };
    const scope = classifyGuidedQuestion(question, body.scope);
    const tool = scope !== "unsupported" && requestedCollisionWindow(question) != null ? "propose_collision_window" :
      scope === "analysis_request" && wantsEvidenceReport(question) ? "propose_evidence_report" :
      scope === "interface_method" ? "describe_current_view" :
      scope === "analysis_request" ? (requestedReplayerTime(question) == null ? "propose_analysis" : "propose_navigation") :
      scope === "data_grounded" && /^summari[sz]e (?:the )?selected trials[.!]?$/i.test(question) ? "summarize_selection" :
      scope === "data_grounded" && /^list (?:the )?run artifacts[.!]?$/i.test(question) ? "search_run_artifacts" :
      scope === "data_grounded" && (wantsTrialEvidenceOverview(question) || wantsTrialSensitivity(question) || wantsTrialTimeline(question) ||
        /selected (?:trial|actor|vehicle)|playhead|doing here|at this time|目前|選取|這台車/i.test(question))
        ? "get_trial_evidence" : null;
    if (tool) {
      const preview = runPreviewTool({ tool }, runDir, analysisState.state, question);
      return saveLocal(preview);
    }
    const local = explainGuidedScope(scope, question);
    if (local) return saveLocal({ guidedAnswer: local });
  }
  const provider = analysisProvider(model);
  if (!ANALYSIS_MODELS.some(({ id }) => id === model)) {
    return NextResponse.json({ error: "Choose an available model in Model setup." }, { status: 400 });
  }
  if (!apiKey.trim()) {
    return NextResponse.json({ error: `Enter a ${provider} API key for ${model}.`, requiresApiKey: true }, { status: 400 });
  }
  if ((provider === "Google" && /^sk-/.test(apiKey.trim())) ||
      (provider === "OpenAI" && /^AIza/.test(apiKey.trim()))) {
    return NextResponse.json({
      error: `This key appears to be for a different provider. Choose a ${provider} key for ${model}, or change the model.`,
      requiresApiKey: true,
    }, { status: 400 });
  }
  if (!fs.existsSync(runArtifactPath(runDir, "oddBriefing"))) {
    return NextResponse.json(
      {
        error:
          "odd_chat_briefing.json not found for this run. Build it first: " +
          "python -m llm_pipeline.cli odd-briefing --run-dir results/" +
          resultsBatchDirName(batchId, egoName) +
          "/" +
          folder +
          " (needs S2 odd-export first for the boundary section).",
      },
      { status: 400 },
    );
  }

  // Reconstruct the last N dialog turns (role/content) from the persisted
  // log so the LLM has short-term memory, matching odd_chat.py's own
  // `history` contract — the briefing itself is re-attached fresh by the
  // CLI every turn so old hallucinations can't silently "stick".
  const priorTurns = readChatLog(runDir).filter(
    (entry) => entryConversationId(entry) === conversationId,
  );
  const asMessages: Array<{ role: string; content: string }> = [];
  for (const t of priorTurns.slice(-historyTurns)) {
    asMessages.push({ role: "user", content: t.question });
    asMessages.push({ role: "assistant", content: t.answer });
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gpl-odd-chat-"));
  const historyPath = path.join(tmpDir, "history.json");
  fs.writeFileSync(historyPath, JSON.stringify(asMessages), "utf-8");
  const attachment = body.attachment;
  let attachmentPath: string | null = null;
  if (attachment && typeof attachment === "object") {
    attachmentPath = path.join(tmpDir, "attachment.json");
    fs.writeFileSync(attachmentPath, JSON.stringify(attachment), "utf-8");
  }

  const args = [
    path.join(projectRoot, "scripts", "run_odd_chat.sh"),
    "--run-dir",
    runDir,
    "--question",
    question,
    "--conversation-id",
    conversationId,
    "--model",
    model,
    "--history-json",
    historyPath,
    "--temperature",
    "0.1",
  ];
  if (attachmentPath) args.push("--attachment-json", attachmentPath);
  if (analysisState) {
    const statePath = path.join(tmpDir, "analysis-state.json");
    fs.writeFileSync(statePath, JSON.stringify(analysisState.state), "utf-8");
    args.push("--analysis-state-json", statePath);
  }

  const env: NodeJS.ProcessEnv = { ...process.env, PYTHONUNBUFFERED: "1" };
  delete env.OPENAI_API_KEY;
  delete env.GOOGLE_API_KEY;
  env[provider === "OpenAI" ? "OPENAI_API_KEY" : "GOOGLE_API_KEY"] = apiKey.trim();

  return new Promise<NextResponse>((resolve) => {
    const child = spawn("bash", args, { cwd: projectRoot, env });
    let stdout = "";
    let stderr = "";

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, MAX_RUN_MS);

    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        /* best effort cleanup */
      }
      if (code !== 0) {
        const detail = /(?:401|UNAUTHENTICATED|API_KEY_INVALID|invalid.api.key)/i.test(stderr)
          ? "Check the API key and its permissions."
          : /(?:429|RESOURCE_EXHAUSTED|insufficient_quota)/i.test(stderr)
            ? "Check the provider's quota, billing, or rate limit."
            : "Check access to the selected model and try again.";
        resolve(
          NextResponse.json(
            { error: `${provider} Q&A failed for ${model}. ${detail}` },
            { status: 500 },
          ),
        );
        return;
      }
      // cli.py prints the JSON result as the last stdout line (json.dumps(..., indent=2)).
      try {
        const jsonStart = stdout.indexOf("{");
        const parsed = JSON.parse(stdout.slice(jsonStart));
        const citations = Array.isArray(parsed.citations)
          ? parsed.citations.filter((value: unknown) => typeof value === "string").slice(0, 6)
              .map((label: string) => ({ label })) : [];
        resolve(NextResponse.json({
          ...parsed, ...(analysisState ? { analysisState } : {}),
          ...(guided ? { guidedAnswer: {
            scope: "data_grounded", answer: "", citations,
            limitations: ["Model explanation grounded in retrieved artifacts. Missing evidence remains unknown."],
            suggestions: ["What evidence is available for the selected trial?"],
          } } : {}),
        }));
      } catch {
        resolve(
          NextResponse.json(
            { error: "Could not parse odd-chat output", stdout: stdout.slice(-4000) },
            { status: 500 },
          ),
        );
      }
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      resolve(NextResponse.json({ error: `spawn error: ${String(err)}` }, { status: 500 }));
    });
  });
}
