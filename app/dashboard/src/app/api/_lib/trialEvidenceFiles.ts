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
  const pack = path.join(root, `cluster${cluster}`);
  const trajectory = (directory: string) =>
    hash(readEvidenceFile(root, path.join(directory, "raw", "trajectory.csv"), 32 * 1024 * 1024));
  const direct = path.join(pack, "processed", `${kind}.yaml`);
  let file = direct;
  try {
    lstatSync(direct);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const archive = path.join(pack, `trial_${trialId}`);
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
