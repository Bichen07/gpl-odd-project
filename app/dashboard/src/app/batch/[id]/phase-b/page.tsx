import { readFile } from "node:fs/promises";
import path from "node:path";
import { notFound } from "next/navigation";
import { parse } from "yaml";
import CaseReplay, { type CaseAnnotation } from "./CaseReplay";

export const dynamic = "force-dynamic";

export default async function PhaseBCase({ params }: { params: Promise<{ id: string }> }) {
  if ((await params).id !== "8") notFound();
  const pack = path.resolve(process.cwd(), "../../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152");
  try {
    const read = (file: string) => readFile(path.join(pack, file), "utf8");
    const [csv, annotationYaml, capabilityYaml, visibilityYaml] = await Promise.all([
      read("raw/trajectory.csv"),
      read("processed/action_annotations.yaml"),
      read("processed/capability.yaml"),
      read("processed/visibility.yaml"),
    ]);
    const { annotations } = parse(annotationYaml) as { annotations: CaseAnnotation[] };
    const frames = csv.trim().split(/\r?\n/).slice(1).map((line) => {
      const [track, time, x, y, , heading] = line.split(",").map(Number);
      return { track, time, x, y, heading };
    });
    const capability = parse(capabilityYaml);
    const visibility = parse(visibilityYaml);
    return <CaseReplay frames={frames} annotations={annotations}
      verdict={capability.verdict.label} detection={capability.perception.first_detected.status}
      visibility={visibility.visibility_opportunity.status} />;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return <main style={{padding: 24}}>The local Phase B archive is missing a trajectory or evidence artifact.</main>;
  }
}
