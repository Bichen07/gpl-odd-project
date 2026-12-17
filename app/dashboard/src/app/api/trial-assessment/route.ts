import { isAssessmentStage, readAssessmentProgress, reportAssessmentProgress, type AssessmentStage } from "./progress";
import { assessmentWorker } from "./assessmentWorker";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { assessmentArchive, recordingIndexes } from "./archiveIdentity";
import { publishSelectedAnalysis, publishSelectedInputs, readPublishedTrialView, selectedTrialPack, validateMedoidTimeline, type SelectedAnalysis } from "./selectedAnalysis";
import { RECORDS_DIR } from "../_lib/esminiTrajectory";
import { readSavedAssessment } from "./savedAssessment";
import { combinedLiabilityEvidence, measureLaneChangeUnderway, measureReplayContact, validateCombinedLiability } from "./modelLiability";
import { candidateLiabilitySources } from "./liabilityDecision";

import { parseSettings, settingSources } from "../collision-comparison/settings";
import { recordCollisionAssessment, writeScopedReport } from "../collision-assessments/store";
import { assessmentRunForTrial, boundTrialInputs, COLLISION_EXPLANATION_RATES, explanationContext, indexedAnnotations, inspectEsminiCsv, interpretReview, type EvidenceFact } from "./evidence";

export const runtime = "nodejs";
type Sample = [number, number, number, number];


function parseActors(value: unknown): Record<string, Sample[]> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const actors = Object.entries(value);
  if (actors.length > 16) return null;
  for (const [name, track] of actors) {
    if (!name.trim() || name.length > 100 || !Array.isArray(track) || track.length > 2000 ||
      track.some((row, i) => !Array.isArray(row) || row.length !== 4 || !row.every(Number.isFinite) ||
        row[0] < 0 || (i > 0 && row[0] <= track[i - 1][0]) ||
        Math.abs(row[1]) > 1e8 || Math.abs(row[2]) > 1e8 || Math.abs(row[3]) > 100)) return null;
  }
  return Object.fromEntries(actors);
}


export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  if (query.get("purpose") === "progress") {
    return NextResponse.json(readAssessmentProgress(query.get("job")), { headers: { "Cache-Control": "no-store" } });
  }
  const trial = query.get("trial") ?? "";
  const repository = path.resolve(process.cwd(), "../..");
  const archive = assessmentArchive(repository, query.get("batch") ?? "", query.get("ego"), query.get("run"), trial);
  if (!archive) return NextResponse.json({ message: "No verified archive binding." }, { status: 404 });
  if (query.get("purpose") === "assessment") {
    const scope = { batch: query.get("batch")!, ego: query.get("ego")!, run: query.get("run")!, trial,
      archive: archive.sha256, clustering: archive.clusteringSha256 };
    const published = readPublishedTrialView(repository, scope);
    const report = readSavedAssessment(repository, scope);
    if (report && published) {
      return NextResponse.json({
        ...report,
        liability_review: published.liability_review ??
          (report as { liability_review?: typeof published.liability_review }).liability_review,
        ...(published.liability_candidates?.length ? { liability_candidates: published.liability_candidates } : {}),
        analysis_artifact: {
          ...report.analysis_artifact,
          contact_status: published.analysis_artifact.contact_status,
          replay_timeline: published.analysis_artifact.replay_timeline,
          timeline_origin: published.analysis_artifact.timeline_origin,
        },
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (report) return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
    if (published) return NextResponse.json(published, { headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ message: "No saved analysis for this trial." }, { status: 404 });
  }

  try {
    const record = await assessmentWorker("python3", [
      "app/analyzer/src/archived_trial_motion.py", "--replay", archive.file, archive.sha256, trial,
    ], repository, {}, 10000);
    if (!record || typeof record !== "object") {
      return NextResponse.json({ message: "The archive does not contain this trial." }, { status: 404 });
    }
    return NextResponse.json({ ...record, trialId: Number(trial) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "The replay archive could not be verified or loaded." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const id = request.headers.get("x-assessment-job");
  const job = id && /^[a-f0-9-]{36}$/.test(id) ? id : null;
  const progress = (stage: AssessmentStage) => reportAssessmentProgress(job, stage);
  progress("verify");
  try {
    const response = await assessTrial(request, progress);
    progress(response.ok ? "complete" : "failed");
    return response;
  } catch {
    progress("failed");
    return NextResponse.json({ message: "The selected trial assessment failed." }, { status: 503 });
  }
}

async function assessTrial(request: NextRequest, progress: (stage: AssessmentStage) => void) {
  const fail = (message: string, status: number) => NextResponse.json({ message }, { status });
  if (request.headers.get("sec-fetch-site") === "cross-site") return fail("Use the Dashboard.", 403);
  let data;
  try {
    const raw = await request.text();
    if (raw.length > 2 * 1024 * 1024) return fail("This replay exceeds the assessment input limit.", 413);
    data = JSON.parse(raw);
  } catch {
    return fail("Invalid assessment input.", 400);
  }
  if (!data || !/^\d{1,15}$/.test(data.trial ?? "") || !/^\d{1,15}$/.test(data.batch ?? "")) {
    return fail("Select one trial to analyze.", 400);
  }
  const trialSpecific = data.workflow === "selected_trial";
  const model = data.model as keyof typeof COLLISION_EXPLANATION_RATES;
  const suppliedKey = typeof data.apiKey === "string" ? data.apiKey.trim() : "";
  const storedKey = process.env.OPENAI_API_KEY?.trim() ?? "";
  const apiKey = suppliedKey || storedKey;
  if (trialSpecific && (data.archivedMotion !== true || !apiKey || apiKey.length > 1024 ||
      !Object.hasOwn(COLLISION_EXPLANATION_RATES, model))) {
    return fail("Open a verified archived trial and configure a supported model in Model setup.", 400);
  }
  let actors = parseActors(data.actors);
  if (!actors) return fail("Invalid or excessive replay motion.", 422);
  const assumptions = data.assumptions === undefined ? undefined : parseSettings(data.assumptions);
  if (assumptions === null) return fail("Invalid perception or braking assumptions.", 422);

  const repository = path.resolve(process.cwd(), "../..");
  const trial = String(data.trial);
  const run = assessmentRunForTrial(repository, String(data.batch), data.ego, trial, data.run);
  const annotations = indexedAnnotations(repository, String(data.batch), trial, data.ego, run);
  const archive = data.archivedMotion === true
    ? assessmentArchive(repository, String(data.batch), data.ego, data.run, trial) : null;
  if (data.archivedMotion === true) {
    if (!archive) return fail("The selected trial could not be bound to its archived run.", 409);
    try {
      const track = parseActors(await assessmentWorker("python3", [
        "app/analyzer/src/archived_trial_motion.py", archive.file, archive.sha256, trial,
      ], repository, {}, 10000));
      if (!track || !Object.keys(track).length) return fail("This archive has no motion for the selected trial.", 404);
      actors = track;
    } catch {
      return fail("The selected trial's archive could not be verified or loaded.", 503);
    }
  }
  const motionHash = createHash("sha256").update(JSON.stringify(actors)).digest("hex");
  const bound = boundTrialInputs(repository, String(data.batch), trial, data.ego, run, motionHash,
    !trialSpecific && annotations.length > 0, actors);
  let recording: { batch: number; index: number; sha256: string; dataset: string } | undefined;
  let recorded_collision: boolean | undefined;
  const recordingIndex = recordingIndexes[String(data.batch) as keyof typeof recordingIndexes];
  if (trialSpecific && archive && recordingIndex) {
    try {
      const index = await assessmentWorker("python3", [
        "app/analyzer/src/archived_trial_motion.py", "--recording",
        path.join("data/paper_casestudies", recordingIndex.file), recordingIndex.sha256, trial,
      ], repository, {}, 10000) as { source: string; collision: boolean | null } | null;
      const match = /^esmini_(\d+)_(\d+)\.csv$/.exec(index?.source ?? "");
      if (index && match) {
        if (typeof index.collision === "boolean") recorded_collision = index.collision;
        const bytes = fs.readFileSync(path.join(repository, RECORDS_DIR, index.source));
        const inspected = inspectEsminiCsv(bytes.toString("utf8"), actors);
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        bound.geometry_check = { ...inspected.check, source: index.source, sha256 };
        if (inspected.footprints) {
          bound.verified_footprints = inspected.footprints;
          recording = { batch: Number(match[1]), index: Number(match[2]), sha256, dataset: recordingIndex.dataset };
        }
      }
    } catch { /* Selected replay remains usable when the original pack is missing. */ }
  }
  const { geometry_check, medoid_context, ...analysisInputs } = bound;
  const input = { trial, actors, annotations, ...analysisInputs, assumptions, motion_sha256: motionHash,
    selected_workflow: trialSpecific, recorded_collision, ...(trialSpecific ? {} : { medoid_context }) };
  let assessment;
  try {
    assessment = await assessmentWorker("python3", ["app/analyzer/src/trial_assessment.py"], repository, input, 6000) as {
      facts: EvidenceFact[]; missing: string[]; selected_analysis: SelectedAnalysis;
    };
  } catch {
    return fail("The local Analyzer could not complete the assessment.", 503);
  }
  const scope = archive ? { batch: String(data.batch), ego: data.ego, run: data.run, trial,
    archive: archive.sha256, clustering: archive.clusteringSha256 } : null;
  let timelineUsage = null;
  let bevFrames = 0;
  let selectedInputPath: string | undefined;
  let liabilityReview = null;
  let rulePdfSha256: string | undefined;
  let trialYaml: string | undefined;
  let combinedCandidates: ReturnType<typeof candidateLiabilitySources> | undefined;
  if (trialSpecific) {
    const ego = actors.Ego?.length ? actors.Ego : Object.values(actors).find((track) => track.length);
    if (!ego) return fail("The selected trial has no replay samples.", 422);
    const start = ego[0][0], end = ego.at(-1)![0];
    const verifiedContact = assessment.selected_analysis.verified_contacts[0];
    const contact = verifiedContact?.sampled_time_s;
    const contactActors = assessment.facts.find(({ id }) => id === verifiedContact?.fact_id)?.actors;
    const pair = contactActors?.length === 2 && contact !== undefined
      ? [...contactActors].sort((a, b) => Number(b === "Ego") - Number(a === "Ego")) : null;
    const measuredContact = pair && contact !== undefined
      ? measureReplayContact(pair[0], pair[1], contact, actors) : undefined;
    const laneChange = pair && contact !== undefined
      ? measureLaneChangeUnderway(pair[0], pair[1], contact, actors) : undefined;
    const contactDescription = measuredContact?.description ?? (pair
      ? `Contact between ${pair[0]} and ${pair[1]} in the verified replay geometry.` : undefined);
    const horizon = contact ?? end;
    const available = ego.filter(([t]) => t <= horizon + .001);
    const count = Math.min(13, available.length);
    const frames = Array.from({ length: count }, (_, i) =>
      available[Math.round(i * (available.length - 1) / Math.max(1, count - 1))]);
    const context = [
      `Trial ${trial}. Replay clock in seconds. Archived collision KPI: ${recorded_collision ?? "unavailable"}.`,
      "Speeds below are derived from successive replay poses. Distances are between vehicle centers.",
      ...frames.map(([t, x, y]) => `At ${t.toFixed(3)} s: ` + Object.entries(actors).flatMap(([name, track]) => {
        const i = track.findIndex(([time]) => Math.abs(time - t) <= .001);
        if (i < 0) return [];
        const [, px, py, yaw] = track[i];
        const previous = track[i - 1];
        const speed = previous && t - previous[0] <= .250000001
          ? `${(Math.hypot(px - previous[1], py - previous[2]) / (track[i][0] - previous[0])).toFixed(2)} m/s` : "speed unavailable";
        return `${name} ${speed}, heading ${(yaw * 180 / Math.PI).toFixed(1)}°${name === "Ego" ? "" : `, center gap to Ego ${Math.hypot(px - x, py - y).toFixed(2)} m`}`;
      }).join("; ")),
    ].join("\n");
    if (!recording) return fail("The selected trial has no verified recording for BEV generation.", 422);
    const liabilityEvidence = combinedLiabilityEvidence(assessment.selected_analysis, recorded_collision,
      [], measuredContact, laneChange);
    if (!scope) return fail("The selected trial has no verified run.", 409);
    const pack = selectedTrialPack(repository, scope);
    const clusterLabel = path.basename(path.dirname(pack)).replace(/^cluster/, "");
    const previous = readSavedAssessment(repository, scope) as { provenance?: { selected_trial_inputs?: string } } | null;
    const previousPath = previous?.provenance?.selected_trial_inputs;
    const prior = previousPath ? path.resolve(repository, previousPath) : pack;
    const storedInputRoot = path.join(pack, "processed", "liability_inputs");
    let reuseDirectory: string | undefined;
    try {
      if ((prior === pack || path.dirname(prior) === storedInputRoot) && fs.realpathSync(prior) === prior) {
        reuseDirectory = prior;
      }
    } catch { /* Build missing inputs from the verified recording. */ }
    const stage = fs.mkdtempSync(path.join(repository, "results", ".selected-input-"));
    try {
      const reply = await assessmentWorker("conda", ["run", "--no-capture-output", "-n", "analyzer", "python",
        "-m", "llm_pipeline.selected_medoid_analysis"], repository, {
        model, api_key: apiKey, trial, recording, contact, cluster_label: clusterLabel, run: scope.run, contact_actors: contactActors,
        contact_description: contactDescription, start_s: start, end_s: horizon, context, liability_evidence: liabilityEvidence,
        pack_directory: stage, reuse_directory: reuseDirectory, trial_directory: path.relative(repository, pack),
      }, 390000, { ...process.env, PYTHONPATH: [path.join(repository, "app/llm_pipeline/python"),
        path.join(repository, "app/analyzer/src")].join(path.delimiter), MPLBACKEND: "Agg" }, (stage) => {
        if (isAssessmentStage(stage)) progress(stage);
      }) as {
        blocked?: string; reused_inputs?: boolean; reused_directory?: string; liability?: unknown; rule_pdf_sha256?: string; rule_page_count?: number;
        conflict_metrics?: Record<string, unknown>;
        interpretation?: Partial<SelectedAnalysis>; trial_yaml?: string; input_tokens?: number; output_tokens?: number; bev_frames?: number;
      };
      if (reply.blocked) return fail(reply.blocked, 502);
      trialYaml = reply.trial_yaml;
      const timeline = validateMedoidTimeline(reply.interpretation, start, end, contact);
      liabilityReview = validateCombinedLiability(reply.liability, liabilityEvidence, (reason) => {
        const receivedLiability = reply.liability as { allocation?: { item?: string; page?: number } } | null;
        console.warn("[trial-assessment] Invalid liability section", {
          trial, reason, received: reply.liability != null,
          item: receivedLiability?.allocation?.item, page: receivedLiability?.allocation?.page,
        });
      }, true, reply.rule_page_count);
      rulePdfSha256 = reply.rule_pdf_sha256;
      if (!timeline) return fail("The model did not return a valid single-trial timeline.", 502);
      combinedCandidates = [];
      if (timeline) {
        const { agent_interactions, motive_summary, open_questions } = reply.interpretation!;
        if (contactDescription && verifiedContact) Object.assign(timeline.at(-1)!, {
          label: contactDescription, fact_id: verifiedContact.fact_id,
        });
        Object.assign(assessment.selected_analysis, {
          single_trial_interpretation: reply.interpretation,
          conflict_metrics: reply.conflict_metrics,
          outcome: recorded_collision === undefined ? undefined : recorded_collision ? "collision" : "safe",
          decision_timeline: timeline.map(({ time_s, actor, related_agents, agent_notes }) => ({
            timestamp: time_s,
            ...(typeof actor === "string" && actor.trim() ? { actor } : {}),
            ...(Array.isArray(related_agents) && related_agents.length ? { related_agents } : {}),
            ...(agent_notes ? { agent_notes } : {}),
          })),
          agent_interactions,
          motive_summary: typeof motive_summary === "string" && !/rear[- ]?end|side[- ]?swip|strik|at fault|right.of.way|fail.{0,18}yield/i.test(motive_summary)
            ? motive_summary : undefined,
          open_questions,
          ...(measuredContact ? { collision_detail: {
            impact_type: measuredContact.impact_type,
            striking_vehicle: measuredContact.striking, struck_vehicle: measuredContact.struck,
            narrative: measuredContact.description,
          } } : {}),
        });
        assessment.selected_analysis.trial_timeline = { model, events: timeline };
        assessment.selected_analysis.liability_analysis = liabilityReview ?? { status: "invalid_response" };
      }
      bevFrames = reply.bev_frames ?? 0;
      if (!bevFrames) return fail("The selected trial did not produce BEV frames.", 502);
      progress("save");
      const reusedFrom = typeof reply.reused_directory === "string" ? path.resolve(repository, reply.reused_directory) : "";
      let reusedAllowed = false;
      try {
        if (reply.reused_inputs && reusedFrom) {
          const real = fs.realpathSync(reusedFrom);
          reusedAllowed = real === fs.realpathSync(pack);
          if (!reusedAllowed && fs.existsSync(storedInputRoot)) {
            reusedAllowed = real.startsWith(fs.realpathSync(storedInputRoot) + path.sep);
          }
        }
      } catch { /* Keep the freshly built stage when the reused path is not this trial pack. */ }
      selectedInputPath = reusedAllowed
        ? path.relative(repository, reusedFrom) : publishSelectedInputs(repository, scope, stage);
      if (typeof reply.input_tokens === "number" && typeof reply.output_tokens === "number") {
        const rate = COLLISION_EXPLANATION_RATES[model];
        timelineUsage = { model, input_tokens: reply.input_tokens, output_tokens: reply.output_tokens,
          estimated_usd: (reply.input_tokens * rate.input + reply.output_tokens * rate.output) / 1_000_000 };
      }
    } catch {
      return fail("The selected trial analysis or input storage failed.", 502);
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  }
  const context = explanationContext(assessment.facts);
  let explanation = null;
  let model_status = context.length ? "not_configured" : "insufficient_evidence";
  let model_usage = null;
  if (!trialSpecific && typeof data.apiKey === "string" && data.apiKey.trim() && data.apiKey.length <= 1024 &&
      Object.hasOwn(COLLISION_EXPLANATION_RATES, model) && context.length) {
    const env = { ...process.env, PYTHONPATH: path.join(repository, "app/llm_pipeline/python") };
    const key = data.apiKey.trim();
    if ((model === "gpt-6-luna" && key.startsWith("AIza")) ||
        (model === "gemini-3.1-flash-lite" && key.startsWith("sk-"))) {
      model_status = "provider_mismatch";
    } else {
      try {
        const response = await assessmentWorker("conda", ["run", "--no-capture-output", "-n", "analyzer", "python",
          "-m", "llm_pipeline.trial_assessment_explanation"], repository,
          { model, api_key: key, evidence: context }, 30000, env) as {
            text?: string; input_tokens?: number; output_tokens?: number;
          };
        if (response.text) {
          const input = response.input_tokens;
          const output = response.output_tokens;
          if (typeof input === "number" && typeof output === "number") {
            const rate = COLLISION_EXPLANATION_RATES[model];
            model_usage = { model, input_tokens: input, output_tokens: output,
              estimated_usd: (input * rate.input + output * rate.output) / 1_000_000 };
          }
          try { explanation = interpretReview(JSON.parse(response.text), context); } catch { /* malformed model JSON */ }
          model_status = explanation ? "used" : "invalid_response";
        } else model_status = "unavailable";
      } catch {
        model_status = "unavailable";
      }
    }
  }
  const report = { ...assessment, liability_review: liabilityReview,
    liability_review_status: trialSpecific ? liabilityReview ? "complete" : "invalid_response" : "not_run", analysis_artifact: null, timeline_model_usage: timelineUsage, bev_frames: bevFrames,
    liability_candidates: combinedCandidates ?? (archive ? candidateLiabilitySources(assessment.selected_analysis) : []),
    explanation, model_status, model_usage,
    explanation_sources: explanation ? context.filter(({ kind }) => kind === "response") : [],
    geometry_check,
    setting_sources: assumptions ? settingSources(assumptions) : undefined,
    provenance: { motion_sha256: motionHash, esmini_sha256: geometry_check?.sha256,
      ...(archive ? { motion_archive_sha256: archive.sha256, clustering_sha256: archive.clusteringSha256 } : {}),
      indexed_annotations: annotations.length, evidence_run: run, selected_trial_inputs: selectedInputPath,
      liability_pdf_sha256: rulePdfSha256 } };
  try {
    if (scope) {
      let report_pointer;
      const analysis_artifact = publishSelectedAnalysis(repository, scope, assessment.selected_analysis, run, trialSpecific,
        (artifact) => {
          report_pointer = writeScopedReport(repository, scope, artifact.sha256, "assessment", {
            ...report, analysis_artifact: artifact, selected_analysis: { ...assessment.selected_analysis, identity: scope },
          });
        }, timelineUsage ? { Prompt: timelineUsage.input_tokens, Completion: timelineUsage.output_tokens,
          Total: timelineUsage.input_tokens + timelineUsage.output_tokens,
          USD: timelineUsage.estimated_usd } : undefined, trialYaml);
      return NextResponse.json({ ...report, analysis_artifact, report_status: "saved", report_pointer });
    }
    if (typeof data.ego === "string" &&
        recordCollisionAssessment(repository, String(data.batch), data.ego, trial, report)) {
      return NextResponse.json({ ...report, report_status: "saved" });
    }
  } catch {
    if (scope) return fail("The analysis was computed but could not be saved to its archived run.", 503);
    return NextResponse.json({ ...report, report_status: "storage_failed" });
  }
  return NextResponse.json({ ...report, report_status: "unavailable" });
}
