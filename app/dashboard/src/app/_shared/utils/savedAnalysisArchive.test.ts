import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { archivedCaseStudyHeatmapUrl, CASE_STUDY_3, readSavedAnalysisArchive, verifiedCaseStudyMotion } from "./savedAnalysisArchive";

test("local motion is used only for the verified Batch 8 Payload identity", () => {
  const motion = { id: 22249, url: "https://gpl-odd-payloadcms.chiu41.com/api/documents/file/trajectories-249.zip" };
  assert.equal(verifiedCaseStudyMotion("8", "ITRI", 208, motion), CASE_STUDY_3.motionUrl);
  assert.equal(verifiedCaseStudyMotion("8", "ITRI", "210", motion), CASE_STUDY_3.motionUrl);
  assert.equal(verifiedCaseStudyMotion("7", "ITRI", 208, motion), null);
  assert.equal(verifiedCaseStudyMotion("8", "ITRI", 999, motion), null);
  assert.equal(verifiedCaseStudyMotion("8", "ITRI", 208, { ...motion, id: 22248 }), null);
  assert.equal(verifiedCaseStudyMotion("8", "ITRI", 208, { ...motion, url: motion.url + "?variant=other" }), null);
});

test("archived Heatmap PNG references resolve to the configured Payload mirror", () => {
  const file = "/api/documents/file/ITRI_EgoSpeed_time_fullheatmap-4.png";
  const source = "https://gpl-odd-payloadcms.chiu41.com" + file;
  const payload = "http://payload.example:3020";
  assert.equal(archivedCaseStudyHeatmapUrl(source, payload), payload + file);
  assert.equal(archivedCaseStudyHeatmapUrl(source, ""), source);
  assert.equal(archivedCaseStudyHeatmapUrl(source + "?other=1", payload), source + "?other=1");
  const other = "https://other.example" + file;
  assert.equal(archivedCaseStudyHeatmapUrl(other, payload), other);
});

test("loads a canonical ZIP and keeps the saved clustering selection", async () => {
  const zip = new JSZip();
  zip.file("nested/selected.json", '{"ITRI":{"clusteringIndex":2}}');
  zip.file("nested/other.json", '{"wrong":true}');
  zip.file("nested/trajectories.json", '{"ITRI":{"mfpca":{}}}');
  const result = await readSavedAnalysisArchive(await zip.generateAsync({ type: "arraybuffer" }), "saved.zip");
  assert.deepEqual(result, {
    analysis: { ITRI: { mfpca: {} } }, selection: { ITRI: { clusteringIndex: 2 } },
  });
});

test("loads the legacy arbitrary JSON entry, ZIP signature, and direct JSON", async () => {
  const zip = new JSZip();
  zip.file("sc1_please-1.json", '{"ITRI":{}}');
  const expected = { analysis: { ITRI: {} }, selection: null };
  assert.deepEqual(await readSavedAnalysisArchive(await zip.generateAsync({ type: "arraybuffer" }), "legacy"), expected);
  assert.deepEqual(await readSavedAnalysisArchive(new TextEncoder().encode('{"ITRI":{}}').buffer, "legacy.json"), expected);
});

test("a selection-only ZIP cannot replace the current analysis", async () => {
  const zip = new JSZip();
  zip.file("selected.json", "{}");
  await assert.rejects(readSavedAnalysisArchive(await zip.generateAsync({ type: "arraybuffer" }), "saved.zip"),
    /No analysis JSON/);
});
