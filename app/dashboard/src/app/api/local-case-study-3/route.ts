import { CASE_STUDY_3 } from "@/app/_shared/utils/savedAnalysisArchive";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest } from "next/server";

const relativePath = "data/paper_casestudies/case3/trajectories-249.zip";

export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get("file") !== "motion") {
    return Response.json({ error: "Unknown Case Study 3 artifact." }, { status: 400 });
  }
  const file = path.resolve(process.cwd(), "../..", relativePath);
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error("Expected a file");
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    if (hash.digest("hex") !== CASE_STUDY_3.motionSha256) {
      return Response.json({ error: "Archived motion fingerprint differs from the verified Case Study 3 source." }, { status: 409 });
    }
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
      headers: { "Content-Type": "application/zip", "Content-Length": String(info.size) },
    });
  } catch {
    return Response.json({ error: `Missing local artifact: ${relativePath}` }, { status: 404 });
  }
}
