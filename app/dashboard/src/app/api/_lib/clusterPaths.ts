/**
 * Cluster pack path contract: nested raw/processed/output, with flat legacy fallback.
 *
 * Writers always use nested layout. Readers resolve nested first, then flat.
 */
import fs from "fs";
import path from "path";

type Kind = "raw" | "processed" | "output";

const ARTIFACTS: Record<string, { kind: Kind; name: string }> = {
  "trajectory.csv": { kind: "raw", name: "trajectory.csv" },
  "cluster.json": { kind: "raw", name: "cluster.json" },
  "action.yaml": { kind: "processed", name: "action.yaml" },
  "action_annotations.yaml": { kind: "processed", name: "action_annotations.yaml" },
  "clip_time.json": { kind: "processed", name: "clip_time.json" },
  "description.txt": { kind: "processed", name: "description.txt" },
  "context.md": { kind: "processed", name: "context.md" },
  "context_medoid.md": { kind: "processed", name: "context_medoid.md" },
  "cluster_aggregate.json": { kind: "processed", name: "cluster_aggregate.json" },
  "map_overview.jpg": { kind: "processed", name: "map_overview.jpg" },
  "medoid_trial.yaml": { kind: "output", name: "medoid_trial.yaml" },
  "medoid_analysis.yaml": { kind: "output", name: "medoid_analysis.yaml" },
  "cluster_summary.yaml": { kind: "output", name: "cluster_summary.yaml" },
};

export function trialPackDir(clusterDir: string, trialId: string, medoid = false): string {
  if (!/^\d+(?:_\d+)*$/.test(trialId)) throw new Error("Invalid trial ID");
  return path.join(clusterDir, `trial${trialId}${medoid ? "_medoid" : ""}`);
}

export function medoidPackDir(clusterDir: string, trialId?: string): string {
  const label = /^cluster(\d+)$/.exec(path.basename(clusterDir))?.[1];
  if (label === undefined || !fs.existsSync(clusterDir)) return clusterDir;
  if (trialId !== undefined) {
    const expected = trialPackDir(clusterDir, trialId, true);
    if (fs.existsSync(expected)) return expected;
    return clusterDir;
  }
  const packs = fs.readdirSync(clusterDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^trial\d+(?:_\d+)*_medoid$/.test(entry.name));
  if (!packs.length) return clusterDir;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(clusterDir, "../manifest.json"), "utf8"));
    const row = manifest.clusters?.find((item: { label: unknown }) => String(item.label) === label);
    if (row) return medoidPackDir(clusterDir, String(row.trial_id));
  } catch { /* Older layouts may have no manifest beside the cluster. */ }
  return packs.length === 1 ? path.join(clusterDir, packs[0].name) : clusterDir;
}

/** A legacy index can resolve a moved medoid file only for its indexed cluster and trial. */
export function indexedMedoidAnnotations(root: string, cluster: string, trial: string, indexedPath: unknown) {
  if (!/^\d+$/.test(cluster)) throw new Error("Invalid cluster ID");
  const parent = path.join(root, `cluster${cluster}`);
  const canonical = path.join(trialPackDir(parent, trial, true), "processed", "action_annotations.yaml");
  const legacy = path.join(parent, "processed", "action_annotations.yaml");
  if (indexedPath === path.relative(root, canonical)) return canonical;
  if (indexedPath !== path.relative(root, legacy)) throw new Error("Unexpected annotation index path");
  return fs.existsSync(canonical) ? canonical : legacy;
}

function kindDir(clusterDir: string, kind: Kind): string {
  return path.join(clusterDir, kind);
}

/** Resolve artifact: nested first, then flat under clusterDir. */
export function resolveClusterArtifact(
  clusterDir: string,
  artifact: string,
): string | null {
  clusterDir = medoidPackDir(clusterDir);
  if (artifact === "medoid_trial.yaml") {
    const output = path.join(clusterDir, "output");
    const trial = /^trial(\d+(?:_\d+)*)_medoid$/.exec(path.basename(clusterDir))?.[1];
    if (trial) {
      const canonical = path.join(output, `trial${trial}_medoid_analysis.yaml`);
      if (fs.existsSync(canonical) && fs.statSync(canonical).isFile()) return canonical;
    } else if (fs.existsSync(output) && fs.statSync(output).isDirectory()) {
      const matches = fs.readdirSync(output, { withFileTypes: true })
        .filter((item) => item.isFile() && /^trial\d+(?:_\d+)*_medoid_analysis\.yaml$/.test(item.name));
      if (matches.length === 1) return path.join(output, matches[0].name);
    }
  }
  if (artifact === "snapshots" || artifact === "snapshots/") {
    const nested = path.join(clusterDir, "processed", "snapshots");
    const legacy = path.join(clusterDir, "snapshots");
    if (fs.existsSync(nested) && fs.statSync(nested).isDirectory()) return nested;
    if (fs.existsSync(legacy) && fs.statSync(legacy).isDirectory()) return legacy;
    return null;
  }

  const spec = ARTIFACTS[artifact];
  if (spec) {
    const nested = path.join(kindDir(clusterDir, spec.kind), spec.name);
    const flat = path.join(clusterDir, spec.name);
    if (fs.existsSync(nested)) return nested;
    if (fs.existsSync(flat)) return flat;
    return null;
  }

  const nested = path.join(clusterDir, "processed", artifact);
  const flat = path.join(clusterDir, artifact);
  if (fs.existsSync(nested)) return nested;
  if (fs.existsSync(flat)) return flat;
  return null;
}

export function clusterArtifactExists(
  clusterDir: string,
  artifact: string,
): boolean {
  return resolveClusterArtifact(clusterDir, artifact) != null;
}

/**
 * Resolve aux highlight folder (outlier_trials / legacy boundary_cM).
 * Prefers ``highlight_trials/<name>``, then legacy ``clusterDir/<name>``.
 * MFPCA pairs now live under ``trajectory_projection_pairs/cA-cB/`` (see dataset_builder).
 */
export function resolveHighlightSubdir(
  clusterDir: string,
  folderName: string,
): string | null {
  const nested = path.join(clusterDir, "highlight_trials", folderName);
  const legacy = path.join(clusterDir, folderName);
  if (fs.existsSync(nested) && fs.statSync(nested).isDirectory()) return nested;
  if (fs.existsSync(legacy) && fs.statSync(legacy).isDirectory()) return legacy;
  return null;
}
