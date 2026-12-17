import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { isResultEgo } from "@/app/_shared/utils/analysisState";
import { readResultRunDirectory } from "../_lib/resultsBatchDir";

export const runtime = "nodejs";

const CLUSTER = /^(?:cluster\d+|noise)$/;
const TRIAL_DIR = /^trial(\d{1,15})(?:_medoid)?$/;
const ANALYSIS_FILE = /^trial(\d{1,15})(?:_medoid)?_analysis\.yaml$/;

function projectRoot() {
  return path.resolve(process.cwd(), "../..");
}

export function listSingleTrialAnalysisIds(runDir: string): string[] {
  const ids = new Set<string>();
  let clusters: fs.Dirent[];
  try {
    clusters = fs.readdirSync(runDir, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const cluster of clusters) {
    if (!cluster.isDirectory() || !CLUSTER.test(cluster.name)) continue;
    let trials: fs.Dirent[];
    try {
      trials = fs.readdirSync(path.join(runDir, cluster.name), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const trial of trials) {
      const folder = TRIAL_DIR.exec(trial.name);
      if (!trial.isDirectory() || !folder) continue;
      let files: string[];
      try {
        files = fs.readdirSync(path.join(runDir, cluster.name, trial.name, "output"));
      } catch {
        continue;
      }
      for (const name of files) {
        const match = ANALYSIS_FILE.exec(name);
        if (match) ids.add(match[1]);
        else if (name === "medoid_analysis.yaml") ids.add(folder[1]);
      }
    }
  }
  return [...ids].sort((a, b) => Number(a) - Number(b));
}

export async function GET(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ message: "Use the Dashboard." }, { status: 403 });
  }
  const batchId = request.nextUrl.searchParams.get("batchId") ?? "";
  const egoName = request.nextUrl.searchParams.get("egoName") ?? "";
  const run = request.nextUrl.searchParams.get("run") ?? "";
  if (!/^\d+$/.test(batchId) || !isResultEgo(egoName) || !run) {
    return NextResponse.json({ message: "Select a clustering." }, { status: 400 });
  }
  const runDir = readResultRunDirectory(path.join(projectRoot(), "results"), batchId, egoName, run);
  return NextResponse.json({
    batch_id: batchId,
    ego: egoName,
    run,
    trial_ids: runDir ? listSingleTrialAnalysisIds(runDir) : [],
  }, { headers: { "Cache-Control": "no-store" } });
}
