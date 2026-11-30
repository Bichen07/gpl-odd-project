import fs from "node:fs";
import path from "node:path";

export type AllocationShare = { actor: string; percentage: number };
export type AllocationIndexRow = {
  id: string;
  section: string;
  item: string;
  page: number;
  when: string;
  text: string;
  shares: AllocationShare[];
  statute: string;
};

type AllocationIndexFile = {
  pdf_sha256: string;
  page_count: number;
  rows: AllocationIndexRow[];
};

function indexFile() {
  const candidates = [
    path.resolve(process.cwd(), "data/liability/nlia-2014-05-index.json"),
    path.resolve(process.cwd(), "../../data/liability/nlia-2014-05-index.json"),
  ];
  const found = candidates.find((file) => fs.existsSync(file));
  if (!found) throw new Error("The NLIA allocation index is missing.");
  return found;
}

let cached: AllocationIndexFile | undefined;

export function allocationIndex() {
  if (!cached) cached = JSON.parse(fs.readFileSync(indexFile(), "utf8")) as AllocationIndexFile;
  return cached;
}
