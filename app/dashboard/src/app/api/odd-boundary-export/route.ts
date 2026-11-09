import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { createHash, randomUUID } from "node:crypto";
import path from "path";
import { isResultEgo } from "@/app/_shared/utils/analysisState";
import { readClusteringSnapshot } from "../_lib/clusteringSnapshot";
import { readResultRunDirectory } from "../_lib/resultsBatchDir";
import {
  runArtifactPath,
  runOddSnapshotPath,
} from "@/app/api/_lib/runArtifactPaths";

/**
 * S2 — ODD boundary export.
 *
 * POST /api/odd-boundary-export
 *   Body: { batchId, egoName?, folder, kNN, kpi: {id, name}, clustersIncluded: string[],
 *           collision_boundary, cluster_boundary, all_trials? }
 *   Writes (all read-then-write only — no LLM call):
 *     - $RUN/odd_boundary_export.json            (latest — what report / S3 read)
 *     - $RUN/odd_boundary_export.kNN{k}.json     (dated snapshot, so re-exporting
 *       with a different kNN does not silently erase the previous one; useful
 *       for a kNN sensitivity check before trusting one value)
 *     - $RUN/odd_all_trials.json                 (if `all_trials` present — every
 *       trial's scenario params + KPI pass/fail + cluster label; input for S3
 *       CART training, which must see ALL trials, not just boundary ones)
 *
 * GET /api/odd-boundary-export?batchId=&egoName=&folder=
 *   Returns the cached export, or 404 if it has not been built yet.
 *   With sha256, returns the exact indexed bytes or 409 if the export changed.
 *
 * The kNN / distance computation itself happens client-side in the Filtering
 * panel (it reuses the exact same kd-tree the "On Collision/Cluster Boundary"
 * checkboxes use — see explore/lib/boundaryExport.ts). This route only
 * persists the result so report / S3 / S5 can read it from disk.
 */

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

function readRun(batchId: string, egoName: string, folder: string) {
  return readResultRunDirectory(path.join(findProjectRoot(process.cwd()), "results"), batchId, egoName, folder);
}

function checkRunIdentity(runDir: string, batchId: string, egoName: string) {
  const { manifest } = readClusteringSnapshot(runDir);
  return (!manifest || manifest.batch_id == null || String(manifest.batch_id) === batchId) &&
    (manifest?.ego_name === undefined || manifest.ego_name === egoName);
}

function writeExport(runDir: string, file: string, value: string) {
  const parent = path.dirname(file);
  fs.mkdirSync(parent, { recursive: true });
  if (fs.realpathSync(parent) !== parent || !parent.startsWith(runDir + path.sep)) {
    throw new Error("Unexpected export location.");
  }
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, value, { encoding: "utf-8", flag: "wx" });
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function validRunFolder(folder: string) {
  return /^[\w=.+-]+$/.test(folder) && folder !== "." && folder !== "..";
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const batchId = url.searchParams.get("batchId") ?? "";
  const folder = url.searchParams.get("folder") ?? "";
  const expectedHash = url.searchParams.get("sha256");
  if (expectedHash !== null && !/^[a-f0-9]{64}$/.test(expectedHash)) {
    return NextResponse.json({ error: "invalid_sha256" }, { status: 400 });
  }
  if (!/^\d+$/.test(batchId) || !validRunFolder(folder)) {
    return NextResponse.json(
      { error: "batchId (int) and folder required" },
      { status: 400 },
    );
  }
  const egoName = url.searchParams.get("egoName") ?? "ITRI";
  if (!isResultEgo(egoName)) return NextResponse.json({ error: "invalid_ego" }, { status: 400 });
  const runDir = readRun(batchId, egoName, folder);
  if (!runDir) return NextResponse.json({ error: "not_built" }, { status: 404 });
  const filePath = runArtifactPath(runDir, "oddBoundaryExport");
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: "not_built" }, { status: 404 });
  }
  try {
    if (fs.realpathSync(filePath) !== filePath) throw new Error("Unexpected export location.");
    const bytes = fs.readFileSync(filePath);
    if (expectedHash !== null && createHash("sha256").update(bytes).digest("hex") !== expectedHash) {
      return NextResponse.json({ error: "The native export changed since this comparison was built." }, { status: 409 });
    }
    const doc = JSON.parse(bytes.toString("utf8"));
    if (!checkRunIdentity(runDir, batchId, egoName) ||
        (doc.ego_name !== undefined && doc.ego_name !== egoName) ||
        (doc.batch_id !== undefined && String(doc.batch_id) !== batchId) ||
        (doc.folder !== undefined && doc.folder !== folder)) {
      return NextResponse.json({ error: "export_identity_mismatch" }, { status: 409 });
    }
    if (expectedHash !== null) {
      return new NextResponse(bytes.toString("utf8"), {
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    return NextResponse.json(doc);
  } catch {
    return NextResponse.json({ error: "corrupt_export" }, { status: 500 });
  }
}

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
  if (!/^\d+$/.test(batchId) || !validRunFolder(folder) || !isResultEgo(egoName)) {
    return NextResponse.json({ error: "Valid batchId, egoName and folder required" }, { status: 400 });
  }

  const runDir = readRun(batchId, egoName, folder);
  if (!runDir) {
    return NextResponse.json({ error: `Run directory not found for Ego ${egoName}: ${folder}` }, { status: 404 });
  }
  try {
    if (!checkRunIdentity(runDir, batchId, egoName)) throw new Error("Run identity mismatch");
  } catch {
    return NextResponse.json({ error: "Run identity or clustering snapshot could not be verified." }, { status: 409 });
  }

  const kNN = body.kNN == null ? null : Number(body.kNN);
  if (kNN != null && (!Number.isSafeInteger(kNN) || kNN < 1)) {
    return NextResponse.json({ error: "kNN must be a positive integer." }, { status: 400 });
  }
  const generatedAt = new Date().toISOString();

  const doc = {
    generated_at: generatedAt,
    batch_id: Number(batchId),
    ego_name: egoName,
    folder,
    kNN,
    kpi: body.kpi ?? null,
    clusters_included: body.clustersIncluded ?? [],
    n_trials_considered: body.nTrialsConsidered ?? null,
    n_trials_without_cluster_label: body.nTrialsWithoutClusterLabel ?? null,
    // Explore's kNN uses min-max normalized L2 over scenario parameters —
    // NOT the z-scored L2 used by compute_parameter_space_boundaries. Do not
    // compare param_dist here against parameter_space_pairs/*/pair.json.
    distance_note:
      "min-max normalized L2 over scenario parameters (same metric as Filtering UI); not comparable to parameter-space pair z-score distance",
    collision_boundary: body.collision_boundary ?? { boundary_trials: [], edges: [] },
    cluster_boundary: body.cluster_boundary ?? { boundary_trials: [], edges: [] },
  };

  const filePath = runArtifactPath(runDir, "oddBoundaryExport", {
    forWrite: true,
  });
  const snapshotPath =
    kNN != null
      ? runOddSnapshotPath(runDir, Number(kNN), { forWrite: true })
      : null;

  const allTrials = Array.isArray(body.all_trials) ? body.all_trials : null;
  const allTrialsPath = allTrials ? runArtifactPath(runDir, "oddAllTrials", { forWrite: true }) : null;
  try {
    if (allTrials && allTrialsPath) {
      writeExport(runDir, allTrialsPath, JSON.stringify({
        generated_at: generatedAt,
        batch_id: Number(batchId),
        ego_name: egoName,
        folder,
        n_trials: allTrials.length,
        trials: allTrials,
      }, null, 2));
    }
    const serialized = JSON.stringify(doc, null, 2);
    if (snapshotPath) writeExport(runDir, snapshotPath, serialized);
    writeExport(runDir, filePath, serialized);
  } catch (error) {
    return NextResponse.json({ error: `Failed to write boundary export: ${String(error)}` }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    path: filePath,
    snapshotPath,
    allTrialsPath,
    doc,
  });
}
