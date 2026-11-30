import { NextRequest, NextResponse } from "next/server";
import { allocationIndex } from "../allocationIndex";

export const runtime = "nodejs";

const PDF_COPY = "https://www.rootlaw.com.tw/Attach/L-Doc/B040040001005200-1080412-6000-001.pdf";

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  const index = allocationIndex();
  const known = index.rows.some((row) => row.id === id || row.item === id);
  if (!known) return NextResponse.json({ available: false }, { status: 404 });

  try {
    const response = await fetch(PDF_COPY, {
      method: "GET", headers: { Range: "bytes=0-0" }, redirect: "error",
      signal: AbortSignal.timeout(4000), cache: "no-store",
    });
    await response.body?.cancel();
    return NextResponse.json({ available: response.ok });
  } catch {
    return NextResponse.json({ available: false });
  }
}
