import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { isResultEgo } from "@/app/_shared/utils/analysisState";
import { readCollisionTrialIds, readScopedTrialIds } from "./store";
import { assessmentArchiveScope } from "../trial-assessment/archiveIdentity";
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
  const archive = run ? assessmentArchiveScope(repository, batchId, egoName, run) : null;
  const scope = archive && run ? { batch: batchId, ego: egoName, run, archive: archive.sha256, clustering: archive.clusteringSha256 } : null;
  const trialIds = archive && scope
    ? readScopedTrialIds(repository, scope)
      .filter((id) => {
        if (!Object.hasOwn(archive.labels, id)) return false;
        const identity = { ...scope, trial: id };
        // The YAML is the saved result. A later clock correction changes its hash
        // and must not drop an insufficient_evidence or assigned review.
        return Boolean(readSavedAssessment(repository, identity)
          || readPublishedTrialView(repository, identity)?.liability_review);
      })
    : run ? [] : readCollisionTrialIds(repository, batchId, egoName);
  return NextResponse.json({
    batch_id: batchId,
    ego: egoName,
    trial_ids: trialIds,
  }, { headers: { "Cache-Control": "no-store" } });
}
