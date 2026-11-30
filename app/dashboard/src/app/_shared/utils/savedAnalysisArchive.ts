import JSZip from "jszip";

export const CASE_STUDY_3 = {
  batchId: "8",
  title: "Case Study 3 · Archived demo",
  run: "3_cluster_s=0.8032",
  legacyFixture: "lab_casestudy3.fixture.zip",
  motionUrl: "/api/local-case-study-3?file=motion",
  motionSha256: "83c3f04321c5a842476283c65805108170103ea0a9c42704bad60f5bfbb8a6ac",
  clusteringSha256: "e1a5f40ea7db09cec462b0cf6884c6ec173fb4d98cc0a156ea20bfaf8256f506",
};

export function verifiedCaseStudyMotion(
  batchId: string | undefined,
  ego: string,
  saveId: unknown,
  motion: { id?: unknown; url?: string | null },
) {
  return batchId === CASE_STUDY_3.batchId && ego === "ITRI" &&
    (String(saveId) === "208" || String(saveId) === "210") &&
    String(motion.id) === "22249" &&
    motion.url === "https://gpl-odd-payloadcms.chiu41.com/api/documents/file/trajectories-249.zip"
    ? CASE_STUDY_3.motionUrl : null;
}

export function archivedCaseStudyHeatmapUrl(url: string, payloadBase: string): string {
  try {
    const source = new URL(url);
    const payload = new URL(payloadBase);
    if (source.origin === "https://gpl-odd-payloadcms.chiu41.com" &&
        /^\/api\/documents\/file\/ITRI_[\w-]+_time_fullheatmap[\w-]*\.png$/.test(source.pathname) &&
        !source.search && !source.hash && ["http:", "https:"].includes(payload.protocol)) {
      return new URL(source.pathname, payload.origin).href;
    }
  } catch {
    return url;
  }
  return url;
}

export async function readSavedAnalysisArchive(bytes: ArrayBuffer, filename: string) {
  const signature = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2));
  if (!filename.toLowerCase().endsWith(".zip") && (signature[0] !== 0x50 || signature[1] !== 0x4b)) {
    return { analysis: JSON.parse(new TextDecoder().decode(bytes)), selection: null };
  }
  const zip = await JSZip.loadAsync(bytes);
  const files = Object.values(zip.files).filter((file) => !file.dir && file.name.endsWith(".json"));
  const basename = (name: string) => name.split("/").pop();
  const selection = files.find((file) => basename(file.name) === "selected.json");
  const analysis = files.find((file) => basename(file.name) === "trajectories.json") ??
    files.find((file) => file !== selection);
  if (!analysis) throw new Error("No analysis JSON file found in ZIP.");
  return {
    analysis: JSON.parse(await analysis.async("text")),
    selection: selection ? JSON.parse(await selection.async("text")) : null,
  };
}
