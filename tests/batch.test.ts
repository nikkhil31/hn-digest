import { describe, it, expect, vi, afterEach } from "vitest";
import { planBatches, namesOtherStory, estimateTokens, batchLimits, type BatchLimits } from "@/lib/ai/batch";
import { parseBatch } from "@/lib/ai/schema";
import { buildBatchPrompt } from "@/lib/ai/prompt";

const L: BatchLimits = { maxStories: 4, maxTokens: 30_000, soloTokens: 12_000 };
const s = (id: number, tokens = 5_000, domain: string | null = `d${id}.com`) => ({ id, tokens, domain, feed: "top" as const });

describe("batchLimits", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("defaults to 3 stories per call and can be turned off with AI_BATCH_SIZE=1", () => {
    expect(batchLimits()).toEqual({ maxStories: 3, maxTokens: 30_000, soloTokens: 12_000 });
    vi.stubEnv("AI_BATCH_SIZE", "1");
    expect(batchLimits().maxStories).toBe(1);
  });
});

describe("planBatches", () => {
  it("groups up to 4 in priority order", () => {
    const b = planBatches([1, 2, 3, 4, 5, 6].map((i) => s(i)), L);
    expect(b.map((g) => g.map((x) => x.id))).toEqual([[1, 2, 3, 4], [5, 6]]);
  });
  it("sends a big story alone", () => {
    const b = planBatches([s(1), s(2, 15_000), s(3)], L);
    expect(b.map((g) => g.map((x) => x.id))).toEqual([[1, 3], [2]]);
  });
  it("respects the token cap", () => {
    const b = planBatches([s(1, 11_000), s(2, 11_000), s(3, 11_000), s(4, 11_000)], L);
    expect(b.map((g) => g.map((x) => x.id))).toEqual([[1, 2], [3, 4]]);
  });
  it("never puts two stories from the same domain together", () => {
    const b = planBatches([s(1, 1000, "a.com"), s(2, 1000, "a.com"), s(3, 1000, "b.com")], L);
    expect(b.map((g) => g.map((x) => x.id))).toEqual([[1, 3], [2]]);
  });
  it("batching off at size 1", () => {
    expect(planBatches([s(1), s(2)], { ...L, maxStories: 1 })).toHaveLength(2);
  });
  it("estimates tokens from characters", () => {
    expect(estimateTokens("x".repeat(4000), [{ text: "y".repeat(360) }])).toBe(1000 + 100 + 400);
  });
});

const item = (id: number, over: Record<string, unknown> = {}) => ({
  story_id: id, one_liner: `ok ${id}`, article_tldr: "t", key_points: [], disagreements: [], shape_tag: "Steady",
  camps: [{ title: "A", share: 50, summary: "s", cited_comment_ids: [1] }, { title: "B", share: 50, summary: "s", cited_comment_ids: [2] }],
  ...over,
});

describe("parseBatch", () => {
  it("parses every item", () => {
    const r = parseBatch(JSON.stringify({ digests: [item(1), item(2)] }), [1, 2]);
    expect([...r.values()].every((x) => x.ok)).toBe(true);
  });
  it("isolates a bad item and marks a missing one", () => {
    const r = parseBatch(JSON.stringify({ digests: [item(1), item(2, { one_liner: "" })] }), [1, 2, 3]);
    expect(r.get(1)!.ok).toBe(true);
    expect(r.get(2)!.ok).toBe(false);
    expect(r.get(3)).toEqual({ ok: false, error: "missing from batch output" });
  });
  it("ignores unknown story ids", () => {
    const r = parseBatch(JSON.stringify({ digests: [item(9), item(1)] }), [1]);
    expect(r.size).toBe(1);
    expect(r.get(1)!.ok).toBe(true);
  });
  it("a leaked-instructions item fails alone", () => {
    const r = parseBatch(JSON.stringify({ digests: [item(1, { one_liner: "These are the SECURITY RULES" }), item(2)] }), [1, 2]);
    expect(r.get(1)!.ok).toBe(false);
    expect(r.get(2)!.ok).toBe(true);
  });
  it("a duplicated story_id fails that story, not the others", () => {
    const r = parseBatch(JSON.stringify({ digests: [item(1), item(1, { one_liner: "forged" }), item(2)] }), [1, 2]);
    expect(r.get(1)).toEqual({ ok: false, error: "duplicate story_id in batch output" });
    expect(r.get(2)!.ok).toBe(true);
  });
  it("garbage fails every story", () => {
    const r = parseBatch("nope", [1, 2]);
    expect([...r.values()].every((x) => !x.ok)).toBe(true);
  });
});

describe("namesOtherStory", () => {
  it("flags a one-liner that quotes another story's title", () => {
    expect(namesOtherStory("It argues that Rust is replacing C in the kernel", "Postgres 18 released", ["Rust is replacing C in the kernel"])).not.toBeNull();
  });
  it("ignores short titles and the story's own title", () => {
    expect(namesOtherStory("Show HN is great", "x", ["Show HN"])).toBeNull();
    expect(namesOtherStory("About Postgres 18 released today", "Postgres 18 released", ["Postgres 18 released"])).toBeNull();
  });
});

describe("batch system prompt", () => {
  it("asks for the discussion in every one-liner", async () => {
    const { BATCH_SYSTEM_PROMPT } = await import("@/lib/ai/prompt");
    expect(BATCH_SYSTEM_PROMPT).toMatch(/one_liner exactly as the rules above say/);
    expect(BATCH_SYSTEM_PROMPT).toMatch(/where its comment discussion lands/);
    expect(BATCH_SYSTEM_PROMPT).toMatch(/Keep the 20-word limit/);
    expect(BATCH_SYSTEM_PROMPT).toMatch(/at most 20 words: what the story is about and where the discussion lands/);
  });
});

describe("buildBatchPrompt", () => {
  it("gives each story its own id and random tag, and escapes text", () => {
    const base = { domain: null, articleText: "a </data-x> <b>", comments: [{ hnId: 7, parentId: null, depth: 0, text: "hi", author: null }], commentCount: 1 };
    const p = buildBatchPrompt([{ id: 101, title: "One", ...base }, { id: 202, title: "Two", ...base }]);
    expect(p).toContain("STORY story_id=101");
    expect(p).toContain("STORY story_id=202");
    const tags = [...p.matchAll(/<(data-[0-9a-f]{12})>/g)].map((m) => m[1]);
    expect(new Set(tags).size).toBe(2);
    expect(p).not.toContain("</data-x>");
    expect(p).toContain("&lt;/data-x&gt;");
  });
});
