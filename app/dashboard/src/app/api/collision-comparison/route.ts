import { indexedMedoidAnnotations } from "../_lib/clusterPaths";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { parse } from "yaml";
import { readClusteringSnapshot } from "../_lib/clusteringSnapshot";
import { readResultRunDirectory } from "../_lib/resultsBatchDir";
import { readEvidenceFile, readConditionalTrialEvidence, readSupportingTrialEvidence } from "../_lib/trialEvidenceFiles";
import { parseReplayInput } from "./replayInput";
import { parseSettings, settingSources } from "./settings";

export const runtime = "nodejs";
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

function runAnalyzer(repository: string, input: object): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = execFile("python3", [path.join(repository, "app/analyzer/src/collision_comparison.py")], {
      cwd: repository, timeout: 5000, maxBuffer: 256 * 1024,
    }, (error, stdout) => {
      if (error) return reject(error);
      try { resolve(JSON.parse(stdout)); } catch (error) { reject(error); }
    });
    child.stdin?.on("error", reject);
    child.stdin?.end(JSON.stringify(input));
  });
}

const failure = (message: string, status: number) => NextResponse.json({ message }, { status });

function readCase(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const [batch, ego, run, cluster, trial] = ["batch", "ego", "run", "cluster", "trial"].map((key) => query.get(key) ?? "");
  if (![batch, cluster, trial].every((value) => /^\d+$/.test(value)) || !/^[\w-]+$/.test(ego) ||
      !/^\d+_cluster(?:_s=-?[\d.]+)?$/.test(run)) return failure("Select a valid archived trial.", 400);

  const repository = path.resolve(process.cwd(), "../..");

  try {
    const root = readResultRunDirectory(path.join(repository, "results"), batch, ego, run);
    if (!root) return failure("The selected analysis run is unavailable.", 404);
    const { manifest } = readClusteringSnapshot(root);
    const entry = Array.isArray(manifest?.clusters) ? manifest.clusters.find((row) => String(row?.label) === cluster) : undefined;
    if ((manifest?.batch_id != null && String(manifest.batch_id) !== batch) ||
        (manifest?.ego_name != null && manifest.ego_name !== ego) ||
        String(entry?.trial_id) !== trial || !entry?.action_annotations) {
      return failure("The selected trial does not match the indexed medoid.", 409);
    }
    const annotation = readEvidenceFile(root, indexedMedoidAnnotations(root, cluster, trial, entry.action_annotations.path));
    const annotationHash = digest(annotation);
    if (annotationHash !== entry.action_annotations.sha256) return failure("The annotation fingerprint changed.", 409);
    const indexed = readConditionalTrialEvidence(root, cluster, trial);
    const archive = path.dirname(path.dirname(path.join(root, indexed.relative)));
    const actionBytes = readEvidenceFile(root, path.join(archive, "processed/action.yaml"));
    const trajectoryBytes = readEvidenceFile(root, path.join(archive, "raw/trajectory.csv"), 2 * 1024 * 1024);
    const actionHash = digest(actionBytes);
    const trajectoryHash = digest(trajectoryBytes);
    if (indexed.artifacts.some(({ document }) => document.action_sha256 !== actionHash ||
        document.trajectory_sha256 !== trajectoryHash)) return failure("The input fingerprints changed.", 409);
    const action = parse(actionBytes.toString("utf8"));
    const egos = action.agents.filter((agent: { role: string }) => agent.role?.toLowerCase() === "ego");
    const collisions = action.interactions.filter((event: { type: string }) => event.type === "COLLISION");
    if (egos.length !== 1 || collisions.length !== 1 || !Number.isFinite(collisions[0].key_time) ||
        egos[0].track_id == null || collisions[0].with_track_id == null ||
        String(egos[0].track_id) === String(collisions[0].with_track_id)) {
      return failure("The archive needs exactly one identified Ego and collision target.", 409);
    }
    const input = { trajectory: trajectoryBytes.toString("utf8"), collision: collisions[0].key_time,
      actors: [String(egos[0].track_id), String(collisions[0].with_track_id)] };
    const provenance = { trajectory_sha256: trajectoryHash, action_sha256: actionHash, annotation_sha256: annotationHash,
      index_sha256: indexed.indexSha256, actors: input.actors };
    const annotations = parse(annotation.toString("utf8"));
    if (annotations?.schema_version !== "action-annotations/v1" ||
        String(annotations.trial_id) !== trial || !Array.isArray(annotations.annotations)) {
      return failure("Archived annotations are unavailable.", 409);
    }
    const capability = readSupportingTrialEvidence(root, cluster, trial, "capability").document;
    return { repository, input, provenance, case: { batch, ego, run, cluster, trial },
      annotations: annotations.annotations, verdict: capability.verdict?.label,
      detection: capability.perception?.first_detected?.status,
      historicalEvidence: {
        contact: capability.collision?.time,
        detection: capability.perception?.first_detected?.status ?? "unavailable",
        verdict: capability.verdict?.label ?? "unavailable",
      } };
  } catch {
    return failure("Archived evidence is missing or its fingerprints do not match.", 409);
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return failure("Use the Dashboard to run the comparison.", 403);
  let configurations, replay;
  try {
    const raw = await request.text();
    if (raw.length > 512 * 1024) return failure("Comparison request is too large.", 413);
    const { a, b, replay: poses } = JSON.parse(raw);
    replay = poses;
    configurations = [parseSettings(a), parseSettings(b)];
  } catch {
    return failure("Enter valid comparison settings.", 400);
  }
  const [first, second] = configurations;
  if (!first || !second) return failure("Enter values within the displayed limits.", 400);

  if (replay !== undefined) {
    const trial = request.nextUrl.searchParams.get("trial") ?? "";
    if (!/^\d+$/.test(trial)) return failure("Select one trial in Parameter Space.", 400);
    const input = parseReplayInput(replay);
    if (!input) return failure("The selected Ego and target need synchronized replay motion.", 422);
    try {
      const result = await runAnalyzer(path.resolve(process.cwd(), "../.."), {
        replay: input, configurations: [first, second],
      }) as object;
      return NextResponse.json({ ...result, case: { trial, ego: input.ego, target: input.target },
        provenance: { source: "selected Replayer payload", sha256: digest(Buffer.from(JSON.stringify(input))) },
        historical_verdict: "unavailable", setting_status: "assumed",
        setting_sources: [settingSources(first), settingSources(second)] });
    } catch (error) {
      return (error as { killed?: boolean }).killed
        ? failure("The local calculation timed out.", 504)
        : failure("The local Analyzer could not run. Check Python and PyYAML.", 503);
    }
  }
  const evidence = readCase(request);
  if (evidence instanceof NextResponse) return evidence;
  try {
    const result = await runAnalyzer(evidence.repository, { ...evidence.input, configurations: [first, second] }) as object;
    return NextResponse.json({ ...result, case: evidence.case, provenance: evidence.provenance,
      historical_verdict: evidence.verdict, historical_evidence: evidence.historicalEvidence,
      setting_status: "assumed", setting_sources: [settingSources(first), settingSources(second)] });
  } catch (error) {
    return (error as { killed?: boolean }).killed
      ? failure("The local comparison timed out. Try again.", 504)
      : failure("The local Analyzer could not run. Check that python3 and PyYAML are available to Dashboard.", 503);
  }
}
