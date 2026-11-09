import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { runSourcePath } from "./runArtifactPaths";

export class ClusteringSnapshotError extends Error {}

export function snapshotTrialLabels(document: Record<string, unknown> | null): Record<string, string> | null {
  if (document?.data == null) return null;
  if (typeof document.data !== "object" || Array.isArray(document.data)) {
    throw new ClusteringSnapshotError("Clustering assignments are not a JSON object.");
  }
  return Object.fromEntries(Object.entries(document.data).map(([trialId, row]) => {
    if (!row || (typeof row.label !== "number" && typeof row.label !== "string")) {
      throw new ClusteringSnapshotError("Clustering assignment is missing a trial label.");
    }
    return [trialId, String(row.label)];
  }));
}

function readObject(bytes: Buffer, label: string): Record<string, unknown> {
  try {
    const value = JSON.parse(bytes.toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new ClusteringSnapshotError(`${label} is not a readable JSON object.`);
  }
}

function readRunFile(runDir: string, filename: string) {
  const root = fs.realpathSync(runDir);
  const file = fs.realpathSync(filename);
  if (file !== path.join(root, path.relative(runDir, filename))) {
    throw new ClusteringSnapshotError("Run metadata has an unexpected file location.");
  }
  return fs.readFileSync(file);
}

export function readClusteringSnapshot(runDir: string, pinnedSha256?: string) {
  const manifestPath = runSourcePath(runDir, ["manifest.json"]);
  const manifest = fs.existsSync(manifestPath)
    ? readObject(readRunFile(runDir, manifestPath), "Run manifest") : null;
  const index = manifest?.clustering_snapshot as { path?: unknown; sha256?: unknown } | undefined;
  const snapshot = runSourcePath(runDir, ["clustering", "selectedClusteringResult.json"]);
  if (!fs.existsSync(snapshot)) {
    if (index !== undefined || pinnedSha256) throw new ClusteringSnapshotError("Indexed clustering snapshot is missing.");
    return { manifest, document: null, bytes: null };
  }
  const relative = path.relative(runDir, snapshot).split(path.sep).join("/");
  if (index !== undefined && (!index || index.path !== relative ||
      typeof index.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(index.sha256))) {
    throw new ClusteringSnapshotError("Clustering snapshot index is invalid.");
  }
  const bytes = readRunFile(runDir, snapshot);
  if (index || pinnedSha256) {
    const digest = createHash("sha256").update(bytes).digest("hex");
    if ((index && digest !== index.sha256) || (pinnedSha256 && digest !== pinnedSha256)) {
      throw new ClusteringSnapshotError("Clustering snapshot fingerprint does not match.");
    }
  }
  return { manifest, document: readObject(bytes, "Clustering snapshot"), bytes };
}
