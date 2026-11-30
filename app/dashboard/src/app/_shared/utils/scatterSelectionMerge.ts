/**
 * Selection helpers for Parameter + Projection scatterplots.
 * Left click and lasso add. Ctrl+left click removes one trial.
 */

export function addTrialIds(args: {
  currentIds: string[];
  reportedIds: string[];
  /** Role trials that must stay selected while Highlight mode is active. */
  lockedRoleIds?: string[];
}): string[] {
  const locked = new Set((args.lockedRoleIds ?? []).map(String));
  const next = new Set(args.currentIds.map(String));
  for (const id of locked) next.add(id);
  for (const id of args.reportedIds.map(String)) {
    if (id !== "") next.add(id);
  }
  return [...next];
}

/** Ctrl+left click removes one trial. Locked highlight roles stay selected. */
export function removeTrialId(args: {
  currentIds: string[];
  trialId: string;
  lockedRoleIds?: string[];
}): string[] {
  const locked = new Set((args.lockedRoleIds ?? []).map(String));
  const id = String(args.trialId);
  if (locked.has(id)) return [...new Set([...args.currentIds.map(String), ...locked])];
  return args.currentIds.map(String).filter((item) => item !== id);
}
