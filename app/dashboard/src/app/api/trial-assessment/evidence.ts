import fs from "node:fs";
import path from "node:path";
import { indexedMedoidAnnotations, medoidPackDir } from "../_lib/clusterPaths";
import { createHash } from "node:crypto";
import { parse } from "yaml";
import { assessmentArchive } from "./archiveIdentity";
import { readClusteringSnapshot } from "../_lib/clusteringSnapshot";
import { RECORDS_DIR } from "../_lib/esminiTrajectory";
import { readResultRunDirectory, resolveResultsBatchDir } from "../_lib/resultsBatchDir";
import { readEvidenceFile } from "../_lib/trialEvidenceFiles";
import { runArtifactPath } from "../_lib/runArtifactPaths";

const RUN_NAME = /^\d+_cluster(?:_s=-?[\d.]+)?$/;

function manifestIndexesTrial(root: string, batch: string, ego: string, trial: string) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8")) as {
      batch_id?: unknown; ego_name?: unknown; clusters?: Array<{ trial_id?: unknown; label?: unknown;
        batch_id?: unknown; trial_index?: unknown; action_annotations?: { path?: unknown; sha256?: unknown } }>;
    };
    if (String(manifest.batch_id) !== batch) return false;
    if (typeof manifest.ego_name === "string" && manifest.ego_name !== ego) return false;
    const entry = manifest.clusters?.find((row) => String(row?.trial_id) === trial);
    const label = String(entry?.label);
    if (!entry) return null;
    indexedMedoidAnnotations(root, label, trial, entry.action_annotations?.path);
    return entry;
  } catch {
    return false;
  }
}

/** Equivalent copies must point to the same recording and verified annotation bytes. */
export function assessmentRunForTrial(repository: string, batch: string, ego: string, trial: string, preferred: string) {
  if (!/^[\w-]+$/.test(ego) || !/^\d+$/.test(batch) || typeof preferred !== "string") return preferred;
  const results = path.join(repository, "results");
  const preferredRoot = readResultRunDirectory(results, batch, ego, preferred);
  if (preferredRoot && manifestIndexesTrial(preferredRoot, batch, ego, trial)) return preferred;
  const selected = assessmentArchive(repository, batch, ego, preferred, trial);
  if (!selected) return preferred;

  try {
    const matches = fs.readdirSync(resolveResultsBatchDir(repository, batch, ego)).sort()
      .filter((run) => RUN_NAME.test(run) && run !== preferred)
      .flatMap((run) => {
        const root = readResultRunDirectory(results, batch, ego, run);
        if (!root || assessmentArchive(repository, batch, ego, run, trial)?.sha256 !== selected.sha256) return [];
        const entry = manifestIndexesTrial(root, batch, ego, trial);
        if (!entry || !indexedAnnotations(repository, batch, trial, ego, run).length) return [];
        return [{ run, entry }];
      });
    if (matches.length <= 1) return matches[0]?.run ?? preferred;
    const key = ({ entry }: (typeof matches)[number]) => JSON.stringify([
      String(entry.batch_id), String(entry.trial_index), entry.action_annotations?.sha256,
    ]);
    return matches.every((match) => /^\d+$/.test(String(match.entry.batch_id)) &&
      /^\d+$/.test(String(match.entry.trial_index)) && key(match) === key(matches[0]))
      ? matches[0].run : preferred;
  } catch {
    return preferred;
  }
}

export function indexedAnnotations(repository: string, batch: string, trial: string, ego: string, run: string) {
  if (!/^\d+_cluster(?:_s=-?[\d.]+)?$/.test(run) || !/^[\w-]+$/.test(ego)) return [];
  try {
    const root = readResultRunDirectory(path.join(repository, "results"), batch, ego, run);
    if (!root) return [];
    const { manifest } = readClusteringSnapshot(root);
    if (!manifest || String(manifest.batch_id) !== batch ||
        (typeof manifest.ego_name === "string" && manifest.ego_name !== ego) ||
        !Array.isArray(manifest.clusters)) return [];
    const entry = manifest.clusters.find((row) => String(row?.trial_id) === trial);
    const label = String(entry?.label);
    const file = indexedMedoidAnnotations(root, label, trial, entry?.action_annotations?.path);
    const bytes = readEvidenceFile(root, file);
    if (createHash("sha256").update(bytes).digest("hex") !== entry.action_annotations.sha256) return [];
    const document = parse(bytes.toString("utf8"));
    if (document?.schema_version !== "action-annotations/v1" || String(document.trial_id) !== trial ||
        !Array.isArray(document.annotations)) return [];
    const query = new URLSearchParams({ batch, trial, ego, run, cluster: label });
    type Annotation = { actor?: { name?: string }; evidence?: { status?: string }; verb?: string;
      short_label?: string; start_time?: number; end_time?: number };
    return document.annotations.flatMap((item: Annotation) => item?.evidence?.status === "derived" &&
      typeof item.actor?.name === "string" && typeof item.verb === "string" && typeof item.short_label === "string" &&
      Number.isFinite(item.start_time) ? [{
        actor: item.actor.name, verb: item.verb, label: item.short_label, time_s: item.start_time,
        end_s: Number.isFinite(item.end_time) && item.end_time! >= item.start_time! ? item.end_time : undefined,
        source: `/api/replayer-evidence?${query}`,
      }] : []);
  } catch {
    return [];
  }
}

export type EvidenceFact = {
  id: string; kind: string; label: string; status: string; actors: string[];
  time_s: number | null; source: string | null;
  end_s?: number;
};

export const COLLISION_EXPLANATION_RATES = {
  "gpt-6-luna": { input: 0.10, output: 0.50 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.50 },
} as const;

export function explanationContext(facts: EvidenceFact[]) {
  const hasContact = facts.some(({ kind }) => kind === "contact");
  const observations = facts.filter(({ kind }) => kind === (hasContact ? "contact" : "interaction"));
  if (!observations.length) return [];
  const related = facts.filter((fact) => observations.some((event) => {
    if (!fact.actors.length || !fact.actors.every((actor) => event.actors.includes(actor)) ||
        fact.time_s === null || event.time_s === null) return false;
    const secondsBefore = event.time_s - fact.time_s;
    return (fact.kind === "motion" && secondsBefore >= 0 &&
      (secondsBefore <= 3 || (fact.end_s ?? fact.time_s) >= event.time_s)) ||
      (["contributor", "archived_geometry", "archived_action_context"].includes(fact.kind) && secondsBefore >= -0.0001 && secondsBefore <= 6);
  }));
  return [...observations, ...related].slice(0, 24)
    .map(({ id, kind, label, actors, time_s, status, end_s }) => ({ id, kind, label, actors, time_s, status, end_s }));
}

export type CitedExplanation = {
  kind: "observed" | "interpretation" | "conditional";
  text: string;
  evidence_ids: string[];
};

export function interpretReview(value: unknown, context: ReturnType<typeof explanationContext>) {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 3) return null;
  const entries = value as Record<string, unknown>;
  const byId = new Map(context.map((fact) => [fact.id, fact]));
  const hasContact = context.some(({ kind }) => kind === "contact");
  const result: CitedExplanation[] = [];
  for (const kind of ["observed", "interpretation", "conditional"] as const) {
    const entry = entries[kind] as { text?: unknown; evidence_ids?: unknown } | null;
    if (kind === "conditional" && entry === null) {
      if (context.some((fact) => fact.kind === "response")) return null;
      continue;
    }
    if (!entry || typeof entry !== "object" || Object.keys(entry).length !== 2 ||
        typeof entry.text !== "string" || entry.text.length < 12 || entry.text.length > 320 ||
        /[\d%<>\[\]\r\n]|https?:|\b(?:fault|liab\w*|negligen\w*|certif\w*|responsib\w*|viola\w*|right.of.way|detected|perceived|intended|should|must)\b/i.test(entry.text) ||
        !Array.isArray(entry.evidence_ids) || entry.evidence_ids.length < 1 || entry.evidence_ids.length > 3 ||
        new Set(entry.evidence_ids).size !== entry.evidence_ids.length) return null;
    const sources = entry.evidence_ids.map((id) => typeof id === "string" ? byId.get(id) : undefined);
    if (sources.some((source) => !source)) return null;
    const kinds = sources.map((source) => source!.kind);
    if (kind === "observed" && !kinds.includes(hasContact ? "contact" : "interaction")) return null;
    if (kind === "interpretation" && !kinds.some((k) => ["motion", "contributor", "archived_geometry", "archived_action_context"].includes(k))) return null;
    if (kind !== "conditional" && kinds.includes("response")) return null;
    if (kind === "conditional" && (!kinds.every((k) => k === "response") ||
        !/\b(?:modeled|modelled|simulated|assumed|hypothetical)\b/i.test(entry.text))) return null;
    if (kind === "conditional" && sources.some((source) => source!.id.startsWith("grid:"))) {
      const score = /^grid:([^:]+):/.exec(sources[0]!.id);
      if (!score || sources.length !== 2 || !sources.every((source) => source!.id.startsWith(`grid:${score[1]}:`))) return null;
    }
    if (kind === "interpretation" && /\b(?:simultaneously|at the same time)\b/i.test(entry.text)) {
      const motions = sources.flatMap((source) => source?.kind === "motion" && source.time_s !== null &&
        source.end_s !== undefined ? [{ ...source, start: source.time_s, end: source.end_s }] : []);
      if (!motions.some((a) => motions.some((b) => a.actors[0] !== b.actors[0] &&
        Math.max(a.start, b.start) < Math.min(a.end, b.end)))) return null;
    }
    if (kind === "interpretation" && /\b(?:larger|greater|more)\b[^.;]{0,28}\b(?:lateral|sideways)\b/i.test(entry.text) &&
      !sources.some((source) => source?.kind === "contributor" && source.label.includes("contributed the larger measured lateral movement"))) return null;
    if (!hasContact && /\b(?:collided|crashed|struck|impact occurred|collision occurred|made contact)\b/i.test(entry.text)) return null;
    result.push({ kind, text: entry.text, evidence_ids: entry.evidence_ids });
  }
  return result;
}

export function clearanceSamples(context: string) {
  const blocks: string[] = [];
  for (const line of context.split(/\r?\n/)) {
    if (/^- At t=/.test(line)) blocks.push(line);
    else if (blocks.length && /^\s+- /.test(line)) blocks[blocks.length - 1] += ` ${line.trim()}`;
  }
  return blocks.flatMap((line) => {
    const time = /^- At t=(\d+(?:\.\d+)?) s,/.exec(line);
    const primary = line.split(/;\s+[^;]*\(secondary/i)[0];
    const actor = /\b(?!Pair\b)([\w-]+) azimuth relative to Ego heading=/.exec(primary);
    const clearance = /minimum distance between vehicle boundaries=(\d+(?:\.\d+)?) m/.exec(primary);
    const action = /\bEgo begins (acceleration|deceleration)\b/.exec(primary);
    const ahead = /\((\d+(?:\.\d+)?) m ahead of ego,/.exec(primary);
    const speed = /\b(?:ego speed|Ego: speed)=(\d+(?:\.\d+)?) m\/s/.exec(primary);
    return time && actor && clearance
      ? [{ time_s: Number(time[1]), target: actor[1], clearance_m: Number(clearance[1]),
          ...(action && ahead && speed ? { action_context: `Ego began ${action[1]} at ${speed[1]} m/s while ${actor[1]} was ${ahead[1]} m ahead; body clearance was ${clearance[1]} m` } : {}) }]
      : [];
  }).slice(0, 100);
}

export type ReplaySample = [number, number, number, number];

export type GeometryCheck = {
  status: "verified" | "unverified";
  reason?: string;
  source?: string;
  sha256?: string;
  reference_point?: "box_center";
};

function angleDifference(left: number, right: number) {
  return Math.abs(Math.atan2(Math.sin(left - right), Math.cos(left - right)));
}

/** Read esmini's unlabeled trailing fields: center offsets, then width and length. */
export function inspectEsminiCsv(csv: string, actors: Record<string, ReplaySample[]>): {
  footprints?: Record<string, { width: number; length: number }>;
  check: GeometryCheck;
} {
  const lines = csv.split(/\r?\n/).filter((line) => line.trim());
  const start = lines[0]?.startsWith("Version:") ? 1 : 0;
  const header = lines[start]?.split(",").map((cell) => cell.trim());
  if (!header || !["time", "name", "x", "y", "h"].every((key) => header.includes(key))) {
    return { check: { status: "unverified", reason: "The esmini source is missing pose columns." } };
  }
  const column = Object.fromEntries(header.map((key, index) => [key, index]));
  const samples = new Map<string, { time: number; x: number; y: number; h: number; ox: number; oy: number; width: number; length: number }[]>();
  for (const line of lines.slice(start + 1)) {
    const cells = line.split(",").map((cell) => cell.trim());
    if (cells.length < header.length + 5) {
      return { check: { status: "unverified", reason: "The exporter did not record a pose reference point or vehicle dimensions." } };
    }
    const tail = cells.slice(header.length, header.length + 5).map(Number);
    const row = {
      time: Number(cells[column.time]), x: Number(cells[column.x]), y: Number(cells[column.y]),
      h: Number(cells[column.h]), ox: tail[0], oy: tail[1], width: tail[3], length: tail[4],
    };
    if (!Object.values(row).every(Number.isFinite)) {
      return { check: { status: "unverified", reason: "The esmini source has a non-numeric pose or dimension." } };
    }
    const name = cells[column.name];
    samples.set(name, [...(samples.get(name) ?? []), row]);
  }
  const replayNames = Object.keys(actors).filter((name) => actors[name].length);
  if (!replayNames.length || replayNames.some((name) => !samples.has(name))) {
    return { check: { status: "unverified", reason: "Actor names in the esmini source do not match the replay." } };
  }
  const footprints: Record<string, { width: number; length: number }> = {};
  for (const name of replayNames) {
    const rows = samples.get(name)!;
    if (rows.some((row) => Math.abs(row.ox) > 1e-3 || Math.abs(row.oy) > 1e-3)) {
      return { check: { status: "unverified", reason: "The exporter did not identify the pose as the box center." } };
    }
    const { width, length } = rows[0];
    if (!(width > 0 && width <= 10 && length > 0 && length <= 30) ||
        rows.some((row) => Math.abs(row.width - width) > 0.01 || Math.abs(row.length - length) > 0.01)) {
      return { check: { status: "unverified", reason: "Vehicle dimensions are missing or inconsistent in the esmini source." } };
    }
    for (const [time, x, y, yaw] of actors[name]) {
      const row = rows.find((item) => Math.abs(item.time - time) <= 1e-3);
      if (!row || Math.hypot(row.x - x, row.y - y) > 0.05 || angleDifference(yaw, row.h) > 0.02) {
        return { check: { status: "unverified", reason: "Replay poses are not time-aligned with the esmini source." } };
      }
    }
    footprints[name] = { width, length };
  }
  return { footprints, check: { status: "verified", reference_point: "box_center" } };
}

export function boundTrialInputs(repository: string, batch: string, trial: string, ego: string, run: string, motionHash: string, hasIndexedAnnotations = false, actors?: Record<string, ReplaySample[]>) {
  if (!/^\d+_cluster(?:_s=-?[\d.]+)?$/.test(run) || !/^[\w-]+$/.test(ego)) return {};
  const root = readResultRunDirectory(path.join(repository, "results"), batch, ego, run);
  if (!root) return {};
  try {
    const { manifest } = readClusteringSnapshot(root);
    if (!manifest || String(manifest.batch_id) !== batch ||
        (typeof manifest.ego_name === "string" && manifest.ego_name !== ego)) return {};
    const result: { outcome?: boolean; verified_footprints?: Record<string, { width: number; length: number }>;
      geometry_check?: GeometryCheck;
      medoid_context?: { source: string; sha256: string; samples: ReturnType<typeof clearanceSamples> } } = {};
    const cluster = Array.isArray(manifest.clusters)
      ? manifest.clusters.find((row) => String(row?.trial_id) === trial) : undefined;
    if (hasIndexedAnnotations && Array.isArray(manifest.clusters)) {
      const label = String(cluster?.label);
      if (/^\d+$/.test(label)) {
        try {
          const bytes = readEvidenceFile(root, path.join(medoidPackDir(path.join(root, `cluster${label}`), trial), "processed/context_medoid.md"), 128 * 1024);
          const query = new URLSearchParams({ batch, trial, ego, run, cluster: label, kind: "context" });
          result.medoid_context = { source: `/api/replayer-evidence?${query}`,
            sha256: createHash("sha256").update(bytes).digest("hex"), samples: clearanceSamples(bytes.toString("utf8")) };
        } catch { /* The indexed annotations remain usable without the optional medoid context. */ }
      }
    }
    try {
      const doc = JSON.parse(readEvidenceFile(root, runArtifactPath(root, "oddAllTrials"), 8 * 1024 * 1024).toString("utf8"));
      if (String(doc.batch_id) === batch && doc.folder === run && Array.isArray(doc.trials)) {
        const row = doc.trials.find((row: { trial_id: unknown }) => String(row.trial_id) === trial);
        if (typeof row?.passed === "boolean") result.outcome = row.passed;
      }
    } catch { /* Optional run export. */ }
    // The two-AV Batch 7 paper export has suffixed DAT identities whose
    // unsuffixed cache names can also refer to a different paper case.
    if (batch === "7" && ego === "ITRI" && run === "4_cluster_s=0.4804") {
      result.geometry_check = { status: "unverified", reason: "The paper recording has no verified exact CSV binding." };
      return result;
    }

    const csvBatch = Number(cluster?.batch_id);
    const csvIndex = Number(cluster?.trial_index);
    if (actors && Number.isInteger(csvBatch) && Number.isInteger(csvIndex)) {
      const source = `esmini_${csvBatch}_${csvIndex}.csv`;
      const csvPath = path.join(repository, RECORDS_DIR, source);
      if (!fs.existsSync(csvPath) || path.basename(csvPath) !== source) {
        result.geometry_check = { status: "unverified", reason: "Indexed esmini source was not found.", source };
      } else {
        const bytes = fs.readFileSync(csvPath);
        const inspected = inspectEsminiCsv(bytes.toString("utf8"), actors);
        result.geometry_check = { ...inspected.check, source, sha256: createHash("sha256").update(bytes).digest("hex") };
        if (inspected.footprints) result.verified_footprints = inspected.footprints;
      }
    }
    const binding = result.geometry_check ? null : Array.isArray(manifest.trial_geometry)
      ? manifest.trial_geometry.find((entry) => String(entry?.trial_id) === trial && entry?.motion_sha256 === motionHash &&
          entry?.reference_point === "box_center" && typeof entry?.source === "string" && entry.source.trim())
      : null;
    if (binding?.actors && typeof binding.actors === "object") {
      const dimensions = Object.entries(binding.actors).flatMap(([name, obj]) => {
        const d = obj as { length?: number; width?: number } | null;
        return d && Number.isFinite(d.length) && Number.isFinite(d.width) &&
          d.length! > 0 && d.length! <= 30 && d.width! > 0 && d.width! <= 10
          ? [[name, { width: d.width!, length: d.length! }] as const] : [];
      });
      result.verified_footprints = Object.fromEntries(dimensions);
    }
    return result;
  } catch {
    return {};
  }
}
