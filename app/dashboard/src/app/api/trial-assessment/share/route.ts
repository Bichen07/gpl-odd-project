import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { assessmentArchive } from "../archiveIdentity";
import { assessmentWorker } from "../assessmentWorker";
import { COLLISION_EXPLANATION_RATES } from "../evidence";
import { candidateLiabilitySources, eligibleLiabilityRows, validateLiabilityResponse, type ReviewedLiability } from "../liabilityDecision";
import { liabilityTrialContext, readSelectedAnalysis } from "../selectedAnalysis";
import { readEvidenceFile } from "../../_lib/trialEvidenceFiles";
import { readScopedReport, writeScopedReport } from "../../collision-assessments/store";

export const runtime = "nodejs";
const activeReviews = new Set<string>();

export async function POST(request: NextRequest) {
  const fail = (message: string, status: number) => NextResponse.json({ message }, { status });
  if (request.headers.get("sec-fetch-site") === "cross-site") return fail("Use the Dashboard.", 403);
  let data;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return fail("The assessment request is too large.", 413);
    data = JSON.parse(raw);
  } catch {
    return fail("Invalid assessment request.", 400);
  }
  const { batch, ego, run, trial, analysisSha256, model, apiKey } = data ?? {};
  if (typeof batch !== "string" || typeof run !== "string" || ego !== "ITRI" ||
      typeof trial !== "string" || typeof analysisSha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(analysisSha256)) return fail("Select a verified archived trial.", 400);

  const repository = path.resolve(process.cwd(), "../..");
  const archive = assessmentArchive(repository, batch, ego, run, trial);
  if (!archive) return fail("The archive binding is unavailable.", 404);

  let saved;
  const scope = { batch, ego, run, trial, archive: archive.sha256, clustering: archive.clusteringSha256 };
  try {
    saved = readSelectedAnalysis(repository, scope, analysisSha256, data.workflow === "selected_trial");
  } catch {
    return fail("The analysis is missing or has changed. Reopen the selected trial.", 409);
  }

  // This file is supplied by the local reviewer alongside the hashed analysis.
  // The client and provider can supply neither predicates nor review approval.
  let review: ReviewedLiability | undefined;
  try {
    const bytes = readEvidenceFile(saved.root, path.join(saved.directory, `liability_review_${trial}.json`), 96 * 1024);
    const input = JSON.parse(bytes.toString()) as ReviewedLiability;
    if (input?.analysisSha256 === analysisSha256 && typeof input.reviewer === "string" && input.reviewer.trim()) review = input;
  } catch { /* Incomplete archives still show replay and candidate sources. */ }

  const candidates = candidateLiabilitySources(saved.record);
  const eligible = eligibleLiabilityRows(saved.record, review);
  const unassigned = (reason: string) => ({
    status: "no_match" as const, reason, shares: [], candidates, model_usage: null,
  });
  if (!review || eligible.length !== 1) {
    const reason = saved.record.contact_status !== "verified" ? "Contact is unverified." :
      !review ? "The applicable road rules and required case facts have not been verified." :
      "The reviewed facts do not identify one supported branch.";
    return NextResponse.json(unassigned(reason));
  }

  let promptHash: string;
  try {
    promptHash = createHash("sha256").update(fs.readFileSync(path.join(repository,
      "app/llm_pipeline/prompt_templates/liability_share_prompt.txt"))).digest("hex");
  } catch {
    return NextResponse.json(unassigned("The Share prompt is unavailable."));
  }
  const policy = { version: "liability-share/v1", prompt_sha256: promptHash,
    catalog: eligible[0].row.sources.allocation.id };
  const previous = readScopedReport(repository, scope, analysisSha256, "share") as {
    provider_result?: unknown; policy?: typeof policy;
  } | null;
  const cached = Object.entries(policy).every(([key, value]) => previous?.policy?.[key as keyof typeof policy] === value)
    ? validateLiabilityResponse(previous?.provider_result, eligible, saved.record) : null;
  if (cached) return NextResponse.json({ ...cached, report_status: "saved", model_usage: null });

  if (typeof apiKey !== "string" || !apiKey.trim() || apiKey.length > 1024 ||
      typeof model !== "string" || !Object.hasOwn(COLLISION_EXPLANATION_RATES, model)) {
    return NextResponse.json(unassigned("Configure a supported model to review the verified match."));
  }
  const rate = COLLISION_EXPLANATION_RATES[model as keyof typeof COLLISION_EXPLANATION_RATES];
  const receipt = eligible.map(({ row, roles, support }) => ({
    row_id: row.id, roles, quote: row.sources.allocation.excerpt, support,
  }));
  const activeKey = JSON.stringify([batch, ego, run, trial, archive.sha256, archive.clusteringSha256, analysisSha256]);
  if (activeReviews.has(activeKey)) return fail("A review is already running for this trial.", 409);
  activeReviews.add(activeKey);
  try {
    const reply = await assessmentWorker("conda", ["run", "--no-capture-output", "-n", "analyzer", "python",
      "-m", "llm_pipeline.liability_share"], repository, {
      model, api_key: apiKey.trim(),
      evidence: { eligible_rows: receipt, allowed_reason_templates: ["checked_fact"],
        trial_analysis_context: liabilityTrialContext(saved.record),
        facts: saved.record.facts.filter(({ id }) => receipt.some(({ support }) => support.some((item) => item.fact_id === id))),
        markers: saved.record.markers.filter(({ id }) => receipt.some(({ support }) => support.some((item) => item.marker_id === id))) },
    }, 30000, { ...process.env, PYTHONPATH: path.join(repository, "app/llm_pipeline/python") }) as {
      text?: string; input_tokens?: number; output_tokens?: number;
    };
    const input = reply.input_tokens, output = reply.output_tokens;
    const model_usage = typeof input === "number" && typeof output === "number" ? {
      model, input_tokens: input, output_tokens: output,
      estimated_usd: (input * rate.input + output * rate.output) / 1_000_000,
    } : null;
    let result = null;
    let providerResult: unknown;
    try {
      if (reply.text) {
        providerResult = JSON.parse(reply.text);
        result = validateLiabilityResponse(providerResult, eligible, saved.record);
      }
    } catch { /* A malformed or unsupported model result yields no share. */ }
    if (!result) return NextResponse.json({ ...unassigned("The model did not return a verified match."), model_usage });
    try {
      const report_pointer = writeScopedReport(repository, scope, analysisSha256, "share",
        { provider_result: providerResult, result, model_usage, policy,
          review_context: { reviewer: review.reviewer, jurisdiction: review.jurisdiction, rule_date: review.ruleDate },
          rate_per_million_tokens_usd: rate });
      return NextResponse.json({ ...result, model_usage, report_status: "saved", report_pointer });
    } catch {
      return NextResponse.json({ ...unassigned("The validated result could not be saved."),
        model_usage, report_status: "storage_failed" });
    }
  } catch {
    return NextResponse.json(unassigned("The model review could not be completed."));
  } finally {
    activeReviews.delete(activeKey);
  }
}
