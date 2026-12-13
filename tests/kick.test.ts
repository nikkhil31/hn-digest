import { describe, it, expect, vi } from "vitest";
import { shouldKick, kickRefresh, STALE_AFTER_MIN } from "@/lib/refresh/kick";

const now = new Date("2026-12-13T12:00:00Z");
const ago = (m: number) => new Date(now.getTime() - m * 60_000);
const prod = { VERCEL_ENV: "production", REFRESH_SECRET: "x".repeat(32) };

describe("shouldKick", () => {
  it("kicks when the last run is stale or missing", () => {
    expect(shouldKick(ago(STALE_AFTER_MIN + 1), now, prod)).toBe(true);
    expect(shouldKick(null, now, prod)).toBe(true);
  });
  it("does not kick when fresh", () => expect(shouldKick(ago(10), now, prod)).toBe(false));
  it("does not kick outside production or without a secret", () => {
    expect(shouldKick(ago(999), now, { ...prod, VERCEL_ENV: "preview" })).toBe(false);
    expect(shouldKick(ago(999), now, { VERCEL_ENV: "production" })).toBe(false);
  });
  it("does not kick during the production build", () => {
    expect(shouldKick(ago(999), now, { ...prod, NEXT_PHASE: "phase-production-build" })).toBe(false);
  });
});

describe("kickRefresh", () => {
  it("calls /api/refresh with the bearer secret", async () => {
    vi.stubEnv("REFRESH_SECRET", "s".repeat(32));
    const f = vi.fn().mockResolvedValue(new Response("{}"));
    await kickRefresh(f as unknown as typeof fetch);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/refresh$/);
    expect(init.headers.authorization).toBe(`Bearer ${"s".repeat(32)}`);
    vi.unstubAllEnvs();
  });
  it("swallows fetch errors", async () => {
    await expect(kickRefresh((() => Promise.reject(new Error("down"))) as unknown as typeof fetch)).resolves.toBeUndefined();
  });
});
