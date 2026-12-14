import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { findProjectRoot } from "../_lib/esminiTrajectory";
import { assessmentArchiveScope, recordingIndexes } from "../trial-assessment/archiveIdentity";
import { assessmentWorker } from "../trial-assessment/assessmentWorker";
import { bundledAvoidabilityTrials } from "@/app/replayer/avoidabilityScope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type WorkerResult = {
  status: "ok" | "unavailable" | "not_generated";
  message?: string;
  replay?: unknown;
  cached?: boolean;
  csv?: string;
};

const pending = new Map<string, Promise<WorkerResult>>();

async function handle(request: NextRequest, generate: boolean) {
  const query = request.nextUrl.searchParams;
  const batch = query.get("batch") ?? "";
  const ego = query.get("ego") ?? "";
  const trial = query.get("trial") ?? "";
  const choice = query.get("csv");
  const repository = findProjectRoot(process.cwd());
  if (!Object.hasOwn(recordingIndexes, batch) || ego !== "ITRI" || !/^\d{1,15}$/.test(trial)) {
    return NextResponse.json({ status: "unavailable", message: "Select a trial in a supported batch to open an avoidance replay." }, { status: 404 });
  }
  if (choice && !/^(original|brake|brake-vscc|advance|manual-[a-f0-9]{12})$/.test(choice)) {
    return NextResponse.json({ status: "unavailable", message: "Unknown trajectory download." }, { status: 400 });
  }
  const index = recordingIndexes[batch as keyof typeof recordingIndexes];
  const input = {
    batch, ego, trial, choice,
    savedTraffic: query.get("savedTraffic") === "1" && (generate || choice != null),
    mode: generate ? "generate" : choice ? "csv" : "load",
    index: path.join(repository, "data/paper_casestudies", index.file),
    indexSha256: index.sha256,
  };
  if (generate && query.get("manual") === "1") {
    let maneuver: unknown;
    try {
      maneuver = await request.json();
    } catch {
      return NextResponse.json({ status: "unavailable", message: "Enter a maneuver and start time." }, { status: 400 });
    }
    try {
      const result = await assessmentWorker("python3", ["app/analyzer/src/preview_avoidance_maneuver.py"],
        repository, { ...input, maneuver }, 45000, undefined, undefined, 4 * 1024 * 1024);
      return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    } catch {
      return NextResponse.json({ status: "unavailable", message: "The maneuver could not be evaluated." }, { status: 503 });
    }
  }
  const invoke = () => assessmentWorker("python3", ["app/analyzer/src/avoidability_cache.py"],
    repository, input, 45000, undefined, undefined, 4 * 1024 * 1024) as Promise<WorkerResult>;
  try {
    const key = JSON.stringify([batch, ego, trial, input.savedTraffic]);
    let job = generate ? pending.get(key) : undefined;
    if (!job) {
      job = invoke();
      if (generate) {
        pending.set(key, job);
        void job.finally(() => pending.delete(key)).catch(() => {});
      }
    }
    const result = await job;
    if (!generate && choice) {
      if (result.status !== "ok" || result.csv == null) return new Response(null, { status: 404 });
      return new Response(result.csv, { headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="trial-${trial}-${choice}.csv"`,
        "Cache-Control": "no-store",
      } });
    }
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "unavailable", message: "The generator could not read the local trial data or complete the search." }, { status: 503 });
  }
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  if (query.get("reference") === "vscc-100") {
    const repository = findProjectRoot(process.cwd());
    const edition = "車輛型式安全審驗管理辦法第十四條附表車輛安全檢測基準(1150626版)";
    try {
      const pdf = await readFile(path.join(repository, "documents", edition, "車輛安全檢測基準PDF",
        "附件100 小型汽車之緊急煞車輔助系統.pdf"));
      return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf" } });
    } catch {
      return NextResponse.redirect("https://www.vscc.org.tw/Home/Content/3505");
    }
  }
  if (query.get("list") === "1") {
    const batch = query.get("batch") ?? "";
    const ego = query.get("ego") ?? "";
    const run = query.get("run") ?? "";
    const repository = findProjectRoot(process.cwd());
    const scope = run ? assessmentArchiveScope(repository, batch, ego, run) : null;
    if (!Object.hasOwn(recordingIndexes, batch) || ego !== "ITRI" || (run && !scope)) {
      return NextResponse.json({ message: "Select a supported batch and Ego." }, { status: 404 });
    }
    try {
      const trialIds = await assessmentWorker("python3", ["app/analyzer/src/list_avoidability.py"],
        repository, { batch, ego, run }, 15000) as string[];
      const bundled = Object.hasOwn(bundledAvoidabilityTrials, batch) ? bundledAvoidabilityTrials[batch] : [];
      const resolved = [...new Set([...trialIds, ...bundled])].sort((a, b) => Number(a) - Number(b));
      return NextResponse.json({ trialIds: scope ? resolved.filter((id) => Object.hasOwn(scope.labels, id)) : resolved },
        { headers: { "Cache-Control": "no-store" } });
    } catch {
      return NextResponse.json({ message: "Could not load saved avoidance results." }, { status: 503 });
    }
  }
  return handle(request, false);
}

export function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  return handle(request, true);
}
