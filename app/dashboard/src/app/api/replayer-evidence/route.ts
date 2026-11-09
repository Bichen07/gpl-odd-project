import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { parse } from "yaml";
import { resultsBatchDirName } from "../_lib/resultsBatchDir";

export const dynamic = "force-dynamic";
const files = {
  annotations: "action_annotations.yaml",
  action: "action.yaml",
  capability: "capability.yaml",
  visibility: "visibility.yaml",
} as const;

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
    const root = await realpath(path.resolve(process.cwd(), "../../results"));
    const pack = path.join(root, resultsBatchDirName(batch, ego), run, `cluster${cluster}`);
    const read = async (directory: string, file: string) => {
      const resolved = await realpath(path.join(directory, file));
      if (!resolved.startsWith(pack + path.sep)) throw new Error("Invalid artifact location");
      return readFile(resolved);
    };
    const processed = path.join(pack, "processed");
    const document = parse((await read(processed, files.annotations)).toString("utf8"));
    if (document.schema_version !== "action-annotations/v1" || String(document.trial_id) !== trial) {
      return NextResponse.json({ status: "unavailable" }, { status: 404 });
    }
    const archive = path.join(pack, `trial_${trial}`);
    const digest = (value: Buffer) => createHash("sha256").update(value).digest("hex");
    const supporting = async (name: "capability" | "visibility") => {
      let bytes: Buffer;
      try {
        bytes = await read(processed, files[name]);
      } catch {
        const [current, archived] = await Promise.all([
          read(path.join(pack, "raw"), "trajectory.csv"),
          read(path.join(archive, "raw"), "trajectory.csv"),
        ]);
        if (digest(current) !== digest(archived)) throw new Error("Different trajectory");
        bytes = await read(path.join(archive, "processed"), files[name]);
      }
      const record = parse(bytes.toString("utf8"));
      if (String(record?.trial_id) !== trial) throw new Error("Different trial");
      return bytes;
    };
    if (kind !== "annotations") {
      const bytes = kind === "action" ? await read(processed, files.action) :
        await supporting(kind as "capability" | "visibility");
      return new Response(bytes.toString("utf8"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    const capability = await supporting("capability").then((bytes) => parse(bytes.toString("utf8"))).catch(() => null);
    const visibility = await supporting("visibility").then((bytes) => parse(bytes.toString("utf8"))).catch(() => null);
    return NextResponse.json({
      status: "ok",
      annotations: document,
      capability: capability ? { verdict: capability.verdict?.label, detection: capability.perception?.first_detected?.status } : null,
      visibility: visibility?.visibility_opportunity?.status ?? null,
    });
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 404 });
  }
}
