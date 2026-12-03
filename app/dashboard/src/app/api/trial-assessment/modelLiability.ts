import { allocationIndex } from "./allocationIndex";
import type { SelectedAnalysis } from "./selectedAnalysis";

const PDF_COPY = "https://www.rootlaw.com.tw/Attach/L-Doc/B040040001005200-1080412-6000-001.pdf";

type Pose = readonly [number, number, number, number];

export type MeasuredContact = {
  manner: "front_to_rear" | "sideswipe_same_direction";
  impact_type: "rear-end" | "side-swipe";
  striking: string | null;
  struck: string | null;
  description: string;
};

export type LaneChangeUnderway = { actor: string; other: string; headingChangeDeg: number };

function wrapDelta(radians: number) {
  let delta = radians;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  return delta;
}

/** A turn toward the other vehicle before contact is a lane change that has not finished crossing. */
export function measureLaneChangeUnderway(
  reference: string, other: string, contact: number, actors: Record<string, readonly Pose[]>,
): LaneChangeUnderway | undefined {
  const change = (name: string) => {
    const track = (actors[name] ?? []).filter(([time]) => time >= contact - 4 && time <= contact + .001);
    if (track.length < 2 || contact - track[0][0] < .6) return 0;
    let total = 0;
    for (let index = 1; index < track.length; index += 1) {
      if (track[index][0] - track[index - 1][0] > .5) return 0;
      total += wrapDelta(track[index][3] - track[index - 1][3]);
    }
    return total * 180 / Math.PI;
  };
  const referenceChange = change(reference);
  const otherChange = change(other);
  const turning = Math.abs(otherChange) >= Math.abs(referenceChange) ? other : reference;
  const straight = turning === other ? reference : other;
  const degrees = turning === other ? otherChange : referenceChange;
  const straightDegrees = turning === other ? referenceChange : otherChange;
  if (Math.abs(degrees) < 8 || Math.abs(degrees) < Math.abs(straightDegrees) + 5) return undefined;
  return { actor: turning, other: straight, headingChangeDeg: degrees };
}

export function laneChangeFromAnnotations(
  annotations: { actor?: { name?: string }; verb?: string; short_label?: string; start_time?: number; end_time?: number;
    measurements?: { key?: string; value?: number }[] }[],
  contact: number,
): LaneChangeUnderway | undefined {
  const turns = annotations.filter((item) => typeof item.verb === "string" && /turn/i.test(item.verb) &&
    typeof item.start_time === "number" && typeof item.end_time === "number" &&
    item.start_time < contact && contact - item.end_time <= 2.5);
  const turn = turns.sort((left, right) => right.end_time! - left.end_time!)[0];
  const degrees = turn?.measurements?.find((item) => item.key === "heading_change_deg")?.value;
  const partner = annotations.find((item) => item.actor?.name === turn?.actor?.name && item.verb === "collision")
    ?.short_label?.replace(/^Collision with /, "");
  if (!turn?.actor?.name || !partner || partner === turn.actor.name || typeof degrees !== "number" || Math.abs(degrees) < 8) return undefined;
  return { actor: turn.actor.name, other: partner, headingChangeDeg: degrees };
}

function speedAt(track: readonly Pose[], time: number) {
  const index = track.findIndex(([sample]) => Math.abs(sample - time) <= .001);
  const pose = track[index];
  const previous = track[index - 1];
  if (!pose || !previous || time - previous[0] > .250000001 || pose[0] <= previous[0]) return undefined;
  return Math.hypot(pose[1] - previous[1], pose[2] - previous[2]) / (pose[0] - previous[0]);
}

export function measureReplayContact(
  reference: string, other: string, contact: number, actors: Record<string, readonly Pose[]>,
): MeasuredContact | undefined {
  const anchorTrack = actors[reference] ?? [];
  const targetTrack = actors[other] ?? [];
  const anchor = anchorTrack.find(([time]) => Math.abs(time - contact) <= .001);
  const target = targetTrack.find(([time]) => Math.abs(time - contact) <= .001);
  if (!anchor || !target) return undefined;
  const dx = target[1] - anchor[1], dy = target[2] - anchor[2];
  const forward = dx * Math.cos(anchor[3]) + dy * Math.sin(anchor[3]);
  const left = -dx * Math.sin(anchor[3]) + dy * Math.cos(anchor[3]);
  const azimuth = Math.atan2(left, forward) * 180 / Math.PI;
  const behind = Math.abs(azimuth) > 120;
  const beside = Math.abs(azimuth) > 60 && Math.abs(azimuth) <= 120;
  const alignment = Math.cos(anchor[3] - target[3]);
  const sameDirection = alignment >= .94;
  const referenceSpeed = speedAt(anchorTrack, contact);
  const otherSpeed = speedAt(targetTrack, contact);
  const rear = forward < 0 ? other : reference;
  const rearSpeed = rear === other ? otherSpeed : referenceSpeed;
  const frontSpeed = rear === other ? referenceSpeed : otherSpeed;
  const previous = anchorTrack[anchorTrack.indexOf(anchor) - 1];
  const previousOther = previous && targetTrack.find(([time]) => Math.abs(time - previous[0]) <= .001);
  const closingRate = previous && previousOther && anchor[0] > previous[0]
    ? (Math.hypot(previousOther[1] - previous[1], previousOther[2] - previous[2]) - Math.hypot(dx, dy)) / (anchor[0] - previous[0])
    : undefined;
  const speedsKnown = rearSpeed !== undefined && frontSpeed !== undefined;
  const rearFaster = speedsKnown && rearSpeed > frontSpeed + .05;
  const gapClosing = closingRate !== undefined && closingRate > .05;
  const rearEnd = sameDirection && behind && gapClosing && rearFaster;
  const sideSwipe = sameDirection && (beside || (behind && speedsKnown && !rearFaster));
  if (!rearEnd && !sideSwipe) return undefined;
  const speeds = referenceSpeed !== undefined && otherSpeed !== undefined
    ? ` ${reference} is at ${referenceSpeed.toFixed(2)} m/s and ${other} at ${otherSpeed.toFixed(2)} m/s.` : "";
  const closing = closingRate !== undefined
    ? ` The center gap is ${closingRate > 0 ? "closing" : "opening"} at ${Math.abs(closingRate).toFixed(2)} m/s.` : "";
  const place = `${other} was ${Math.abs(forward).toFixed(2)} m ${forward < 0 ? "behind" : "ahead of"} and ` +
    `${Math.abs(left).toFixed(2)} m to the ${left < 0 ? "right" : "left"} of ${reference}`;
  return rearEnd ? {
    manner: "front_to_rear", impact_type: "rear-end", striking: rear, struck: rear === other ? reference : other,
    description: `Contact between ${reference} and ${other}. ${place}, measured center to center along its heading.` +
      `${speeds}${closing} ${rear} is behind, faster, and closing, so ${rear} rear-ends ${rear === other ? reference : other}.`,
  } : {
    manner: "sideswipe_same_direction", impact_type: "side-swipe", striking: null, struck: null,
    description: `Contact between ${reference} and ${other}. ${place}, measured center to center along its heading.` +
      `${speeds}${closing} The vehicles are moving the same way and the contact is a side-swipe.`,
  };
}

export function replayRuleContradictions(analysis: SelectedAnalysis, actors: Record<string, readonly Pose[]>) {
  const contact = analysis.verified_contacts.length === 1 ? analysis.verified_contacts[0] : undefined;
  const pair = analysis.facts.find(({ id, kind }) => id === contact?.fact_id && kind === "contact")?.actors;
  if (!contact || pair?.length !== 2) return [];
  const [left, right] = pair.map((actor) =>
    (actors[actor] ?? []).filter(([time]) => time >= contact.sampled_time_s - 1 && time <= contact.sampled_time_s + .001));
  const rightByTime = new Map(right.map((pose) => [pose[0], pose]));
  const samples = left.flatMap((pose) => {
    const other = rightByTime.get(pose[0]);
    return other ? [[pose, other] as const] : [];
  });
  if (samples.length < 4 || samples.at(-1)![0][0] - samples[0][0][0] < .6 ||
      contact.sampled_time_s - samples.at(-1)![0][0] > .11 ||
      samples.some(([pose], i) => i > 0 && pose[0] - samples[i - 1][0][0] > .25)) return [];

  const forwardMotion = (a: Pose, b: Pose) => {
    const dx = b[1] - a[1], dy = b[2] - a[2];
    return (dx * Math.cos(a[3]) + dy * Math.sin(a[3])) >= .4 * (b[0] - a[0]) &&
      Math.abs(-dx * Math.sin(a[3]) + dy * Math.cos(a[3])) <= .36 * Math.hypot(dx, dy);
  };
  if (samples.slice(1).some((pair, i) => pair.some((pose, side) => !forwardMotion(samples[i][side], pose)))) return [];
  if (samples.every(([a, b]) => Math.cos(a[3] - b[3]) >= .94)) return ["opposing_paths"];
  if (samples.every(([a, b]) => Math.cos(a[3] - b[3]) <= -.94)) return ["same_direction_multilane"];
  return [];
}

export function combinedLiabilityEvidence(
  analysis: SelectedAnalysis, recordedCollision?: boolean, _contradictedChecks: readonly string[] = [],
  measuredContact?: MeasuredContact, laneChange?: LaneChangeUnderway,
) {
  const { facts, contacts } = replayEvidence(analysis);
  const rows = allocationIndex().rows.map(({ id, section, item, page, when, text, shares, statute }) =>
    ({ id, section, item, page, when, text, shares, statute }));
  return {
    trial: analysis.trial_id, actors: Object.keys(analysis.actor_coverage), recordedCollision,
    contacts: contacts.map((contact) => ({
      time_s: contact.sampled_time_s,
      actors: facts.find(({ id }) => id === contact.fact_id)?.actors ?? [],
    })),
    rows, measuredContact, laneChange,
  };
}

export function validateCombinedLiability(output: unknown, evidence: ReturnType<typeof combinedLiabilityEvidence>,
  onInvalid?: (reason: string) => void, _preserveValidSummary = false, pageCount = 27) {
  const reject = (reason: string): null => { onInvalid?.(reason); return null; };
  const value = output as {
    reason: string;
    missing: string[];
    shares?: { actor: string; percentage: number }[];
    roles?: Record<string, string>;
    allocation?: { id?: string; item: string; page: number };
  } | null;
  const shortText = (text: unknown, max: number) => typeof text === "string" && Boolean(text.trim()) && text.length <= max;
  const expectedContact = evidence.contacts.length ? "verified" : evidence.recordedCollision === false ? "no_contact" : "unknown";
  if (!value || !shortText(value.reason, 450) || !Array.isArray(value.missing) ||
      value.missing.some((item) => !shortText(item, 180))) return reject("Reason or missing evidence");
  const contactActors = evidence.contacts.find((contact) => contact.actors.length === 2)?.actors ?? [];
  const pair = contactActors.length === 2 ? new Set(contactActors) : null;
  const rawShares = "shares" in value ? value.shares : [];
  if (!Array.isArray(rawShares)) return reject("Share format");
  const parsedShares = rawShares.flatMap((entry) => {
    if (!entry || typeof entry.actor !== "string" || !Number.isInteger(entry.percentage) || entry.percentage < 0 || entry.percentage > 100) return [];
    return [{ actor: entry.actor, percentage: entry.percentage }];
  });
  const allocation = value.allocation;
  const roles = value.roles;
  const row = evidence.rows.find((item) => item.id === allocation?.id);
  const cited = typeof allocation?.id === "string" && allocation.id.length > 0;
  const matched = !!row && !!roles && allocation?.item === row.item && allocation.page === row.page &&
    allocation.page >= 1 && allocation.page <= pageCount && parsedShares.length === row.shares.length &&
    !!pair && parsedShares.every(({ actor }) => pair.has(actor)) &&
    new Set(parsedShares.map(({ actor }) => actor)).size === parsedShares.length &&
    row.shares.every((part) => {
      const actor = roles[part.actor];
      return typeof actor === "string" && parsedShares.some((share) => share.actor === actor && share.percentage === part.percentage);
    }) && new Set(row.shares.map((part) => roles[part.actor])).size === row.shares.length;
  if ((rawShares.length > 0 || cited) && (parsedShares.length !== rawShares.length || !matched)) return reject("Share does not match one index row");
  const common = {
    reason: value.reason, missing: value.missing, contact_status: expectedContact,
    candidate_validation: { status: "complete" as "complete" | "partial", rejected_branches: [] as string[] },
    schema_version: "model-liability-review/v2" as const,
    duties: [] as { id: string; label?: string; url?: string }[],
  };
  if (!matched || !row || !allocation || !roles) {
    return { ...common, status: "insufficient_evidence" as const, shares: [], allocation: undefined, roles: undefined };
  }
  return {
    ...common, status: "assigned" as const, shares: parsedShares, roles,
    allocation: { id: row.id, item: row.item, page: row.page, text: row.text, statute: row.statute,
      url: `${PDF_COPY}#page=${row.page}` },
  };
}

type LegacyRow = {
  id: string;
  checks: string[];
  shares: { A: number; B: number };
  roleConstraint: { A: string; B: string } | null;
  sources: { duties: { id: string }[]; allocation: { item: string; page: number; excerpt: string; url: string } };
};

export function modelLiabilityEvidence(analysis: SelectedAnalysis) {
  return { trial: analysis.trial_id, ...replayEvidence(analysis), rows: [] as LegacyRow[] };
}

function replayEvidence(analysis: SelectedAnalysis) {
  const facts = analysis.facts.filter(({ status, kind }) => status === "derived" &&
    ["contact", "interaction", "motion", "contributor", "sampled_overlap"].includes(kind));
  return { contacts: analysis.verified_contacts, facts: facts.map((fact) => ({
    ...fact, time_s: analysis.verified_contacts.find(({ fact_id }) => fact_id === fact.id)?.sampled_time_s ?? fact.time_s,
  })) };
}

export function validateModelLiability(output: unknown, evidence: ReturnType<typeof modelLiabilityEvidence>) {
  const value = output as {
    status: string; row_id: string | null; roles: { A: string; B: string } | null;
    shares: { actor: string; percentage: number }[];
    reason: string; fact_ids: string[]; source_ids: string[]; missing: string[];
  } | null;
  if (!value || typeof value.reason !== "string" || !value.reason.trim() || value.reason.length > 450 ||
      !Array.isArray(value.fact_ids) || value.fact_ids.length > 4 ||
      !Array.isArray(value.source_ids) || value.source_ids.length > 6 ||
      !Array.isArray(value.missing) || value.missing.length > 6 ||
      value.missing.some((item) => typeof item !== "string" || !item.trim() || item.length > 180)) return null;
  const allDuties = evidence.rows.flatMap(({ sources }) => sources.duties);
  if (value.source_ids.some((id) => !allDuties.some((duty) => duty.id === id))) return null;
  const facts = evidence.facts.filter(({ id }) => value.fact_ids.includes(id));
  if (facts.length !== value.fact_ids.length || (!facts.length && evidence.facts.length)) return null;
  const review = { schema_version: "model-liability-review/v1" as const, reason: value.reason, facts, missing: value.missing };
  if (value.status === "insufficient_evidence" && value.row_id === null && value.roles === null &&
      Array.isArray(value.shares) && value.shares.length === 0) {
    return { ...review, status: "insufficient_evidence" as const, shares: [],
      duties: allDuties.filter(({ id }, index) => value.source_ids.includes(id) && allDuties.findIndex((d) => d.id === id) === index) };
  }

  const row = evidence.rows.find(({ id }) => id === value.row_id);
  const roles = value.roles;
  if (value.status !== "conditional_split" || !row || !roles || roles.A === roles.B ||
      (row.roleConstraint && (roles.A !== row.roleConstraint.A || roles.B !== row.roleConstraint.B)) ||
      !value.missing.length || !value.source_ids.length || !Array.isArray(value.shares) || value.shares.length !== 2 ||
      !value.source_ids.every((id) => row.sources.duties.some((duty) => duty.id === id)) ||
      !evidence.contacts.some(({ fact_id }) => evidence.facts.some(({ id, actors }) =>
        id === fact_id && actors.length === 2 && actors.includes(roles.A) && actors.includes(roles.B))) ||
      !facts.some(({ kind, actors }) => kind !== "contact" && actors.length > 0 &&
        actors.every((actor) => actor === roles.A || actor === roles.B))) return null;
  const shares = [{ actor: roles.A, percentage: row.shares.A }, { actor: roles.B, percentage: row.shares.B }];
  if (!shares.every(({ actor, percentage }) => value.shares.some((share) =>
    share?.actor === actor && share.percentage === percentage))) return null;
  return { ...review, status: "conditional_split" as const, shares, sources: row.sources,
    requiredChecks: ["applicable_jurisdiction", "applicable_rule_version", "applicable_speed_limit", ...row.checks], duties: row.sources.duties.filter(({ id }) => value.source_ids.includes(id)) };
}
