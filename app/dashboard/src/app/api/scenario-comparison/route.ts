import { NextResponse } from "next/server";
import path from "node:path";
import { readScenarioComparison } from "../_lib/scenarioComparison";

export const dynamic = "force-dynamic";

function projectRoot(start: string) {
  let current = start;
  for (let depth = 0; depth < 8; depth += 1) {
    if (path.basename(current) === "gpl-odd-project") return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error("Project root not found.");
}

export async function GET() {
  try {
    const data = readScenarioComparison(path.join(projectRoot(process.cwd()), "results/scenario_comparisons/case2-case3-v2"));
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Comparison data unavailable.";
    const status = /ENOENT|not found/i.test(message) ? 404 : 409;
    return NextResponse.json({ error: message }, { status });
  }
}
