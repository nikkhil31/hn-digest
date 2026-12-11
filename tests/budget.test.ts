import { describe, it, expect } from "vitest";
import { canSpend, dayStart, emptyUsage, record } from "@/lib/ai/budget";

describe("budget", () => {
  it("enforces soft limits per feed", () => {
    const u = emptyUsage();
    for (let i = 0; i < 100; i++) record(u, "new");
    expect(canSpend("new", u)).toBe(false);
    expect(canSpend("top", u)).toBe(true);
  });
  it("enforces the hard cap", () => {
    const u = emptyUsage();
    u.total = 400;
    expect(canSpend("top", u)).toBe(false);
  });
  it("day starts at UTC midnight (fake clock)", () => {
    expect(dayStart(new Date("2026-12-11T23:59:00Z")).toISOString()).toBe("2026-12-11T00:00:00.000Z");
  });
  it("top is protected: new exhausting its limit leaves room", () => {
    const u = emptyUsage();
    for (let i = 0; i < 100; i++) record(u, "new");
    for (let i = 0; i < 60; i++) record(u, "best");
    expect(canSpend("top", u)).toBe(true);
  });
});
