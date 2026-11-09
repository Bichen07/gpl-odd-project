import { CASE_STUDY_3 } from "@/app/_shared/utils/savedAnalysisArchive";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest } from "next/server";
import { ClusteringSnapshotError, readClusteringSnapshot } from "../_lib/clusteringSnapshot";

const archive = "data/paper_casestudies/case3";
const files = new Map([
  ["analysis", [`${archive}/casestudy3.zip`, "application/zip"]],
  ["motion", [`${archive}/trajectories-249.zip`, "application/zip"]],
]);

export async function GET(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get("file") ?? "";
  if (kind === "clustering") {
    const runDir = path.resolve(process.cwd(), "../..", "results", `batch${CASE_STUDY_3.batchId}`, CASE_STUDY_3.run);
    try {
      const { bytes } = readClusteringSnapshot(runDir, CASE_STUDY_3.clusteringSha256);
      return new Response(bytes ? new Uint8Array(bytes) : null, { headers: { "Content-Type": "application/json" } });
    } catch (error) {
      return Response.json({ error: error instanceof ClusteringSnapshotError
        ? error.message : "Could not read the archived clustering snapshot." }, { status: 409 });
    }
  }
  const entry = files.get(kind);
  if (!entry) return Response.json({ error: "Unknown Case Study 3 artifact." }, { status: 400 });
  const [relativePath, contentType] = entry;
  const file = path.resolve(process.cwd(), "../..", relativePath);
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error("Expected a file");
    if (kind === "motion") {
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(file)) hash.update(chunk);
      if (hash.digest("hex") !== CASE_STUDY_3.motionSha256) {
        return Response.json({ error: "Archived motion fingerprint differs from the verified Case Study 3 source." }, { status: 409 });
      }
    }
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
      headers: { "Content-Type": contentType, "Content-Length": String(info.size) },
    });
  } catch {
    return Response.json({ error: `Missing local artifact: ${relativePath}` }, { status: 404 });
  }
}
