import { describe, it, expect } from "vitest";
import { canSpend, dayStart, nextDayStart, DAILY_CAP, CALL_GAP_MS, FIRST_DIGEST_RESERVE, SOFT_LIMITS, emptyUsage, record } from "@/lib/ai/budget";

describe("budget", () => {
  it("enforces soft limits per feed", () => {
    const u = emptyUsage();
    for (let i = 0; i < 100; i++) record(u, "new");
    expect(canSpend("new", u)).toBe(false);
    expect(canSpend("top", u)).toBe(true);
  });
  it("enforces the hard cap", () => {
    const u = emptyUsage();
    u.total = DAILY_CAP;
    expect(canSpend("top", u)).toBe(false);
  });
  it("keeps the first-digest reserve out of the Top soft limit", () => {
    const u = emptyUsage();
    u.total = u.byFeed.top = SOFT_LIMITS.top - FIRST_DIGEST_RESERVE;
    expect(u.total).toBeLessThan(DAILY_CAP - FIRST_DIGEST_RESERVE); // the cap alone would not stop it
    expect(canSpend("top", u, undefined, undefined, true)).toBe(false);
    expect(canSpend("top", u)).toBe(true); // first digests may still use the reserve
    expect(canSpend("best", u, undefined, undefined, true)).toBe(true); // Best re-digests are not held back by Top's reserve
    u.byFeed.top--; u.total--;
    expect(canSpend("top", u, undefined, undefined, true)).toBe(true);
  });
  it("keeps the first-digest reserve out of the daily cap", () => {
    const u = emptyUsage();
    u.total = DAILY_CAP - FIRST_DIGEST_RESERVE;
    expect(canSpend("best", u, undefined, undefined, true)).toBe(false);
    expect(canSpend("best", u)).toBe(true);
  });
  it("spaces calls 6s apart by default (10 per minute)", () => {
    expect(CALL_GAP_MS).toBe(6_000);
  });
  it("the budget day starts at midnight Pacific, not UTC", () => {
    // winter (PST, UTC-8)
    expect(dayStart(new Date("2026-12-11T23:59:00Z")).toISOString()).toBe("2026-12-11T08:00:00.000Z");
    expect(dayStart(new Date("2026-12-11T07:59:00Z")).toISOString()).toBe("2026-12-10T08:00:00.000Z");
    // summer (PDT, UTC-7)
    expect(dayStart(new Date("2026-07-01T06:59:00Z")).toISOString()).toBe("2026-06-30T07:00:00.000Z");
    expect(dayStart(new Date("2026-07-01T07:00:00Z")).toISOString()).toBe("2026-07-01T07:00:00.000Z");
  });
  it("does not round up into the next second at Pacific midnight", () => {
    expect(dayStart(new Date("2026-12-13T08:00:00.500Z")).toISOString()).toBe("2026-12-13T08:00:00.000Z");
    expect(dayStart(new Date("2026-12-13T07:59:59.999Z")).toISOString()).toBe("2026-12-12T08:00:00.000Z");
  });
  it("next reset is the next Pacific midnight, also across a DST change", () => {
    expect(nextDayStart(new Date("2026-12-11T12:00:00Z")).toISOString()).toBe("2026-12-12T08:00:00.000Z");
    expect(nextDayStart(new Date("2026-03-08T12:00:00Z")).toISOString()).toBe("2026-03-09T07:00:00.000Z");
    expect(nextDayStart(new Date("2026-11-01T12:00:00Z")).toISOString()).toBe("2026-11-02T08:00:00.000Z");
  });
  it("top is protected: new exhausting its limit leaves room", () => {
    const u = emptyUsage();
    for (let i = 0; i < 100; i++) record(u, "new");
    for (let i = 0; i < 60; i++) record(u, "best");
    expect(canSpend("top", u)).toBe(true);
  });
});
