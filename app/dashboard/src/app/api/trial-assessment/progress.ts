const stages = {
  verify: [10, "Verifying the selected trial and recording"],
  prepare: [25, "Building trajectory and action data"],
  bev: [40, "Rendering BEV frames and map overview"],
  context: [55, "Writing selected-trial context"],
  reuse: [55, "Reusing verified BEV and trial context"],
  timeline: [65, "Generating the single-trial analysis"],
  reuse_timeline: [65, "Reusing the existing single-trial analysis"],
  liability: [82, "Analyzing the timeline and liability together"],
  save: [94, "Saving trial artifacts and assessment"],
  complete: [100, "Analysis complete"],
  failed: [0, "Analysis stopped"],
} as const;

export type AssessmentStage = keyof typeof stages;
const jobs = new Map<string, { percent: number; message: string; updatedAt: number }>();

export function isAssessmentStage(value: string): value is AssessmentStage {
  return Object.hasOwn(stages, value);
}

export function reportAssessmentProgress(job: string | null, stage: AssessmentStage) {
  if (!job) return;
  const [percent, message] = stages[stage];
  const updatedAt = Date.now();
  jobs.set(job, { percent, message, updatedAt });
  for (const [key, row] of jobs) {
    if (updatedAt - row.updatedAt > 15 * 60_000) jobs.delete(key);
  }
  console.info(`[trial-assessment ${job.slice(0, 8)}] ${percent ? `${percent}% ` : ""}${message}`);
}

export function readAssessmentProgress(job: string | null) {
  const result = job ? jobs.get(job) : undefined;
  return result && Date.now() - result.updatedAt <= 15 * 60_000 ? result : null;
}
