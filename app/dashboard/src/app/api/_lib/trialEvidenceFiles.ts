import { medoidPackDir } from "./clusterPaths";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync, lstatSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

export function readEvidenceFile(root: string, file: string, maxBytes = 2 * 1024 * 1024) {
  const resolved = realpathSync(file);
  if (resolved !== file || !resolved.startsWith(root + path.sep)) throw new Error("Unexpected evidence location");
  const stats = statSync(resolved);
  if (!stats.isFile() || stats.size > maxBytes) throw new Error("Unsupported evidence file");
  return readFileSync(resolved);
}

const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

const schemas = {
  capability: "capability-card/v1",
  visibility: "visibility-evidence/v1",
};

export function readSupportingTrialEvidence(
  root: string, cluster: string, trialId: string, kind: keyof typeof schemas,
) {
  if (!/^\d+$/.test(cluster) || !/^[\d_]+$/.test(trialId)) throw new Error("Invalid trial evidence identity");
  const clusterDir = path.join(root, `cluster${cluster}`);
  const pack = medoidPackDir(clusterDir, trialId);
  const trajectory = (directory: string) =>
    hash(readEvidenceFile(root, path.join(directory, "raw", "trajectory.csv"), 32 * 1024 * 1024));
  const direct = path.join(pack, "processed", `${kind}.yaml`);
  let file = direct;
  try {
    lstatSync(direct);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const archive = path.join(clusterDir, `trial_${trialId}`);
    if (trajectory(pack) !== trajectory(archive)) throw new Error("Different trajectory");
    file = path.join(archive, "processed", `${kind}.yaml`);
  }
  const bytes = readEvidenceFile(root, file);
  const document = parse(bytes.toString("utf8"));
  if (document?.schema_version !== schemas[kind] || String(document.trial_id) !== trialId) {
    throw new Error("Different trial or supporting evidence schema");
  }
  const collisionTime = document?.collision?.time;
  if (kind === "capability" && collisionTime?.source === "analyzer_polygon_resolver" &&
      collisionTime.source_sha256 !== trajectory(pack)) throw new Error("Capability trajectory fingerprint differs");
  return { bytes, document, relative: path.relative(root, file), sha256: hash(bytes) };
}

/** Read optional local conditional analyses, bound to the active medoid trajectory. */
export function readConditionalTrialEvidence(root: string, cluster: string, trialId: string) {
  if (!/^\d+$/.test(cluster) || !/^\d+$/.test(trialId)) throw new Error("Invalid identity");
  const clusterDir = path.join(root, `cluster${cluster}`);
  const pack = medoidPackDir(clusterDir, trialId);
  const archive = pack === clusterDir ? path.join(clusterDir, `trial_${trialId}`) : pack;
  const read = (file: string, max?: number) => readEvidenceFile(root, file, max);
  const trajectoryHash = hash(read(path.join(archive, "raw", "trajectory.csv"), 32 * 1024 * 1024));
  if (trajectoryHash !== hash(read(path.join(pack, "raw", "trajectory.csv"), 32 * 1024 * 1024))) throw new Error("Different medoid trajectory");
  const actionHash = hash(read(path.join(archive, "processed", "action.yaml")));
  const indexPath = path.join(archive, "processed", "conditional_analysis.index.json");
  const indexBytes = read(indexPath);
  const index = JSON.parse(indexBytes.toString("utf8"));
  if (index?.schema_version !== "conditional-analysis-index/v1" || String(index.trial_id) !== trialId ||
      index.trajectory_sha256 !== trajectoryHash || index.action_sha256 !== actionHash ||
      !Array.isArray(index.artifacts) || index.artifacts.length < 1 || index.artifacts.length > 8) throw new Error("Invalid conditional index");
  const seen = new Set<string>();
  const artifacts: { document: any; sha256: string; relative: string }[] = index.artifacts.map((entry: { file?: string; sha256?: string; profile_id?: string; profile_sha256?: string }) => {
    if (typeof entry.file !== "string" || !/^conditional_analysis\.[a-zA-Z0-9_.-]+\.yaml$/.test(entry.file) ||
        typeof entry.profile_id !== "string" || seen.has(entry.profile_id) || !/^[a-f0-9]{64}$/.test(entry.sha256 ?? "")) throw new Error("Invalid conditional entry");
    seen.add(entry.profile_id);
    const file = path.join(archive, "processed", entry.file);
    const bytes = read(file);
    if (hash(bytes) !== entry.sha256) throw new Error("Conditional artifact fingerprint mismatch");
    const document = parse(bytes.toString("utf8"));
    if (document?.schema_version !== "conditional-analysis/v1" || String(document.trial_id) !== trialId ||
        document.profile?.profile_id !== entry.profile_id || document.profile_sha256 !== entry.profile_sha256 ||
        document.trajectory_sha256 !== trajectoryHash || document.action_sha256 !== actionHash ||
        document.primary_verdict_unchanged !== true || !["assumed", "unavailable"].includes(document.status)) throw new Error("Invalid conditional artifact");
    const profile = document.profile;
    const assumedNumber = (item: any, unit: string) => item?.status === "assumed" && item.unit === unit &&
      typeof item.source === "string" && item.source.length > 0 && Number.isFinite(item.value) && item.value >= 0;
    const dimensions = (item: any) => item?.status === "assumed" && typeof item.source === "string" && item.source.length > 0 &&
      Number.isFinite(item.length) && item.length > 0 && Number.isFinite(item.width) && item.width > 0;
    if (profile?.status !== "assumed" || !assumedNumber(profile.visibility?.horizontal_fov_deg, "deg") ||
        profile.visibility.horizontal_fov_deg.value <= 0 || profile.visibility.horizontal_fov_deg.value > 360 ||
        !assumedNumber(profile.visibility?.near_range_m, "m") || !assumedNumber(profile.visibility?.far_range_m, "m") ||
        profile.visibility.near_range_m.value >= profile.visibility.far_range_m.value ||
        !assumedNumber(profile.response_delay_s, "s") || !dimensions(profile.vehicle_dimensions_m?.ego) ||
        !dimensions(profile.vehicle_dimensions_m?.target) || !Array.isArray(document.scenarios) || document.scenarios.length > 8 ||
        document.scenarios.some((row: any) => typeof row?.id !== "string" || typeof row.sampled_overlap !== "boolean" ||
          row.status !== "assumed" || !Number.isFinite(row.deceleration_mps2) || row.deceleration_mps2 < 0) ||
        document.first_detection?.status !== "unavailable" || document.occlusion?.status !== "unavailable") throw new Error("Invalid conditional assumptions");
    return { document, sha256: entry.sha256!, relative: path.relative(root, file) };
  });
  return { artifacts, indexSha256: hash(indexBytes), relative: path.relative(root, indexPath) };
}
