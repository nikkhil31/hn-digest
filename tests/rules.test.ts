import { describe, it, expect } from "vitest";
import { needsDigest, governingFeed } from "@/lib/refresh/rules";

const now = new Date("2026-12-11T12:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3600_000);
const ex = (o: Partial<NonNullable<Parameters<typeof needsDigest>[0]["existing"]>> = {}) => ({
  status: "ready" as const, createdAt: ago(1), commentCountAtDigest: 100, failCount: 0, ...o,
});

describe("needsDigest", () => {
  it.each([
    ["top, never digested", ["top"], 10, null, true],
    ["new with 4 comments", ["new"], 4, null, false],
    ["new with 5 comments", ["new"], 5, null, true],
    ["new, already digested, grew a lot", ["new"], 500, ex(), false],
    ["top, grew 30%", ["top"], 130, ex(), true],
    ["top, grew 30% but digested 30 min ago", ["top"], 130, ex({ createdAt: new Date(now.getTime() - 30 * 60_000) }), false],
    ["top, grew 30% and digested 61 min ago", ["top"], 130, ex({ createdAt: new Date(now.getTime() - 61 * 60_000) }), true],
    ["failed, retry ignores the 60 min minimum", ["top"], 10, ex({ status: "failed", failCount: 1, createdAt: new Date(now.getTime() - 5 * 60_000) }), true],
    ["top, grew 10% but young", ["top"], 110, ex({ createdAt: ago(1) }), false],
    ["top, grew 10% and over 2h", ["top"], 110, ex({ createdAt: ago(3) }), true],
    ["top, no growth, old", ["top"], 100, ex({ createdAt: ago(9) }), false],
    ["best, grew 10% and 3h old", ["best"], 110, ex({ createdAt: ago(3) }), false],
    ["best, grew 10% and 13h old", ["best"], 110, ex({ createdAt: ago(13) }), true],
    ["new+top uses top rule", ["new", "top"], 110, ex({ createdAt: ago(3) }), true],
    ["failed, 2 fails", ["top"], 10, ex({ status: "failed", failCount: 2 }), true],
    ["failed, 3 fails", ["top"], 10, ex({ status: "failed", failCount: 3 }), false],
    ["failed, 3 fails, then grew 30%", ["top"], 130, ex({ status: "failed", failCount: 3 }), true],
    ["queued", ["best"], 10, ex({ status: "queued" }), true],
    ["no feeds", [], 10, null, false],
  ] as const)("%s", (_n, feeds, count, existing, want) => {
    expect(needsDigest({ feeds: [...feeds], commentCount: count, existing, now })).toBe(want);
  });
  it("governing feed order", () => {
    expect(governingFeed(["new", "best"])).toBe("best");
  });
});
