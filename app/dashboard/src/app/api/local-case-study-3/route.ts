import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest } from "next/server";

const archive = "data/paper_casestudies/case3";
const files = new Map([
  ["analysis", [`${archive}/casestudy3.zip`, "application/zip"]],
  ["motion", [`${archive}/trajectories-249.zip`, "application/zip"]],
  ["clustering", ["results/batch8/3_cluster_s=0.8032/clustering/selectedClusteringResult.json", "application/json"]],
]);

export async function GET(request: NextRequest) {
  const entry = files.get(request.nextUrl.searchParams.get("file") ?? "");
  if (!entry) return Response.json({ error: "Unknown Case Study 3 artifact." }, { status: 400 });
  const [relativePath, contentType] = entry;
  const file = path.resolve(process.cwd(), "../..", relativePath);
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error("Expected a file");
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
      headers: { "Content-Type": contentType, "Content-Length": String(info.size) },
    });
  } catch {
    return Response.json({ error: `Missing local artifact: ${relativePath}` }, { status: 404 });
  }
}
