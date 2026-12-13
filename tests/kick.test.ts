import { describe, it, expect } from "vitest";
import { shouldKick, STALE_AFTER_MIN } from "@/lib/refresh/kick";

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
});
