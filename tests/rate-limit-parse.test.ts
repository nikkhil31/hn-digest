import { describe, it, expect } from "vitest";
import { parseRateLimit } from "@/lib/ai/gemini";

const body = (quotaId: string, delay = "17s") => JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED", details: [
  { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId }] },
  { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: delay },
] } });

describe("parseRateLimit", () => {
  it("reads a per-minute quota and its retry delay", () => {
    const e = parseRateLimit(body("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "17.4s"));
    expect(e.kind).toBe("minute");
    expect(e.retryDelayMs).toBe(17_400);
  });
  it("reads a per-day quota", () => {
    expect(parseRateLimit(body("GenerateRequestsPerDayPerProjectPerModel-FreeTier")).kind).toBe("day");
  });
  it("treats an unreadable body as unknown", () => {
    const e = parseRateLimit("got status: 429 weird text");
    expect(e.kind).toBe("unknown");
    expect(e.retryDelayMs).toBeNull();
  });
  it("copes with text before the JSON", () => {
    expect(parseRateLimit("ApiError: " + body("RequestsPerDay")).kind).toBe("day");
  });
});
