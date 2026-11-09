import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";

const ARTIFACTS = [
  "cross_scenario_features.csv",
  "cross_scenario_summary.json",
  "scenario_archetype.yaml",
  "members/batch8/3_cluster_s=0.8032/scenario_manifest.json",
  "members/batch8/6_cluster_s=0.5947/scenario_manifest.json",
  "members/batch8/6_cluster_s=0.6113/scenario_manifest.json",
  "members/batch9/4_cluster_s=0.7482/scenario_manifest.json",
] as const;

type ComparisonIndex = { schema_version: string; artifacts: Record<string, string> };

export function readScenarioComparison(directory: string) {
  const absoluteDirectory = path.resolve(directory);
  const root = fs.realpathSync(absoluteDirectory);
  if (root !== absoluteDirectory) throw new Error("Comparison output directory cannot be a symlink.");
  const indexPath = path.join(root, "comparison_index.json");
  if (fs.lstatSync(indexPath).isSymbolicLink()) throw new Error("Comparison index cannot be a symlink.");
  const index = JSON.parse(fs.readFileSync(indexPath, "utf8")) as ComparisonIndex;
  if (index.schema_version !== "scenario-comparison-index/v1" || !index.artifacts ||
      Object.keys(index.artifacts).length !== ARTIFACTS.length ||
      ARTIFACTS.some((name) => !/^[a-f0-9]{64}$/.test(index.artifacts[name] ?? ""))) {
    throw new Error("Invalid comparison index.");
  }
  const documents = new Map<string, string>();
  for (const relative of ARTIFACTS) {
    const filename = path.resolve(root, relative);
    if (!filename.startsWith(root + path.sep)) throw new Error("Comparison artifact escaped its root.");
    const stat = fs.lstatSync(filename);
    if (!stat.isFile() || stat.isSymbolicLink() || fs.realpathSync(filename) !== filename) {
      throw new Error("Comparison artifact is not a regular local file.");
    }
    const bytes = fs.readFileSync(filename);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== index.artifacts[relative]) throw new Error(`Comparison artifact fingerprint mismatch: ${relative}`);
    documents.set(relative, bytes.toString("utf8"));
  }
  const summary = JSON.parse(documents.get("cross_scenario_summary.json")!);
  const archetype = YAML.parse(documents.get("scenario_archetype.yaml")!);
  if (summary.schema_version !== "cross-scenario-summary/v1" ||
      summary.scope !== "exploratory_native_boundary" ||
      archetype.schema_version !== "scenario-archetype/v1" ||
      archetype.id !== "case-study-2-3-cut-in/v1" ||
      !Array.isArray(summary.members) || summary.members.length !== 4 ||
      !Array.isArray(summary.pairs) || summary.pairs.length !== 6) {
    throw new Error("Comparison output schema or identity mismatch.");
  }
  return { schemaVersion: index.schema_version, index, archetype, summary };
}
