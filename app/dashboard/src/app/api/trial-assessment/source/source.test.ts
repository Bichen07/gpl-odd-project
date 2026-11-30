import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET } from "./route";

test("source availability checks only catalog URLs and handles an unavailable PDF", async () => {
  const originalFetch = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request) => {
    requested.push(String(url));
    return new Response(null, { status: 404 });
  }) as typeof fetch;
  try {
    const request = (id: string) => new NextRequest(
      "http://localhost/api/trial-assessment/source?" + new URLSearchParams({ id }),
    );
    assert.equal((await GET(request("https://example.com/"))).status, 404);
    assert.equal(requested.length, 0);
    const result = await GET(request("路段同向事故-(三)-1"));
    assert.deepEqual(await result.json(), { available: false });
    assert.deepEqual(requested, ["https://www.rootlaw.com.tw/Attach/L-Doc/B040040001005200-1080412-6000-001.pdf"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
