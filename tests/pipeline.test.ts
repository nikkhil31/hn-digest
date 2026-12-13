import { describe, it, expect } from "vitest";
import { selectComments, stripHtml } from "@/lib/ai/select";
import { cleanDigest, digestSchema } from "@/lib/ai/schema";
import { flattenComments } from "@/lib/hn/algolia";
import { extractFromHtml, fetchArticle, isSafeUrl, resolvesPublic } from "@/lib/article/extract";
import { makeDigest } from "@/lib/ai/gemini";
import { isAuthorized, secretTooShort } from "@/lib/auth";
import { cleanCommentHtml } from "@/lib/sanitize";
import tree from "./fixtures/algolia-item.json";

describe("algolia flattening", () => {
  it("assigns depth and drops deleted nodes", () => {
    const flat = flattenComments(tree as never);
    expect(flat.map((c) => [c.hnId, c.depth])).toEqual([[101, 0], [102, 1], [103, 2], [104, 0]]);
    expect(flat.find((c) => c.hnId === 105)).toBeUndefined();
  });
});

describe("comment selection", () => {
  const mk = (n: number, depth: number, text = "hi") => Array.from({ length: n }, (_, i) => ({ hnId: depth * 1000 + i, parentId: null, depth, text, author: "a" }));
  it("is breadth first, caps at 150 and depth 4", () => {
    const all = [...mk(100, 1), ...mk(100, 0), ...mk(10, 5)];
    const sel = selectComments(all);
    expect(sel).toHaveLength(150);
    expect(sel.slice(0, 100).every((c) => c.depth === 0)).toBe(true);
    expect(sel.some((c) => c.depth > 4)).toBe(false);
  });
  it("skips dead and trims to 800 chars, strips html", () => {
    const sel = selectComments([
      { hnId: 1, parentId: null, depth: 0, text: "x".repeat(2000), author: "a" },
      { hnId: 2, parentId: null, depth: 0, text: "dead", author: "a", dead: true },
    ]);
    expect(sel).toHaveLength(1);
    expect(sel[0].text).toHaveLength(800);
    expect(stripHtml("<p>a &amp; b<br>c")).toBe("a & b c");
  });
});

describe("citation validation", () => {
  const raw = digestSchema.parse({
    one_liner: "x",
    camps: [
      { title: "A", share: 50, summary: "s", cited_comment_ids: [1, 999] },
      { title: "B", share: 30, summary: "s", cited_comment_ids: [2] },
      { title: "C", share: 20, summary: "s", cited_comment_ids: [888] },
    ],
  });
  it("drops invalid citations and camps left with none, shares sum to 100", () => {
    const d = cleanDigest(raw, new Set([1, 2]));
    expect(d.camps.map((c) => c.title)).toEqual(["A", "B"]);
    expect(d.camps.reduce((s, c) => s + c.share, 0)).toBe(100);
    expect(d.camps[0].citedCommentIds).toEqual([1]);
  });
  it("saves without camps when fewer than two remain", () => {
    expect(cleanDigest(raw, new Set([1])).camps).toEqual([]);
  });
});

describe("makeDigest", () => {
  const input = { title: "t", domain: null, articleText: "a", comments: [{ hnId: 1, parentId: null, depth: 0, text: "c", author: "a" }], commentCount: 1 };
  it("retries once on bad JSON", async () => {
    let n = 0;
    const out = await makeDigest(input, async () => ({ text: n++ === 0 ? "nope" : JSON.stringify({ one_liner: "ok" }), tokensIn: 1, tokensOut: 1 }));
    expect(out.calls).toBe(2);
    expect(out.digest.oneLiner).toBe("ok");
  });
  it("throws after second bad output", async () => {
    await expect(makeDigest(input, async () => ({ text: "{}", tokensIn: 0, tokensOut: 0 }))).rejects.toThrow();
  });
});

describe("misc safety", () => {
  it("auth", () => {
    expect(isAuthorized("Bearer s3", "s3")).toBe(true);
    expect(isAuthorized("Bearer nope", "s3")).toBe(false);
    expect(isAuthorized(null, "s3")).toBe(false);
    expect(isAuthorized("Bearer ", "")).toBe(false);
    expect(secretTooShort(undefined)).toBe(true);
    expect(secretTooShort("x".repeat(31))).toBe(true);
    expect(secretTooShort("x".repeat(32))).toBe(false);
  });
  it("ssrf guard", () => {
    expect(isSafeUrl("http://169.254.169.254/x")).toBe(false);
    expect(isSafeUrl("http://localhost:3000")).toBe(false);
    expect(isSafeUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeUrl("https://example.com/a")).toBe(true);
    expect(isSafeUrl("http://100.64.0.1/")).toBe(false);
    expect(isSafeUrl("http://2130706433/")).toBe(false); // 127.0.0.1 in decimal
    expect(isSafeUrl("https://example.com:6379/")).toBe(false);
  });
  it("ssrf guard checks DNS and every redirect hop", async () => {
    expect(await resolvesPublic("https://evil.example/", async () => ["10.0.0.5"])).toBe(false);
    expect(await resolvesPublic("https://ok.example/", async () => ["93.184.216.34"])).toBe(true);
    const real = globalThis.fetch;
    const seen: string[] = [];
    globalThis.fetch = (async (u: string) => {
      seen.push(u);
      return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } });
    }) as typeof fetch;
    try {
      const r = await fetchArticle("https://ok.example/a", async () => ["93.184.216.34"]);
      expect(r).toEqual({ ok: false, reason: "unsafe url" });
      expect(seen).toEqual(["https://ok.example/a"]);
    } finally { globalThis.fetch = real; }
  });
  it("sanitises comment html", () => {
    const out = cleanCommentHtml('<p>hi<script>x()</script><a href="javascript:alert(1)">l</a><a href="https://e.com">ok</a></p>');
    expect(out).not.toContain("script");
    expect(out).not.toContain("javascript:");
    expect(out).toContain('rel="nofollow noopener noreferrer"');
  });
  it("readability marks thin pages unreadable", () => {
    expect(extractFromHtml("<html><body><p>paywall</p></body></html>", "https://x.com").ok).toBe(false);
  });
});
