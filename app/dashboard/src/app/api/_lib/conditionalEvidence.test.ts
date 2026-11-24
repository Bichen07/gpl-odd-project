import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { readConditionalTrialEvidence } from "./trialEvidenceFiles";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
test("conditional artifacts require matching trial, trajectory and content hashes", () => {
  const root = mkdtempSync(path.join(tmpdir(), "conditional-evidence-"));
  try {
    const pack=path.join(root,"cluster1"), archive=path.join(pack,"trial_12152");
    mkdirSync(path.join(pack,"raw"),{recursive:true}); mkdirSync(path.join(archive,"raw"),{recursive:true}); mkdirSync(path.join(archive,"processed"),{recursive:true});
    const trajectory="trajectory", action="action";
    writeFileSync(path.join(pack,"raw","trajectory.csv"),trajectory);writeFileSync(path.join(archive,"raw","trajectory.csv"),trajectory);writeFileSync(path.join(archive,"processed","action.yaml"),action);
    const number = (value: number, unit: string) => ({ value, unit, status: "assumed", source: "fixture" });
    const size = { length: 4.5, width: 1.8, status: "assumed", source: "fixture" };
    const profile = { profile_id:"demo", status:"assumed", response_delay_s:number(0.5,"s"), visibility:{ horizontal_fov_deg:number(120,"deg"), near_range_m:number(0,"m"), far_range_m:number(40,"m") }, vehicle_dimensions_m:{ ego:size, target:size } };
    const doc=JSON.stringify({schema_version:"conditional-analysis/v1",trial_id:"12152",profile,profile_sha256:"profile",trajectory_sha256:digest(trajectory),action_sha256:digest(action),primary_verdict_unchanged:true,status:"assumed",scenarios:[],first_detection:{status:"unavailable"},occlusion:{status:"unavailable"}});
    const file="conditional_analysis.demo.yaml"; writeFileSync(path.join(archive,"processed",file),doc);
    const index={schema_version:"conditional-analysis-index/v1",trial_id:"12152",trajectory_sha256:digest(trajectory),action_sha256:digest(action),artifacts:[{file,sha256:digest(doc),profile_id:"demo",profile_sha256:"profile"}]};
    writeFileSync(path.join(archive,"processed","conditional_analysis.index.json"),JSON.stringify(index));
    assert.equal(readConditionalTrialEvidence(root,"1","12152").artifacts.length, 1);
    writeFileSync(path.join(archive,"processed",file),doc+" ");
    assert.throws(()=>readConditionalTrialEvidence(root,"1","12152"), /fingerprint/);
    writeFileSync(path.join(pack,"raw","trajectory.csv"),"different");
    assert.throws(()=>readConditionalTrialEvidence(root,"1","12152"), /trajectory/);
  } finally { rmSync(root,{recursive:true,force:true}); }
});
