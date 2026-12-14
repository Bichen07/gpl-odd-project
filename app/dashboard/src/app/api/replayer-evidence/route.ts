import { indexedMedoidAnnotations, medoidPackDir, trialPackDir } from "../_lib/clusterPaths";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { readFile, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { parse } from "yaml";
import { readResultRunDirectory } from "../_lib/resultsBatchDir";
import { ClusteringSnapshotError, readClusteringSnapshot } from "../_lib/clusteringSnapshot";
import { readConditionalTrialEvidence, readSupportingTrialEvidence } from "../_lib/trialEvidenceFiles";
import { assessmentWorker } from "../trial-assessment/assessmentWorker";

export const dynamic = "force-dynamic";
const files = {
  annotations: "action_annotations.yaml",
  action: "action.yaml",
  capability: "capability.yaml",
  visibility: "visibility.yaml",
  conditional: "conditional_analysis.index.json",
  context: "context_medoid.md",
} as const;

async function readBoundaryAction(runDir: string, cluster: string, trial: string) {
  for (const collection of ["parameter_space_pairs", "trajectory_projection_pairs"]) {
    const directory = path.join(runDir, collection);
    const names = await readdir(directory).catch(() => []);
    for (const name of names) {
      if (!/^c\d+-c\d+$/.test(name) || !name.split("-").includes(`c${cluster}`)) continue;
      const pairDir = path.join(directory, name);
      try {
        const pair = JSON.parse(await readFile(path.join(pairDir, "pair.json"), "utf8"));
        const side = [pair.left, pair.right].find((entry) => entry &&
          String(entry.cluster) === cluster && String(entry.payload_trial_id) === trial);
        if (typeof side?.dir !== "string" || !new RegExp(`^c${cluster}_trial_\\d+$`).test(side.dir)) continue;
        const file = await realpath(path.join(pairDir, side.dir, "processed", files.action));
        if (file.startsWith(pairDir + path.sep)) return await readFile(file, "utf8");
      } catch {
        // The same trial may have evidence in another boundary pair.
      }
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const batch = query.get("batch") ?? "";
  const ego = query.get("ego") ?? "";
  const run = query.get("run") ?? "";
  const cluster = query.get("cluster") ?? "";
  const trial = query.get("trial") ?? "";
  const kind = query.get("kind") ?? "annotations";
  if (!/^\d+$/.test(batch) || !/^[\w-]+$/.test(ego) || !/^\d+_cluster(?:_s=-?[\d.]+)?$/.test(run) ||
      !/^\d+$/.test(cluster) || !/^[\d_]+$/.test(trial) || !Object.hasOwn(files, kind)) {
    return NextResponse.json({ status: "invalid_path" }, { status: 400 });
  }
  try {
    const runDir = readResultRunDirectory(path.resolve(process.cwd(), "../../results"), batch, ego, run);
    if (!runDir) return NextResponse.json({ status: "unavailable" }, { status: 404 });
    const pack = path.join(runDir, `cluster${cluster}`);
    const { manifest } = readClusteringSnapshot(runDir);
    if ((manifest?.batch_id != null && String(manifest.batch_id) !== batch) ||
        (manifest?.ego_name !== undefined && manifest.ego_name !== ego)) {
      return NextResponse.json({ status: "unavailable" }, { status: 404 });
    }
    const read = async (directory: string, file: string) => {
      const resolved = await realpath(path.join(directory, file));
      if (!resolved.startsWith(pack + path.sep)) throw new Error("Invalid artifact location");
      return readFile(resolved);
    };
    const digest = (value: Buffer) => createHash("sha256").update(value).digest("hex");
    const indexedCluster = Array.isArray(manifest?.clusters)
      ? manifest.clusters.find((row) => String(row?.label) === cluster) : null;
    const index = indexedCluster?.action_annotations;
    const indexedMedoid = !indexedCluster || String(indexedCluster.trial_id) === trial;
    const plainProcessed = path.join(trialPackDir(pack, trial, false), "processed");
    const processed = !indexedMedoid && fs.existsSync(path.join(plainProcessed, files.annotations))
      ? plainProcessed : path.join(medoidPackDir(pack, trial), "processed");
    if (!indexedMedoid && processed !== plainProcessed) {
      if (kind === "annotations" || kind === "action") {
        const action = await readBoundaryAction(runDir, cluster, trial);
        if (action != null) {
          if (kind === "action") {
            return new Response(action, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
          }
          const annotations = await assessmentWorker("python3", ["app/analyzer/src/action_annotations.py"],
            path.resolve(process.cwd(), "../.."), { trial, action: parse(action) }, 3000);
          return NextResponse.json({ status: "ok", annotations, capability: null, visibility: null });
        }
      }
      return NextResponse.json({ status: "evidence_integrity_error" }, { status: 409 });
    }
    let indexedFile: string | undefined;
    if (indexedMedoid && index !== undefined) {
      try {
        indexedFile = indexedMedoidAnnotations(runDir, cluster, trial, index?.path);
      } catch {
        return NextResponse.json({ status: "evidence_integrity_error" }, { status: 409 });
      }
    }
    const annotationBytes = indexedFile
      ? await read(path.dirname(indexedFile), path.basename(indexedFile)) : await read(processed, files.annotations);
    if (indexedMedoid && index && index.sha256 !== digest(annotationBytes)) {
      return NextResponse.json({ status: "evidence_integrity_error" }, { status: 409 });
    }
    const document = parse(annotationBytes.toString("utf8"));
    if (document.schema_version !== "action-annotations/v1" || String(document.trial_id) !== trial) {
      return NextResponse.json({ status: "unavailable" }, { status: 404 });
    }
    if (kind === "conditional") {
      if (!indexedCluster || !index) return NextResponse.json({ status: "evidence_integrity_error" }, { status: 409 });
      const result = readConditionalTrialEvidence(runDir, cluster, trial);
      return NextResponse.json({ status: "ok", ...result });
    }
    if (kind === "context") {
      if (!indexedCluster || !index) return NextResponse.json({ status: "unavailable" }, { status: 404 });
      const bytes = await read(processed, files.context);
      return new Response(bytes.toString("utf8"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    const supporting = (name: "capability" | "visibility") =>
      readSupportingTrialEvidence(runDir, cluster, trial, name);
    if (kind !== "annotations") {
      const bytes = kind === "action" ? await read(processed, files.action) :
        supporting(kind as "capability" | "visibility").bytes;
      return new Response(bytes.toString("utf8"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    const optional = (kind: "capability" | "visibility") => {
      try {
        return supporting(kind).document;
      } catch {
        return null;
      }
    };
    const capability = optional("capability");
    const visibility = optional("visibility");
    return NextResponse.json({
      status: "ok",
      annotations: document,
      capability: capability ? { verdict: capability.verdict?.label, detection: capability.perception?.first_detected?.status } : null,
      visibility: visibility?.visibility_opportunity?.status ?? null,
    });
  } catch (error) {
    if (error instanceof ClusteringSnapshotError) {
      return NextResponse.json({ status: "clustering_integrity_error" }, { status: 409 });
    }
    return NextResponse.json({ status: "unavailable" }, { status: 404 });
  }
}
