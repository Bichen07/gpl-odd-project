import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { isResultEgo } from "@/app/_shared/utils/analysisState";
import { readCollisionTrialIds, readScopedTrialIds } from "./store";
import { assessmentArchiveRuns, assessmentArchiveScope } from "../trial-assessment/archiveIdentity";
import { readSavedAssessment } from "../trial-assessment/savedAssessment";
import { readPublishedTrialView } from "../trial-assessment/selectedAnalysis";

export const runtime = "nodejs";

function projectRoot() {
  return path.resolve(process.cwd(), "../..");
}

export async function GET(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ message: "Use the Dashboard." }, { status: 403 });
  }
  const batchId = request.nextUrl.searchParams.get("batchId") ?? "";
  const egoName = request.nextUrl.searchParams.get("egoName") ?? "ITRI";
  const run = request.nextUrl.searchParams.get("run");
  if (!/^\d+$/.test(batchId) || !isResultEgo(egoName)) {
    return NextResponse.json({ message: "Select a batch." }, { status: 400 });
  }
  const repository = projectRoot();
  const ids = new Set(run ? [] : readCollisionTrialIds(repository, batchId, egoName));
  for (const archivedRun of run ? [run] : assessmentArchiveRuns(batchId)) {
    const archive = assessmentArchiveScope(repository, batchId, egoName, archivedRun);
    if (!archive) continue;
    const scope = { batch: batchId, ego: egoName, run: archivedRun, archive: archive.sha256, clustering: archive.clusteringSha256 };
    for (const trial of readScopedTrialIds(repository, scope)) {
      if (ids.has(trial) || !Object.hasOwn(archive.labels, trial)) continue;
      const identity = { ...scope, trial };
      // The YAML is the saved result. A clock correction can change its hash.
      if (readSavedAssessment(repository, identity) || readPublishedTrialView(repository, identity)?.liability_review) {
        ids.add(trial);
      }
    }
  }
  return NextResponse.json({
    batch_id: batchId,
    ego: egoName,
    trial_ids: [...ids].sort((a, b) => Number(a) - Number(b)),
  }, { headers: { "Cache-Control": "no-store" } });
}
