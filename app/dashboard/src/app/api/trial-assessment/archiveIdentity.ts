import path from "node:path";
import { CASE_STUDY_3 } from "@/app/_shared/utils/savedAnalysisArchive";
import { readClusteringSnapshot, snapshotTrialLabels } from "../_lib/clusteringSnapshot";
import { readResultRunDirectory } from "../_lib/resultsBatchDir";

export const recordingIndexes = {
  "7": { file: "case1/casestudy1_twoAVs.zip", dataset: "dataset1", sha256: "24444da5a1cb8abd6ef7f52a5ea4201f3f6285a492d92be5cbb130ccd17484b3" },
  "8": { file: "case3/casestudy3.zip", dataset: "dataset3", sha256: "bdd797072ddad6e81439cae15a5da519622c162acecbe45fd77dc85a15a24ad8" },
  "9": { file: "case2/casestudy2.zip", dataset: "dataset2", sha256: "4be3288ae3ead91b110d994e606d6bc84158d9ca3f1f7a624ee6febb0a5b0565" },
} as const;

const archives = {
  "7": {
    file: "case1/trajectories-270.zip",
    sha256: "0e7f35da8966e82dec2466bb45cc7973bc3321f0ebbc82a82b10839032b520d9",
    runs: { "4_cluster_s=0.4804": "b996f19bd7668f825278dfe23b0a3ad61223b4bb179b275b2aea7a0735308bfb" },
  },
  "8": {
    file: "case3/trajectories-249.zip",
    sha256: CASE_STUDY_3.motionSha256,
    runs: {
      "3_cluster_s=0.8032": CASE_STUDY_3.clusteringSha256,
      "6_cluster_s=0.5947": "182dc63458333bdee714e26f240b556b5aa7710f3ab35d3a20e28e87affc16af",
      "6_cluster_s=0.6113": "f8e97371d474b9574f9e3d1711521344c60a56d639e578dde48881588bbaf229",
    },
  },
  "9": {
    file: "case2/trajectories-259.zip",
    sha256: "1c54edef95e569135787ebbac5b76b9d9ab4223556a9178549a14da73533606c",
    runs: { "4_cluster_s=0.7482": "48ecc34f91f0c6aa6f8d31fcc66bd2653160dca0309fa91a8da79a0df3f9e8af" },
  },
} satisfies Record<string, { file: string; sha256: string; runs: Record<string, string> }>;

export function assessmentArchiveRuns(batch: string) {
  return Object.hasOwn(archives, batch) ? Object.keys(archives[batch as keyof typeof archives].runs) : [];
}

export function assessmentArchiveScope(repository: string, batch: string, ego: unknown, run: unknown) {
  if (ego !== "ITRI" || typeof run !== "string" ||
      !Object.hasOwn(archives, batch)) return null;
  const archive = archives[batch as keyof typeof archives];
  const runs: Record<string, string> = archive.runs;
  if (!Object.hasOwn(runs, run)) return null;
  const root = readResultRunDirectory(path.join(repository, "results"), batch, ego, run);
  if (!root) return null;

  try {
    const { manifest, document } = readClusteringSnapshot(root, runs[run]);
    const labels = snapshotTrialLabels(document);
    if (String(manifest?.batch_id) !== batch ||
        (manifest?.ego_name != null && manifest.ego_name !== ego) ||
        !labels) return null;
    return {
      file: path.join(repository, "data/paper_casestudies", archive.file),
      sha256: archive.sha256,
      clusteringSha256: runs[run],
      labels,
    };
  } catch {
    return null;
  }
}

export function assessmentArchive(repository: string, batch: string, ego: unknown, run: unknown, trial: string) {
  if (!/^\d{1,15}$/.test(trial)) return null;
  const scope = assessmentArchiveScope(repository, batch, ego, run);
  if (!scope || !Object.hasOwn(scope.labels, trial)) return null;
  const { labels, ...archive } = scope;
  return { ...archive, label: labels[trial] };
}
