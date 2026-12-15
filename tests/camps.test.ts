import { describe, expect, it } from "vitest";
import { campDisplay, sharesFromCounts, splitLabel, MIN_SPLIT_COMMENTS } from "@/lib/camps";
import { cleanDigest, validateDigestObject } from "@/lib/ai/schema";
import { snippet } from "@/lib/format";

const camp = (title: string, extra: object) => ({ title, summary: "s", cited_comment_ids: [1], comment_ids: [], ...extra });
const digest = (camps: object[]) => validateDigestObject({ one_liner: "x", article_tldr: null, key_points: [], camps, disagreements: [], shape_tag: "Steady" });

describe("splitLabel", () => {
  it("reads lopsided, leaning and even splits differently", () => {
    expect(splitLabel([80, 20])).toBe("Mostly agree");
    expect(splitLabel([55, 30, 15])).toBe("Leaning");
    expect(splitLabel([40, 35, 25])).toBe("Split");
    expect(splitLabel([50, 50])).toBe("Split");
  });
});

describe("campDisplay", () => {
  const withCount = [{ title: "A", share: 67, summary: "", citedCommentIds: [1], count: 12 }, { title: "B", share: 33, summary: "", citedCommentIds: [2], count: 6 }];
  const fewListed = [{ title: "A", share: 67, summary: "", citedCommentIds: [1], count: 4 }, { title: "B", share: 33, summary: "", citedCommentIds: [2], count: 2 }];
  const legacy = withCount.map(({ count: _c, ...c }) => c);
  it("shows percentages from the threshold up", () => {
    expect(campDisplay(withCount, MIN_SPLIT_COMMENTS).mode).toBe("percent");
    expect(campDisplay(legacy, MIN_SPLIT_COMMENTS).mode).toBe("percent");
  });
  it("shows counts below it when counts exist, nothing for older digests", () => {
    expect(campDisplay(withCount, 3)).toEqual({ mode: "counts", read: 3, placed: 18, reason: "few-read" });
    expect(campDisplay(fewListed, 150)).toEqual({ mode: "counts", read: 150, placed: 6, reason: "few-placed" }); // 6 of 150 placed: not enough to size camps
    expect(campDisplay(legacy, 3)).toEqual({ mode: "hidden" });
    expect(campDisplay(withCount, null).mode).toBe("counts");
  });
});

describe("campDisplay on big threads (#40)", () => {
  const mk = (...counts: number[]) => counts.map((count, i) => ({ title: String(i), share: Math.round(100 / counts.length), summary: "", citedCommentIds: [i + 1], count }));
  it("sizes a 108-comment thread even when few comments were placed", () => {
    const d = campDisplay(mk(4, 5, 4), 108);
    expect(d).toMatchObject({ mode: "percent", basis: 13, read: 108 });
  });
  it("pins the placed-comments boundary", () => {
    expect(campDisplay(mk(7, 3), 200).mode).toBe("percent");
    expect(campDisplay(mk(6, 3), 200)).toMatchObject({ mode: "counts", reason: "few-placed" });
  });
  it("never sizes tiny threads, however many comments were placed", () => {
    expect(campDisplay(mk(20, 10), 14)).toMatchObject({ mode: "counts", reason: "few-read" });
  });
  it("keeps stored shares for digests without counts", () => {
    const legacy = mk(0, 0).map(({ count: _c, ...c }) => ({ ...c, share: 60 }));
    expect(campDisplay(legacy, 15)).toMatchObject({ mode: "percent", basis: null });
  });
});

describe("prompt", () => {
  it("asks for full membership lists and keeps the security rules", async () => {
    const { SYSTEM_PROMPT } = await import("@/lib/ai/prompt");
    expect(SYSTEM_PROMPT).toContain("not examples");
    expect(SYSTEM_PROMPT).toContain("SECURITY RULES");
    expect(SYSTEM_PROMPT).toContain("do not estimate percentages");
  });
});

describe("sharesFromCounts", () => {
  it("always sums to 100", () => {
    for (const c of [[1, 1, 1], [7, 3], [5, 3, 2], [1, 0], [13, 11, 7, 2]]) expect(sharesFromCounts(c).reduce((a, b) => a + b, 0)).toBe(100);
    expect(sharesFromCounts([2, 1])).toEqual([67, 33]);
  });
});

describe("cleanDigest camp counts", () => {
  const valid = new Set([1, 2, 3, 4, 5, 6]);
  it("derives shares from listed comments, ignoring the model's own numbers", () => {
    const d = cleanDigest(digest([
      camp("A", { share: 50, cited_comment_ids: [1], comment_ids: [1, 2, 3] }),
      camp("B", { share: 50, cited_comment_ids: [4], comment_ids: [4] }),
    ]), valid);
    expect(d.camps.map((c) => [c.count, c.share])).toEqual([[3, 75], [1, 25]]);
  });
  it("drops unknown ids and counts a comment once, in the first camp", () => {
    const d = cleanDigest(digest([
      camp("A", { cited_comment_ids: [1], comment_ids: [1, 2, 999] }),
      camp("B", { cited_comment_ids: [3], comment_ids: [2, 3] }),
    ]), valid);
    expect(d.camps.map((c) => c.count)).toEqual([2, 1]);
  });
  it("falls back to the model's shares when it lists no members", () => {
    const d = cleanDigest(digest([camp("A", { share: 60, cited_comment_ids: [1] }), camp("B", { share: 40, cited_comment_ids: [2] })]), valid);
    expect(d.camps.map((c) => [c.share, c.count])).toEqual([[60, undefined], [40, undefined]]);
  });
  it("does not invent an even split when the model gives neither members nor shares", () => {
    const d = cleanDigest(digest([camp("A", { cited_comment_ids: [1] }), camp("B", { cited_comment_ids: [2] })]), valid);
    expect(d.camps.map((c) => c.share)).toEqual([0, 0]);
    expect(campDisplay(d.camps as never, 40).mode).toBe("hidden");
  });
  it("sizes by counts only when every camp lists members", () => {
    const d = cleanDigest(digest([camp("A", { share: 70, cited_comment_ids: [1], comment_ids: [1, 2, 3] }), camp("B", { share: 30, cited_comment_ids: [4] })]), valid);
    expect(d.camps.map((c) => c.share)).toEqual([70, 30]);
  });
  it("a camp dropped for bad citations does not take members from the rest", () => {
    const d = cleanDigest(digest([
      camp("Ghost", { cited_comment_ids: [999], comment_ids: [1, 2] }),
      camp("A", { cited_comment_ids: [1], comment_ids: [1, 2] }),
      camp("B", { cited_comment_ids: [3], comment_ids: [3] }),
    ]), valid);
    expect(d.camps.map((c) => c.count)).toEqual([2, 1]);
  });
  it("produces different splits for different threads", () => {
    const a = cleanDigest(digest([camp("A", { comment_ids: [1, 2, 3, 4, 5] }), camp("B", { cited_comment_ids: [6], comment_ids: [6] })]), valid);
    expect(a.camps[0].share).toBe(83);
  });
});

describe("snippet", () => {
  it("strips markup and cuts at a word boundary", () => {
    expect(snippet("<p>Hello <i>there</i> &amp; welcome</p>", 100)).toBe("Hello there & welcome");
    const s = snippet("word ".repeat(60), 20);
    expect(s.endsWith("…")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(21);
  });
});
