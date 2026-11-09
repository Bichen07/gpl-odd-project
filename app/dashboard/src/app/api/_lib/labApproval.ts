import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { link, mkdir, open, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";

export const APPROVAL_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const APPROVAL_TTL_MS = 60_000;
export const APPROVAL_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const APPROVAL_COMMIT_BUDGET_MS = 5_000;
export const approvalSessionHash = (session: string) => createHash("sha256").update(session).digest("hex");

const MAX_BODY_BYTES = 16 * 1024;
const MAX_REQUESTS_PER_MINUTE = 24;
const approvalRequests = new Map<string, { count: number; until: number }>();

export async function readApprovalRequest(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(Buffer.concat(chunks).toString("utf8"));
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
}

export function allowApprovalRequest(action: string, sessionId: string | null, now = Date.now()) {
  for (const [key, entry] of approvalRequests) {
    if (entry.until <= now) approvalRequests.delete(key);
  }
  const key = `${action}:${sessionId ?? "new-session"}`;
  const entry = approvalRequests.get(key);
  if (entry) {
    if (entry.count >= MAX_REQUESTS_PER_MINUTE) return false;
    entry.count++;
    return true;
  }
  if (approvalRequests.size >= 1024) return false;
  approvalRequests.set(key, { count: 1, until: now + 60_000 });
  return true;
}

export function labApprovalConfig(request: NextRequest) {
  const secret = Buffer.from(process.env.GPL_REPLAYER_APPROVAL_SECRET ?? "");
  const host = request.headers.get("host") ?? "";
  if (process.env.GPL_REPLAYER_APPROVAL_ENABLED !== "1" || secret.byteLength < 32 ||
      !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(host)) return null;
  return { results: path.resolve(process.cwd(), "../../results"), secret, origin: `${request.nextUrl.protocol}//${host}` };
}

export function createApprovalGrants(secret: Uint8Array, ttlMs: number, now = Date.now) {
  const sign = (payload: string) => createHmac("sha256", secret).update(payload).digest();
  return {
    issue(binding: string) {
      const payload = Buffer.from(JSON.stringify({ nonce: randomUUID(), expires: now() + ttlMs, binding })).toString("base64url");
      return `${payload}.${sign(payload).toString("base64url")}`;
    },
    verify(token: string, expectedBinding: string) {
      if (!/^[\w-]{1,512}\.[\w-]{43}$/.test(token)) throw new Error("Invalid approval token.");
      const [payload, signature] = token.split(".");
      const received = Buffer.from(signature, "base64url");
      const expected = sign(payload);
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
        throw new Error("Invalid approval signature.");
      }
      const { nonce, expires, binding } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      if (!APPROVAL_ID.test(nonce) || !Number.isSafeInteger(expires) || expires <= now()) {
        throw new Error("Approval expired.");
      }
      if (binding !== expectedBinding) throw new Error("Approval context changed.");
      return { nonce, expires };
    },
  };
}

export async function publishApprovalRecord(journalDir: string, name: string, record: object, check: () => void) {
  await mkdir(journalDir, { recursive: true, mode: 0o700 });
  const pending = path.join(journalDir, `.${randomUUID()}.tmp`);
  const file = await open(pending, "wx", 0o600);
  try {
    try {
      await file.writeFile(JSON.stringify(record) + "\n");
      await file.sync();
    } finally {
      await file.close();
    }
    check();
    // The completed record is also the one-use marker.
    try {
      await link(pending, path.join(journalDir, name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    }
    const directory = await open(journalDir, "r");
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
    return true;
  } finally {
    await unlink(pending).catch(() => {});
  }
}

export async function pruneApprovalJournal(directory: string, suffix: string) {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const cutoff = Date.now() - APPROVAL_RETENTION_MS;
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(suffix) || !APPROVAL_ID.test(entry.name.slice(0, -suffix.length))) continue;
    const file = path.join(directory, entry.name);
    try {
      if ((await stat(file)).mtimeMs <= cutoff) await unlink(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}
