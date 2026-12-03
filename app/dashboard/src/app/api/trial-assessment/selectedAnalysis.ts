import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isMap, isScalar, parse, parseDocument, stringify } from "yaml";
import { readScopedReport } from "../collision-assessments/store";
import { resolveClusterArtifact, trialPackDir } from "../_lib/clusterPaths";
import { runSourceDir } from "../_lib/runArtifactPaths";
import { readClusteringSnapshot, snapshotTrialLabels } from "../_lib/clusteringSnapshot";
import { readResultRunDirectory } from "../_lib/resultsBatchDir";
import { readEvidenceFile } from "../_lib/trialEvidenceFiles";
import { allocationIndex } from "./allocationIndex";
export type SelectedAnalysisIdentity = { batch: string; ego: string; run: string; trial: string; archive: string; clustering: string };

type LegacyAnalysis = {
  path: string; sha256: string; run: string; clock_mapping: "matching_zero_offset";
  decision_timeline: NonNullable<ReturnType<typeof adaptMedoidTimeline>>;
};

export type SelectedAnalysis = {
  schema_version: "selected-trial-analysis/v1";
  trial_id: string;
  clock: { unit: "s"; origin: "selected_replay"; motion_sha256: string };
  actor_coverage: Record<string, { start_s: number; end_s: number; sample_count: number }>;
  contact_status: "verified" | "unavailable";
  verified_contacts: { fact_id: string; sampled_time_s: number }[];
  markers: { id: string; fact_id: string; time_s: number; label: string }[];
  facts: { id: string; kind: string; label: string; actors: string[]; status: string; time_s?: number | null }[];
  legacy?: LegacyAnalysis | null;
  trial_timeline?: { model?: string; events: SelectedAnalysis["markers"] };
  single_trial_interpretation?: Partial<SelectedAnalysis>;
  liability_analysis?: unknown;
  conflict_metrics?: Record<string, unknown>;
  outcome?: "collision" | "safe" | "unknown";
  decision_timeline?: { timestamp: number; description: string }[];
  motive_summary?: string;
  agent_interactions?: { agent: string; resolution: string }[];
  collision_detail?: Record<string, unknown>;
  open_questions?: string[];
};

export function validateMedoidTimeline(output: unknown, start: number, end: number, contact?: number) {
  const data = output as Partial<SelectedAnalysis> | null;
  const entries = data?.decision_timeline;
  if (!Array.isArray(entries) || entries.length < 6 || entries.length > 15) return null;
  const outcome = contact ?? end;
  if (entries.some((row, i) => !row || !Number.isFinite(row.timestamp) ||
      row.timestamp < start - .001 || (i < entries.length - 1 && row.timestamp >= outcome - .01) ||
      (i > 0 && row.timestamp - entries[i - 1].timestamp < .01) ||
      typeof row.description !== "string" || !row.description.trim() || row.description.length > 500)) return null;
  const last = entries.at(-1)!;
  // Medoid prose may round its outcome stamp to tenths. Keep the replay clock authoritative.
  if (Math.abs(last.timestamp - outcome) > .050001 ||
      (contact !== undefined && !/collid|collision|contact|impact|side[- ]?swip|rear[- ]?end|strikes?|hits?|\bmeets\b/i.test(last.description))) return null;
  return entries.map(({ timestamp, description }, i) => ({
    id: `interpretation-${i}`, fact_id: "", time_s: i === entries.length - 1 ? outcome : Math.max(start, timestamp),
    label: description.trim(),
  }));
}

export function liabilityTrialContext(analysis: SelectedAnalysis) {
  const contact = analysis.verified_contacts[0]?.sampled_time_s;
  if (!Number.isFinite(contact)) return null;
  const contactIds = new Set(analysis.verified_contacts.map(({ fact_id }) => fact_id));
  const actors = new Set(analysis.facts.filter(({ id }) => contactIds.has(id)).flatMap(({ actors }) => actors));
  const window = (time: number) => time >= contact - 6 && time <= contact + 1e-8;
  return {
    verified_contacts: analysis.verified_contacts,
    nearby_facts: analysis.facts.filter((fact) => fact.status === "derived" &&
      (fact.kind === "contributor" || fact.kind === "archived_geometry" || fact.kind === "archived_action_context") &&
      typeof fact.time_s === "number" && window(fact.time_s) && fact.actors.every((actor) => actors.has(actor)))
      .slice(0, 6).map(({ id, kind, label, time_s }) => ({ id, kind, time_s, label: label.slice(0, 180) })),
    recent_replay_markers: analysis.markers.filter(({ time_s, fact_id }) => window(time_s) && !contactIds.has(fact_id))
      .slice(-6).map(({ id, time_s, label }) => ({ id, time_s, label: label.slice(0, 140) })),
    selected_trial_timeline: analysis.trial_timeline?.events ?? [],
  };
}

export function adaptMedoidTimeline(document: unknown, trial: string, start: number, end: number) {
  const card = document as {
    trial_id?: unknown; time_origin?: unknown; clip_start_esmini_s?: unknown;
    decision_timeline?: { timestamp?: unknown; description?: unknown; why?: unknown }[];
  } | null;
  if (String(card?.trial_id) !== trial || card?.time_origin !== "payload_observation_clip" ||
      card?.clip_start_esmini_s !== 0 || !Array.isArray(card.decision_timeline)) return null;
  return card.decision_timeline.flatMap(({ timestamp, description, why }) =>
    typeof timestamp === "number" && Number.isFinite(timestamp) && timestamp >= start && timestamp <= end &&
      typeof description === "string"
      ? [{ time_s: timestamp, description, interpretation: typeof why === "string" ? why : null,
           status: "legacy_interpretation" as const }]
      : []);
}

function selectedAnalysisLocation(repository: string, identity: SelectedAnalysisIdentity, trialSpecific = false) {
  const { batch, ego, run, trial } = identity;
  if (!/^\d{1,15}$/.test(trial)) throw new Error("Invalid selected trial");
  const root = readResultRunDirectory(path.join(repository, "results"), batch, ego, run);
  if (!root || fs.realpathSync(root) !== root) throw new Error("Unexpected run directory");
  const { manifest, document } = readClusteringSnapshot(root, identity.clustering);
  if (!manifest || String(manifest.batch_id) !== batch || (manifest.ego_name && manifest.ego_name !== ego)) {
    throw new Error("Different archived run");
  }
  const medoid = Array.isArray(manifest.clusters)
    ? manifest.clusters.find((row) => String(row.trial_id) === trial) : null;
  const label = String(medoid?.label ?? snapshotTrialLabels(document)?.[trial]);
  const isMedoid = medoid != null && /^\d+$/.test(label);
  const cluster = label === "-1" ? "noise" : /^\d+$/.test(label) ? `cluster${label}` : null;
  if (!cluster) throw new Error("The trial has no verified cluster assignment");
  const pack = trialPackDir(path.join(runSourceDir(root), cluster), trial, isMedoid);
  const folders = path.relative(root, path.join(pack, "output")).split(path.sep);
  const file = isMedoid ? trialSpecific ? `trial${trial}_medoid_analysis.yaml` : "medoid_analysis.yaml" : `trial${trial}_analysis.yaml`;
  const legacyFolders = isMedoid && !trialSpecific ? [cluster, "output"] : ["selected_trials", `trial_${trial}`, "output"];
  const legacyFile = isMedoid && !trialSpecific ? file : `trial_${trial}_analysis.yaml`;
  return { root, pack, folders, file, isMedoid, legacyFolders, legacyFile };
}

export function selectedTrialPack(repository: string, identity: SelectedAnalysisIdentity) {
  return selectedAnalysisLocation(repository, identity, true).pack;
}

export function publishSelectedInputs(repository: string, identity: SelectedAnalysisIdentity, stage: string) {
  const pack = selectedTrialPack(repository, identity);
  for (const name of ["raw/trajectory.csv", "raw/cluster.json", "processed/action.yaml", "processed/action_annotations.yaml",
    "processed/description.txt", "processed/map_overview.jpg", `processed/context_trial${identity.trial}.md`]) {
    if (!fs.statSync(path.join(stage, name)).isFile()) throw new Error("Incomplete selected trial inputs");
  }
  if (!fs.statSync(path.join(stage, "processed/snapshots")).isDirectory()) throw new Error("Missing BEV directory");
  fs.mkdirSync(path.dirname(pack), { recursive: true });
  if (fs.realpathSync(path.dirname(pack)) !== path.dirname(pack)) throw new Error("Unexpected cluster directory");
  if (!fs.existsSync(pack)) {
    try {
      fs.renameSync(stage, pack);
      return path.relative(repository, pack);
    } catch (error) {
      if (!fs.existsSync(pack)) throw error;
    }
  }
  // Existing medoid and Phase A packs keep their own source bytes. Save the
  // precise inputs of this analysis in a separate version below processed/.
  const parent = path.join(pack, "processed", "liability_inputs");
  fs.mkdirSync(parent, { recursive: true });
  if (fs.realpathSync(parent) !== parent) throw new Error("Unexpected selected input directory");
  const target = path.join(parent, randomUUID());
  fs.renameSync(stage, target);
  return path.relative(repository, target);
}

export function readPublishedTrialView(repository: string, identity: SelectedAnalysisIdentity) {
  try {
    const { root, folders, file } = selectedAnalysisLocation(repository, identity, true);
    const bytes = readEvidenceFile(root, path.join(root, ...folders, file));
    const doc = parse(bytes.toString("utf8")) as {
      trial_id?: unknown; outcome?: unknown;
      decision_timeline?: { timestamp?: unknown; description?: unknown }[];
      liability_analysis?: {
        contact_status?: unknown; collision_manner?: unknown; reason?: unknown; critical_event?: unknown;
        missing?: unknown; candidate_validation?: { rejected_branches?: unknown };
        shares?: { actor?: unknown; percentage?: unknown }[];
        allocation?: { id?: unknown; item?: unknown; page?: unknown };
      };
    } | null;
    if (!doc || String(doc.trial_id) !== identity.trial || !Array.isArray(doc.decision_timeline)) return null;
    const first = doc.decision_timeline[0]?.timestamp;
    const last = doc.decision_timeline.at(-1)?.timestamp;
    if (typeof first !== "number" || typeof last !== "number") return null;
    const timeline = validateMedoidTimeline(doc, first, last, doc.outcome === "collision" ? last : undefined);
    if (!timeline) return null;
    const liability = doc.liability_analysis;
    const reason = typeof liability?.reason === "string" ? liability.reason : undefined;
    const contactStatus = liability?.contact_status === "verified" || liability?.contact_status === "no_contact" ||
      liability?.contact_status === "unknown" ? liability.contact_status : "unknown";
    const missing = Array.isArray(liability?.missing) ? liability.missing.filter((item): item is string => typeof item === "string") : [];
    const rejected = Array.isArray(liability?.candidate_validation?.rejected_branches)
      ? liability.candidate_validation.rejected_branches.filter((item): item is string => typeof item === "string") : [];
    const shares = Array.isArray(liability?.shares) ? liability.shares.flatMap((entry) =>
      typeof entry?.actor === "string" && Number.isInteger(entry.percentage)
        ? [{ actor: entry.actor, percentage: entry.percentage as number }] : []) : [];
    const assigned = shares.length === 2 && shares[0].actor !== shares[1].actor &&
      shares.reduce((sum, entry) => sum + entry.percentage, 0) === 100;
    const item = liability?.allocation?.item;
    const page = liability?.allocation?.page;
    const rowId = liability?.allocation?.id;
    const indexRow = typeof rowId === "string" ? allocationIndex().rows.find((row) => row.id === rowId) : undefined;
    const allocation = assigned && typeof item === "string" && Number.isInteger(page)
      ? { ...(typeof rowId === "string" ? { id: rowId } : {}), item, page: page as number,
          ...(indexRow ? { text: indexRow.text, statute: indexRow.statute } : {}),
          url: `https://www.rootlaw.com.tw/Attach/L-Doc/B040040001005200-1080412-6000-001.pdf#page=${page}` }
      : undefined;
    return {
      trial: identity.trial,
      facts: [] as SelectedAnalysis["facts"],
      report_status: "saved" as const,
      liability_candidates: [],
      liability_review: reason ? {
        schema_version: "model-liability-review/v2" as const,
        status: assigned ? "assigned" as const : "insufficient_evidence" as const,
        reason,
        allocation,
        missing, shares: assigned ? shares : [],
        duties: [],
        candidate_validation: rejected.length
          ? { status: "partial" as const, rejected_branches: rejected }
          : { status: "complete" as const, rejected_branches: [] as string[] },
      } : undefined,
      analysis_artifact: {
        sha256: createHash("sha256").update(bytes).digest("hex"),
        contact_status: contactStatus,
        markers: [] as SelectedAnalysis["markers"],
        trial_timeline: timeline,
        replay_timeline: timeline,
        timeline_origin: "generated" as const,
        workflow: "selected_trial" as const,
      },
    };
  } catch {
    return null;
  }
}

export function readSelectedAnalysis(repository: string, identity: SelectedAnalysisIdentity, expectedSha: string | undefined, trialSpecific = false) {
  const { root, folders, file, isMedoid, legacyFolders, legacyFile } = selectedAnalysisLocation(repository, identity, trialSpecific);
  const canonical = path.join(root, ...folders, file);
  const olderMedoidReport = trialSpecific && isMedoid ? path.join(path.dirname(canonical), `trial${identity.trial}_analysis.yaml`) : null;
  const targets = [canonical, ...(olderMedoidReport ? [olderMedoidReport] : []), path.join(root, ...legacyFolders, legacyFile)];
  for (const target of targets) {
    try {
      return readBoundAnalysis(repository, root, target, identity, expectedSha);
    } catch { /* Older outputs can coexist in a medoid directory. */ }
  }
  throw new Error("No matching selected trial analysis");
}

function readBoundAnalysis(repository: string, root: string, target: string, identity: SelectedAnalysisIdentity, expectedSha?: string) {
  const bytes = readEvidenceFile(root, target);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (expectedSha !== undefined && sha256 !== expectedSha) {
    throw new Error("Selected trial analysis changed");
  }
  const doc = parse(bytes.toString("utf8"));
  const stored = doc?.schema_version === "selected-trial-analysis/v1" ? null :
    readScopedReport(repository, identity, sha256, "assessment") as { selected_analysis?: SelectedAnalysis & { identity: SelectedAnalysisIdentity } } | null;
  const record = (stored?.selected_analysis ?? doc) as SelectedAnalysis & { identity: SelectedAnalysisIdentity };
  if (record?.schema_version !== "selected-trial-analysis/v1" || record.trial_id !== identity.trial ||
      record.clock?.unit !== "s" || record.clock.origin !== "selected_replay" ||
      !/^[a-f0-9]{64}$/.test(record.clock.motion_sha256) ||
      !Array.isArray(record.facts) || !Array.isArray(record.markers) || !Array.isArray(record.verified_contacts) ||
      !Object.entries(identity).every(([key, value]) => record.identity?.[key as keyof SelectedAnalysisIdentity] === value)) {
    throw new Error("Selected trial analysis source differs");
  }
  return { record, directory: path.dirname(target), root, sha256 };
}

const fieldNote: Record<string, string> = {
  agent_interactions: "model",
  decision_timeline: "model",
  collision_detail: "model; bearing_sector is copied from conflict_metrics by code when measured",
  motive_summary: "model",
  open_questions: "model",
  conflict_metrics: "code, measured from the trajectory",
  trial_id: "code",
  outcome: "code",
  clip_start_esmini_s: "code",
  time_origin: "code",
  llm_meta: "code, token usage for this call",
  liability_analysis: "mixed, each field is marked below",
};
const liabilityNote: Record<string, string> = {
  status: "code, written after the format check passes",
  contact_status: "code, from the verified replay",
  reason: "model",
  missing: "model",
  roles: "model",
  candidate_validation: "code",
  shares: "model",
  allocation: "model",
};
const provenanceLine = /^( *)# (?:model|code|mixed)/;

function tokenUsageBlock(tokens: Record<string, number>) {
  const prompt = Number(tokens.Prompt) || 0;
  const completion = Number(tokens.Completion) || 0;
  const usage: Record<string, number> = {
    Prompt: prompt,
    Completion: completion,
    Total: Number(tokens.Total) || prompt + completion,
  };
  const usd = tokens.USD;
  if (typeof usd === "number" && Number.isFinite(usd)) usage.USD = Number(usd.toFixed(6));
  return stringify({ llm_meta: { token_usage: usage } }, { indentSeq: false, aliasDuplicateObjects: false }).trimEnd() + "\n";
}

const yamlOptions = { indentSeq: false, aliasDuplicateObjects: false };

function replaceMapValue(yaml: string, key: string, block: string) {
  const doc = parseDocument(yaml);
  if (!isMap(doc.contents)) return yaml;
  const item = doc.contents.items.find((entry) => isScalar(entry.key) && entry.key.value === key);
  if (item?.key.range && item.value && "range" in item.value && item.value.range) {
    const tail = yaml.slice(item.value.range[1]).replace(/^\n/, "");
    return yaml.slice(0, item.key.range[0]) + block + tail;
  }
  const liability = doc.contents.items.find((entry) => isScalar(entry.key) && entry.key.value === "liability_analysis");
  if (liability?.key.range) return yaml.slice(0, liability.key.range[0]) + block + yaml.slice(liability.key.range[0]);
  return (yaml.endsWith("\n") ? yaml : `${yaml}\n`) + block;
}

function replaceMeasuredClock(yaml: string, trialYaml?: string) {
  if (!trialYaml) return yaml;
  const fresh = parse(trialYaml) as { conflict_metrics?: unknown; clip_start_esmini_s?: unknown; time_origin?: unknown } | null;
  if (!fresh || typeof fresh !== "object") return yaml;
  let out = yaml;
  if ("conflict_metrics" in fresh) {
    out = replaceMapValue(out, "conflict_metrics", stringify({ conflict_metrics: fresh.conflict_metrics }, yamlOptions).trimEnd() + "\n");
  }
  if ("clip_start_esmini_s" in fresh) {
    out = replaceMapValue(out, "clip_start_esmini_s", stringify({ clip_start_esmini_s: fresh.clip_start_esmini_s }, yamlOptions).trimEnd() + "\n");
  }
  if ("time_origin" in fresh) {
    out = replaceMapValue(out, "time_origin", stringify({ time_origin: fresh.time_origin }, yamlOptions).trimEnd() + "\n");
  }
  return out;
}

function replaceTokenUsage(yaml: string, tokens?: Record<string, number>) {
  if (!tokens) return yaml;
  const doc = parseDocument(yaml);
  if (!isMap(doc.contents)) return yaml;
  const block = tokenUsageBlock(tokens);
  const meta = doc.contents.items.find((item) => isScalar(item.key) && item.key.value === "llm_meta");
  if (meta?.key.range && meta.value && "range" in meta.value && meta.value.range) {
    const tail = yaml.slice(meta.value.range[1]).replace(/^\n/, "");
    return yaml.slice(0, meta.key.range[0]) + block + tail;
  }
  const liability = doc.contents.items.find((item) => isScalar(item.key) && item.key.value === "liability_analysis");
  if (liability?.key.range) {
    return yaml.slice(0, liability.key.range[0]) + block + yaml.slice(liability.key.range[0]);
  }
  return (yaml.endsWith("\n") ? yaml : `${yaml}\n`) + block;
}

export function annotateTrialYaml(yaml: string) {
  const out: string[] = [];
  let inLiability = false;
  for (const line of yaml.split("\n").filter((line) => !provenanceLine.test(line))) {
    if (line.startsWith("liability_analysis:")) inLiability = true;
    else if (inLiability && line.length > 0 && !line.startsWith(" ")) inLiability = false;
    const top = /^([A-Za-z_][\w]*):/.exec(line)?.[1];
    const nested = inLiability ? /^ {2}([A-Za-z_][\w]*):/.exec(line)?.[1] : undefined;
    if (top && fieldNote[top]) out.push(`# ${fieldNote[top]}`);
    else if (nested && liabilityNote[nested]) out.push(`  # ${liabilityNote[nested]}`);
    out.push(line);
  }
  const text = out.join("\n");
  return text.endsWith("\n") ? text : `${text}\n`;
}

export function renderTrialYaml(previousYaml: string | null, analysis: SelectedAnalysis, tokens?: Record<string, number>, trialYaml?: string) {
  const previous = previousYaml ? parseDocument(previousYaml) : null;
  const prior = previous && !previous.errors.length ? previous.toJS() : null;
  const sameTrial = String(prior?.trial_id) === analysis.trial_id;
  const liability = analysis.liability_analysis as Record<string, unknown> | undefined;
  const allocation = liability?.allocation && typeof liability.allocation === "object" ? liability.allocation as { id?: unknown; item?: unknown; page?: unknown } : undefined;
  const section = liability ? {
    status: liability.status, contact_status: liability.contact_status, reason: liability.reason,
    missing: liability.missing, ...(liability.roles ? { roles: liability.roles } : {}),
    candidate_validation: liability.candidate_validation, shares: liability.shares,
    ...(allocation ? { allocation: { id: allocation.id, item: allocation.item, page: allocation.page } } : {}),
  } : { status: "invalid_response" };
  const options = yamlOptions;
  const appendix = stringify({ liability_analysis: section }, options);
  if (sameTrial && !prior.schema_version && isMap(previous?.contents)) {
    const source = replaceMeasuredClock(replaceTokenUsage(previousYaml!, tokens), trialYaml);
    const sourceDoc = parseDocument(source);
    const last = isMap(sourceDoc.contents) ? sourceDoc.contents.items.at(-1) : undefined;
    if (!prior.liability_analysis) return annotateTrialYaml(source.endsWith("\n") ? source + appendix : source + "\n" + appendix);
    if (isScalar(last?.key) && last.key.value === "liability_analysis" && last.key.range) {
      return annotateTrialYaml(source.slice(0, last.key.range[0]) + appendix);
    }
    throw new Error("Expected the liability section at the end of the preserved trial document");
  }
  if (trialYaml) {
    const core = parse(trialYaml);
    if (String(core?.trial_id) !== analysis.trial_id || Object.hasOwn(core, "liability_analysis")) {
      throw new Error("Unexpected single-trial YAML from Analyzer");
    }
    return annotateTrialYaml(replaceTokenUsage(trialYaml, tokens) + appendix);
  }
  const interpretation = analysis.single_trial_interpretation ?? analysis;
  const fresh = trialYaml ? parse(trialYaml) as { conflict_metrics?: unknown; clip_start_esmini_s?: unknown; time_origin?: unknown } | null : null;
  const metrics = (fresh && typeof fresh === "object" && "conflict_metrics" in fresh ? fresh.conflict_metrics : undefined)
    ?? analysis.conflict_metrics ?? (sameTrial ? prior.conflict_metrics : undefined) ?? null;
  const measured = metrics && typeof metrics === "object" ? metrics as { impact?: { bearing_sector?: unknown }; clip_start_esmini_s?: unknown; time_origin?: unknown } : null;
  const bearing = measured?.impact?.bearing_sector;
  const core = {
    agent_interactions: interpretation.agent_interactions ?? [],
    decision_timeline: interpretation.decision_timeline ?? analysis.decision_timeline,
    ...(interpretation.collision_detail ? { collision_detail: { ...interpretation.collision_detail,
      ...(bearing != null ? { bearing_sector: bearing } : {}) } } : {}),
    motive_summary: interpretation.motive_summary ?? analysis.motive_summary,
    open_questions: interpretation.open_questions ?? [],
    conflict_metrics: metrics,
    trial_id: analysis.trial_id,
    outcome: (sameTrial ? prior.outcome : undefined) ?? analysis.outcome ?? (
      analysis.contact_status === "verified" ? "collision" : "unknown"
    ),
    clip_start_esmini_s: (fresh && typeof fresh === "object" && "clip_start_esmini_s" in fresh ? fresh.clip_start_esmini_s : undefined)
      ?? (sameTrial ? prior.clip_start_esmini_s : undefined) ?? measured?.clip_start_esmini_s ?? null,
    time_origin: (fresh && typeof fresh === "object" && fresh.time_origin ? fresh.time_origin : undefined)
      ?? (sameTrial ? prior.time_origin : undefined) ?? measured?.time_origin ?? "selected_replay",
    llm_meta: tokens ? { token_usage: {
      Prompt: Number(tokens.Prompt) || 0,
      Completion: Number(tokens.Completion) || 0,
      Total: Number(tokens.Total) || (Number(tokens.Prompt) || 0) + (Number(tokens.Completion) || 0),
      ...(typeof tokens.USD === "number" && Number.isFinite(tokens.USD) ? { USD: Number(tokens.USD.toFixed(6)) } : {}),
    } } : sameTrial ? prior.llm_meta : undefined,
  };
  return annotateTrialYaml(stringify(core, options) + appendix);
}

export function reusableTrialInterpretation(
  repository: string, identity: SelectedAnalysisIdentity, motionHash: string,
  start: number, end: number, contact?: number,
) {
  try {
    const { record } = readSelectedAnalysis(repository, identity, undefined, true);
    const interpretation = record.single_trial_interpretation ?? record;
    if (record.clock.motion_sha256 === motionHash && validateMedoidTimeline(interpretation, start, end, contact)) {
      const { decision_timeline, agent_interactions, motive_summary, collision_detail, open_questions } = interpretation;
      return { interpretation: record.single_trial_interpretation ??
        { decision_timeline, agent_interactions, motive_summary, collision_detail, open_questions },
        model: record.trial_timeline?.model };
    }
  } catch { /* The exact trial may have a standalone medoid interpretation instead. */ }

  try {
    const { root, pack } = selectedAnalysisLocation(repository, identity, true);
    if (path.basename(pack) !== `trial${identity.trial}_medoid`) return null;
    const source = resolveClusterArtifact(path.dirname(pack), "medoid_trial.yaml");
    if (!source) return null;
    const document = parse(readEvidenceFile(root, source, 128 * 1024).toString("utf8"));
    if (String(document?.trial_id) === identity.trial && document.time_origin === "payload_observation_clip" &&
        document.clip_start_esmini_s === 0 && document.outcome === (contact === undefined ? "safe" : "collision") &&
        validateMedoidTimeline(document, start, end, contact)) {
      return { interpretation: document as Partial<SelectedAnalysis>, model: undefined };
    }
  } catch { /* Missing or invalid artifacts need a new interpretation. */ }
  return null;
}

export function publishSelectedAnalysis(
  repository: string, identity: SelectedAnalysisIdentity, analysis: SelectedAnalysis,
  evidenceRun = identity.run, trialSpecific = false,
  beforeCommit?: (artifact: {
    path: string; sha256: string; markers: SelectedAnalysis["markers"]; contact_status: SelectedAnalysis["contact_status"];
    trial_timeline: SelectedAnalysis["markers"]; legacy_timeline: LegacyAnalysis["decision_timeline"];
  }) => void,
  tokens?: Record<string, number>,
  trialYaml?: string,
) {
  const { trial } = identity;
  if (analysis.trial_id !== trial) throw new Error("Different selected trial");
  const { root, folders, file, isMedoid } = selectedAnalysisLocation(repository, identity, trialSpecific);
  let directory = root;
  for (const folder of folders) {
    directory = path.join(directory, folder);
    if (!fs.existsSync(directory)) {
      try { fs.mkdirSync(directory); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    if (fs.realpathSync(directory) !== directory) throw new Error("Unexpected analysis directory");
  }
  let legacy: LegacyAnalysis | null = null;
  if (!trialSpecific && (isMedoid || evidenceRun !== identity.run) && analysis.contact_status === "verified" && analysis.actor_coverage.Ego) {
    try {
      const evidenceRoot = readResultRunDirectory(path.join(repository, "results"), identity.batch, identity.ego, evidenceRun);
      const manifest = evidenceRoot && readClusteringSnapshot(evidenceRoot).manifest;
      const label = String(manifest && Array.isArray(manifest.clusters)
        ? manifest.clusters.find((row) => String(row.trial_id) === trial)?.label : undefined);
      const source = evidenceRoot && /^\d+$/.test(label)
        ? resolveClusterArtifact(path.join(evidenceRoot, `cluster${label}`), "medoid_trial.yaml") : null;
      if (source && evidenceRoot) {
        const bytes = readEvidenceFile(evidenceRoot, source, 128 * 1024);
        const { start_s, end_s } = analysis.actor_coverage.Ego;
        const timeline = adaptMedoidTimeline(parse(bytes.toString("utf8")), trial, start_s, end_s);
        if (timeline) legacy = {
          path: path.relative(repository, source), sha256: createHash("sha256").update(bytes).digest("hex"),
          run: evidenceRun, clock_mapping: "matching_zero_offset", decision_timeline: timeline,
        };
      }
    } catch { /* Verified Analyzer markers are independent of the optional legacy narrative. */ }
  }
  const target = path.join(directory, file);
  const previous = trialSpecific && fs.existsSync(target) ? readEvidenceFile(root, target).toString("utf8") : null;
  const result = { ...analysis, identity, legacy };
  const output = trialSpecific && beforeCommit ? renderTrialYaml(previous, analysis, tokens, trialYaml) : stringify(result);
  const artifact = { path: path.relative(repository, target), sha256: createHash("sha256").update(output).digest("hex"),
    markers: result.markers, contact_status: result.contact_status,
    trial_timeline: analysis.trial_timeline?.events ?? [],
    legacy_timeline: legacy?.decision_timeline ?? [] };
  const temporary = path.join(directory, `.${file}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, output, { flag: "wx" });
    beforeCommit?.(artifact);
    fs.renameSync(temporary, target);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return artifact;
}
