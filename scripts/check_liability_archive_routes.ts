import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const repo = fileURLToPath(new URL("../", import.meta.url));
const mod = (part: string) => path.join(repo, "app/dashboard/src/app/api", part);
const { NextRequest } = await import(path.join(repo, "app/dashboard/node_modules/next/server.js"));
const { GET: loadTrial, POST: local } = await import(mod("trial-assessment/route.ts"));
const { POST: share } = await import(mod("trial-assessment/share/route.ts"));
const { GET: listAssessments } = await import(mod("collision-assessments/route.ts"));
const { writeScopedReport } = await import(mod("collision-assessments/store.ts"));
const { assessmentArchive } = await import(mod("trial-assessment/archiveIdentity.ts"));
const { liabilityTrialContext, publishSelectedAnalysis, readSelectedAnalysis } = await import(mod("trial-assessment/selectedAnalysis.ts"));
const work = fs.realpathSync(fs.mkdtempSync("/tmp/gpl-liability-route-"));
const inventory = JSON.parse(fs.readFileSync(path.join(repo, "app/llm_pipeline/qa_checks/liability_share_cases.json"), "utf8")) as {
  schema_version: string;
  archived_runs: { batch: string; run: string; trials: { id: string; contact_s: number | null; candidate_item?: string }[] }[];
  expected_archive_share: string;
  controlled_case: { row: string; shares: number[] };
};
assert.equal(inventory.schema_version, "liability-share-acceptance/v1");
const req = (body: unknown) => new NextRequest("http://localhost/api", { method: "POST",
  headers: {"Content-Type":"application/json"}, body: JSON.stringify(body) });

async function checkSyntheticShare(_stub: boolean): Promise<void> {
  throw new Error("The 19-row catalog was removed. The allocation index is data/liability/nlia-2014-05-index.json.");
}
try {
  fs.mkdirSync(path.join(work, "app/dashboard"), { recursive: true });
  fs.symlinkSync(path.join(repo, "app/analyzer"), path.join(work, "app/analyzer"), "dir");
  const stub = process.argv.includes("--stub-synthetic");
  if (stub) {
    const dir = path.join(work, "app/llm_pipeline");
    const moduleDir = path.join(dir, "python/llm_pipeline");
    fs.mkdirSync(moduleDir, { recursive: true });
    fs.writeFileSync(path.join(moduleDir, "liability_share.py"), `
import json, sys
request = json.load(sys.stdin)
evidence = request["evidence"]
assert evidence["trial_analysis_context"]["verified_contacts"][0]["sampled_time_s"] == 3.4
row = evidence["eligible_rows"][0]
support = [{k: v for k, v in check.items() if k != "origin"} for check in row["support"]]
result = dict(decision="match", row_id=row["row_id"], roles=row["roles"], quote=row["quote"],
              support=support, reason=[dict(support[3], template_id="checked_fact")])
print(json.dumps(dict(text=json.dumps(result), input_tokens=100, output_tokens=100)))
`);
    fs.writeFileSync(path.join(moduleDir, "selected_medoid_analysis.py"), `
import json, sys
from pathlib import Path
request = json.load(sys.stdin)
stage = Path(request["pack_directory"])
for name in ["raw/trajectory.csv", "raw/cluster.json", "processed/action.yaml", "processed/action_annotations.yaml",
             "processed/description.txt", "processed/map_overview.jpg",
             "processed/context_trial" + request["trial"] + ".md",
             "processed/snapshots/fixture.jpg"]:
    file = stage / name
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text("fixture")
for stage_name in ["prepare", "bev", "context", "timeline", "liability"]:
    print("assessment-stage:" + stage_name, file=sys.stderr, flush=True)
assert request["trial"] in {"11217", "7752", "7981", "7342", "7708"}
assert "Replay clock in seconds" in request["context"]
end = request["end_s"]
count = 2 if request["api_key"] == "synthetic-failure" else 8
timeline = [dict(timestamp=end*i/(count-1), description="Fixture motion") for i in range(count)]
if request.get("contact") is not None:
    timeline[-1] = dict(timestamp=request["contact"], description="Verified contact")
print(json.dumps(dict(interpretation=dict(decision_timeline=timeline),
                      bev_frames=6 if request.get("recording") else 0)))
`);
  } else fs.symlinkSync(path.join(repo, "app/llm_pipeline"), path.join(work, "app/llm_pipeline"), "dir");
  for (const folder of ["data/paper_casestudies", "simulation/ros/.cache/scenario_search/records"]) {
    fs.mkdirSync(path.dirname(path.join(work, folder)), { recursive: true });
    fs.symlinkSync(path.join(repo, folder), path.join(work, folder), "dir");
  }
  for (const { batch, run } of inventory.archived_runs) {
    const folder = `results/batch${batch}/${run}`;
    fs.cpSync(path.join(repo, folder), path.join(work, folder), { recursive:true });
  }
  const equivalentEvidence = "results/batch8/6_cluster_s=0.6113";
  fs.cpSync(path.join(repo, equivalentEvidence), path.join(work, equivalentEvidence), { recursive: true });
  process.chdir(path.join(work, "app/dashboard"));
  const syntheticOnly = stub || process.argv.includes("--live-synthetic");
  for (const { batch, run, trials } of syntheticOnly ? [] : inventory.archived_runs) for (const expected of trials) {
    const trial = expected.id;
    const scope = { batch, run, trial, ego: "ITRI" };
    const response = await local(req({ ...scope, actors: {}, archivedMotion: true }));
    const report = await response.json();
    assert.equal(response.status, 200, JSON.stringify(report));
    assert.equal(report.report_status, "saved");
    const result = await share(req({ ...scope, analysisSha256: report.analysis_artifact.sha256 }));
    const decision = await result.json();
    assert.equal(result.status, 200, JSON.stringify(decision));
    assert.equal(decision.status, inventory.expected_archive_share);
    assert.equal(decision.model_usage, null);
    const contacts = report.selected_analysis.verified_contacts;
    if (expected.contact_s === null) assert.deepEqual(contacts, []);
    else assert(contacts.some(({ sampled_time_s }: { sampled_time_s: number }) =>
      Math.abs(sampled_time_s - expected.contact_s!) < 0.001), JSON.stringify(contacts));
    if (expected.candidate_item) assert(report.liability_candidates.some(({ sources }: any) =>
      sources.allocation.item === expected.candidate_item));
    if (trial === "7752") {
      assert.equal(report.analysis_artifact.contact_status, "verified");
      const candidate = report.liability_candidates.find(({sources}: any) => sources.allocation.item === "III.I.4");
      assert.match(candidate.sources.allocation.url, /#page=7$/);
      assert.ok(candidate.sources.duties.some(({label}: any) => label.endsWith("98(1)(6)")));
      assert.ok(report.analysis_artifact.markers.some(({time_s}: any) => time_s === 12.12));
      assert.ok([8.1, 11].every(stamp => report.analysis_artifact.legacy_timeline.some(({time_s}: any) => time_s === stamp)));
      if (run === "3_cluster_s=0.8032") {
        assert.match(report.analysis_artifact.path, /cluster\d+\/trial7752\/output\/trial7752_analysis\.yaml$/);
        assert.equal(report.provenance.evidence_run, "6_cluster_s=0.5947");
      }
      const archived = assessmentArchive(work, batch, scope.ego, run, trial)!;
      const { record } = readSelectedAnalysis(work, { ...scope, archive: archived.sha256, clustering: archived.clusteringSha256 },
        report.analysis_artifact.sha256);
      const context = liabilityTrialContext(record);
      assert.ok(record.legacy?.decision_timeline.some(({ time_s }: { time_s: number }) => time_s === 11));
      assert.ok(context?.nearby_facts.length);
      const savedFile = path.join(work, report.analysis_artifact.path);
      const goodBytes = fs.readFileSync(savedFile);
      try {
        fs.appendFileSync(savedFile, "\n# modified fixture\n");
        const tampered = await share(req({ ...scope, analysisSha256: report.analysis_artifact.sha256 }));
        assert.equal(tampered.status, 409);
      } finally {
        fs.writeFileSync(savedFile, goodBytes);
      }
    }
    if (trial === "7708") {
      assert.equal(report.analysis_artifact.contact_status, "unavailable");
      assert.match(report.analysis_artifact.path, /cluster\d+\/trial7708/);
    }
    console.log(JSON.stringify({ batch, run, trial, geometry: report.geometry_check?.status ?? "unavailable",
      contact: report.analysis_artifact.contact_status, observed: report.selected_analysis.verified_contacts,
      candidate: report.liability_candidates.map(({sources}: any) => sources.allocation.item), share: decision.status }));
  }
  if (syntheticOnly) await checkSyntheticShare(stub);
  if (stub) {
    const legacyScope = { batch: "8", ego: "ITRI", trial: "11217", run: "3_cluster_s=0.8032" };
    const archived = assessmentArchive(work, legacyScope.batch, legacyScope.ego, legacyScope.run, legacyScope.trial)!;
    const identity = { ...legacyScope, archive: archived.sha256, clustering: archived.clusteringSha256 };
    const preliminary = await local(req({ ...legacyScope, actors: {}, archivedMotion: true }));
    assert.equal(preliminary.status, 200);
    const oldReport = await preliminary.json();
    const selected_analysis = { ...oldReport.selected_analysis, markers: [] };
    publishSelectedAnalysis(work, identity, selected_analysis, legacyScope.run, true, (artifact: { sha256: string }) => {
      writeScopedReport(work, identity, artifact.sha256, "assessment",
        { ...oldReport, selected_analysis, analysis_artifact: artifact });
    });
    const restore = (scope = legacyScope) => loadTrial(new NextRequest(
      `http://localhost/api?${new URLSearchParams({ ...scope, purpose: "assessment" })}`,
    ));
    const listed = async () => (await (await listAssessments(new NextRequest(
      "http://localhost/api?batchId=8&egoName=ITRI&run=3_cluster_s%3D0.8032",
    ))).json()).trial_ids;
    const legacy = await (await restore()).json();
    assert.equal(legacy.report_status, "saved");
    assert.equal(legacy.analysis_artifact.timeline_origin, "replay_evidence");
    assert.equal(legacy.analysis_artifact.contact_status, "unavailable");
    assert.deepEqual(legacy.analysis_artifact.replay_timeline.map(({ time_s }: { time_s: number }) => time_s.toFixed(2)), ["11.10"]);
    assert.ok((await listed()).includes("11217"));
    assert.equal((await restore({ ...legacyScope, run: "6_cluster_s=0.5947" })).status, 404);
    const rerun = { ...legacyScope, actors: {}, archivedMotion: true, workflow: "selected_trial", model: "gemini-3.1-flash-lite" };
    assert.equal((await local(req({ ...rerun, apiKey: "synthetic-failure" }))).status, 422);
    assert.deepEqual(await (await restore()).json(), legacy);
    assert.throws(() => publishSelectedAnalysis(work, identity, oldReport.selected_analysis, legacyScope.run, true, () => {
      throw new Error("Assessment report could not be written");
    }), /could not be written/);
    assert.deepEqual(await (await restore()).json(), legacy);
    assert.equal((await local(req({ ...rerun, apiKey: "synthetic-test" }))).status, 422);
    assert.deepEqual(await (await restore()).json(), legacy);
    fs.appendFileSync(path.join(work, legacy.analysis_artifact.path), "\n# damaged fixture\n");
    assert.equal((await restore()).status, 404);
    assert.ok(!(await listed()).includes("11217"));
    console.log("Trial 11217 restored and blocked a rerun without an indexed recording.");
    for (const [trial, run, contact] of [
      ["7752", "6_cluster_s=0.5947", "verified"],
      ["7752", "3_cluster_s=0.8032", "verified"],
      ["7981", "3_cluster_s=0.8032", "verified"],
      ["7342", "3_cluster_s=0.8032", "verified"],
      ["7708", "6_cluster_s=0.5947", "verified"],
    ]) {
      const scope = { batch: "8", ego: "ITRI", trial, run };
      const request = { ...scope, actors: {}, archivedMotion: true,
        workflow: "selected_trial", model: "gemini-3.1-flash-lite", apiKey: "synthetic-test" };
      const job = crypto.randomUUID();
      const params = new URLSearchParams({ purpose: "progress", job });
      const response = await local(new NextRequest("http://localhost/api", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Assessment-Job": job }, body: JSON.stringify(request),
      }));
      const progress = await loadTrial(new NextRequest(`http://localhost/api?${params}`));
      assert.equal((await progress.json()).percent, 100);
      const report = await response.json();
      assert.equal(response.status, 200, JSON.stringify(report));
      assert.equal(report.analysis_artifact.contact_status, contact);
      assert.match(report.analysis_artifact.path, new RegExp(`/trial${trial}(?:_medoid)?/output/trial${trial}_analysis\\.yaml$`));
      assert.equal(report.analysis_artifact.trial_timeline.length, 8);
      assert.equal(report.selected_analysis.decision_timeline.length, 8);
      const pack = path.join(work, report.provenance.selected_trial_inputs);
      assert.equal(fs.readFileSync(path.join(pack, `processed/context_trial${trial}.md`), "utf8"), "fixture");
      assert.equal(fs.readFileSync(path.join(pack, "processed/snapshots/fixture.jpg"), "utf8"), "fixture");
      if (["7981", "7342", "7708"].includes(trial)) {
        assert.equal(report.bev_frames, 6);
        assert.match(report.analysis_artifact.trial_timeline.at(-1).label, /^Contact between Ego and CuttingIn/);
      }
      assert.deepEqual(report.analysis_artifact.legacy_timeline, []);
      const query = new URLSearchParams({ ...scope, purpose: "assessment" });
      const restored = await loadTrial(new NextRequest(`http://localhost/api?${query}`));
      assert.deepEqual((await restored.json()).analysis_artifact.trial_timeline, report.analysis_artifact.trial_timeline);
      const result = await share(req({ ...scope, workflow: "selected_trial", analysisSha256: report.analysis_artifact.sha256 }));
      assert.equal((await result.json()).status, "no_match");
      console.log(JSON.stringify({ selected_trial: trial, contact, timeline: report.analysis_artifact.trial_timeline.length }));
    }
  }
} finally {
  process.chdir(repo);
  fs.rmSync(work, { recursive: true, force: true });
}
