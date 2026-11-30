import fs from "fs";
import path from "path";
import { createHash, randomUUID } from "node:crypto";
import { isResultEgo } from "@/app/_shared/utils/analysisState";
import { resolveResultsBatchDir, resultsBatchDir } from "../_lib/resultsBatchDir";
import type { SelectedAnalysisIdentity } from "../trial-assessment/selectedAnalysis";

const INDEX_NAME = "index.json";
const SCHEMA = "collision-assessments/v1";

type IndexFile = {
  schema_version: string;
  batch_id: string;
  ego: string;
  assessed_trial_ids: string[];
};

function isTrialId(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,15}$/.test(value);
}

export function collisionAssessmentDir(projectRoot: string, batchId: string, egoName: string): string | null {
  if (!/^\d+$/.test(batchId) || !isResultEgo(egoName)) return null;
  return path.join(resolveResultsBatchDir(projectRoot, batchId, egoName), "collision-assessments");
}

function readIndex(file: string): IndexFile | null {
  try {
    const doc = JSON.parse(fs.readFileSync(file, "utf8")) as IndexFile;
    if (doc?.schema_version !== SCHEMA) return null;
    return {
      schema_version: SCHEMA,
      batch_id: String(doc.batch_id ?? ""),
      ego: String(doc.ego ?? ""),
      assessed_trial_ids: Array.isArray(doc.assessed_trial_ids) ? doc.assessed_trial_ids.filter(isTrialId) : [],
    };
  } catch {
    return null;
  }
}

function writeIndex(file: string, index: IndexFile) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(index, null, 2) + "\n");
}

function emptyIndex(batchId: string, egoName: string): IndexFile {
  return { schema_version: SCHEMA, batch_id: batchId, ego: egoName, assessed_trial_ids: [] };
}

/** A trial is assessed only after Liability attribution writes its report. */
export function readCollisionTrialIds(projectRoot: string, batchId: string, egoName: string): string[] {
  const dir = collisionAssessmentDir(projectRoot, batchId, egoName);
  if (!dir) return [];
  const ids = new Set<string>(readIndex(path.join(dir, INDEX_NAME))?.assessed_trial_ids ?? []);
  const trials = path.join(dir, "trials");
  if (fs.existsSync(trials)) {
    for (const name of fs.readdirSync(trials)) {
      const id = name.match(/^(\d{1,15})\.json$/)?.[1];
      if (id) ids.add(id);
    }
  }
  return [...ids].sort((a, b) => Number(a) - Number(b));
}

export function recordCollisionAssessment(projectRoot: string, batchId: string, egoName: string, trialId: string, report: unknown) {
  if (!isTrialId(trialId)) return false;
  const dir = collisionAssessmentDir(projectRoot, batchId, egoName);
  if (!dir) return false;
  const indexPath = path.join(dir, INDEX_NAME);
  const index = readIndex(indexPath) ?? emptyIndex(batchId, egoName);
  fs.mkdirSync(path.join(dir, "trials"), { recursive: true });
  fs.writeFileSync(path.join(dir, "trials", `${trialId}.json`), JSON.stringify(report, null, 2) + "\n");
  if (!index.assessed_trial_ids.includes(trialId)) {
    index.assessed_trial_ids.push(trialId);
    index.assessed_trial_ids.sort((a, b) => Number(a) - Number(b));
  }
  writeIndex(indexPath, index);
  return true;
}

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const validDigest = (value: string) => /^[a-f0-9]{64}$/.test(value);
export type ReportScope = SelectedAnalysisIdentity;

function scopedDirectory(projectRoot: string, { batch, ego, run, archive, clustering }: Omit<ReportScope, "trial">) {
  if (!/^\d+$/.test(batch) || !isResultEgo(ego) ||
      !/^\d+_cluster(?:_s=-?[\d.]+)?$/.test(run) || !validDigest(archive) || !validDigest(clustering)) {
    throw new Error("Invalid report scope");
  }
  return path.join(resultsBatchDir(projectRoot, batch, ego), "collision-assessments", "scoped",
    digest(JSON.stringify([batch, ego, run, archive, clustering])));
}

export function writeScopedReport(projectRoot: string, scope: ReportScope, analysisHash: string,
  kind: "assessment" | "share", report: unknown) {
  if (!isTrialId(scope.trial) || !validDigest(analysisHash)) throw new Error("Invalid report binding");
  const dir = scopedDirectory(projectRoot, scope);
  fs.mkdirSync(dir, { recursive: true });
  if (fs.realpathSync(dir) !== dir) throw new Error("Unexpected report directory");
  const payload = JSON.stringify({ schema_version: "collision-assessments/v2", scope, analysisHash, kind, report });
  const reportHash = digest(payload);
  const file = `${scope.trial}.${analysisHash}.${kind}.json`;
  const tmp = path.join(dir, `.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmp, JSON.stringify({ reportHash, payload }), { flag: "wx" });
    fs.renameSync(tmp, path.join(dir, file));
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return { path: path.relative(projectRoot, path.join(dir, file)), sha256: reportHash };
}

export function readScopedReport(projectRoot: string, scope: ReportScope, analysisHash: string,
  kind: "assessment" | "share") {
  if (!isTrialId(scope.trial) || !validDigest(analysisHash)) return null;
  try {
    const dir = scopedDirectory(projectRoot, scope);
    const target = path.join(dir, `${scope.trial}.${analysisHash}.${kind}.json`);
    if (fs.realpathSync(target) !== target || fs.statSync(target).size > 4 * 1024 * 1024) return null;
    const { payload, reportHash } = JSON.parse(fs.readFileSync(target, "utf8"));
    if (typeof payload !== "string" || digest(payload) !== reportHash) return null;
    const entry = JSON.parse(payload);
    if (entry.schema_version !== "collision-assessments/v2" || entry.analysisHash !== analysisHash ||
        entry.kind !== kind || !Object.entries(scope).every(([key, value]) => entry.scope?.[key] === value)) return null;
    return entry.report as unknown;
  } catch {
    return null;
  }
}

export function readScopedTrialIds(projectRoot: string, scope: Omit<ReportScope, "trial">) {
  const ids = new Set<string>();
  try {
    for (const name of fs.readdirSync(scopedDirectory(projectRoot, scope))) {
      const match = /^(\d{1,15})\.([a-f0-9]{64})\.assessment\.json$/.exec(name);
      if (match && readScopedReport(projectRoot, { ...scope, trial: match[1] }, match[2], "assessment")) ids.add(match[1]);
    }
  } catch { /* No stored reports for this scope. */ }
  return [...ids].sort((a, b) => Number(a) - Number(b));
}
