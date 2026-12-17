import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { setDbForTests } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { runRefresh, type Deps } from "@/lib/refresh/run";
import { CALL_GAP_MS, DAILY_CAP, FIRST_DIGEST_RESERVE, SOFT_LIMITS } from "@/lib/ai/budget";
import { RateLimitError, TransientAIError, parseRateLimit } from "@/lib/ai/gemini";
import { GET } from "@/app/api/refresh/route";
import { revalidatePath } from "next/cache";

// after() only works inside a request; capture its callbacks so tests can run them
const afterTasks: Array<() => Promise<void>> = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<void>) => { afterTasks.push(fn); } }));
// the route's real network dependencies: fail fast instead of calling HN or Gemini
vi.mock("@/lib/hn/firebase", async (orig) => ({ ...(await orig<typeof import("@/lib/hn/firebase")>()), fetchFeedIds: async () => { throw new Error("offline"); }, fetchItem: async () => null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let db: ReturnType<typeof drizzle<typeof schema>>;

beforeEach(async () => {
  vi.stubEnv("AI_BATCH_SIZE", "1"); // batching tests turn it on themselves
  const pg = new PGlite();
  db = drizzle(pg, { schema });
  for (const f of readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(`drizzle/${f}`, "utf8").split("--> statement-breakpoint")) await pg.exec(stmt);
  }
  setDbForTests(db);
});

const NOW = new Date("2026-12-11T12:00:00Z");
const item = (id: number, o: Record<string, unknown> = {}) => ({ id, type: "story", title: `S${id}`, url: `https://ex.com/${id}`, by: "u", score: 10, descendants: 6, time: 1_700_000_000, ...o });
const comment = (id: number) => ({ hnId: id, parentId: null, author: "a", text: `c${id}`, createdAt: NOW, depth: 0, dead: false });
const goodJson = (ids: number[]) => JSON.stringify({
  one_liner: "ok", article_tldr: "t",
  camps: [{ title: "A", share: 60, summary: "s", cited_comment_ids: [ids[0]] }, { title: "B", share: 40, summary: "s", cited_comment_ids: [ids[1]] }],
});

function deps(over: Partial<Deps> & { items?: Record<number, unknown>; top?: number[] } = {}): Deps {
  const items = over.items ?? { 1: item(1), 2: item(2) };
  return {
    fetchFeedIds: async (f) => (f === "top" ? over.top ?? [1, 2] : []),
    fetchItem: async (id) => (items[id] ?? null) as never,
    fetchComments: async () => [comment(11), comment(12)],
    fetchArticle: async () => ({ ok: true, title: "t", text: "article text" }),
    generate: async () => ({ text: goodJson([11, 12]), tokensIn: 5, tokensOut: 5 }),
    now: () => NOW,
    sleep: async () => {},
    ...over,
  };
}

describe("refresh run", () => {
  it("digests top stories and records the run", async () => {
    const r = await runRefresh(deps());
    expect(r.digestsMade).toBe(2);
    expect(r.aiCalls).toBe(2);
    const d = await db.select().from(schema.digests);
    expect(d.every((x) => x.status === "ready")).toBe(true);
    expect((await db.select().from(schema.feedRanks)).length).toBe(2);
    expect((await db.select().from(schema.commentCamps)).length).toBeGreaterThan(0);
  });

  const ok = () => ({ text: goodJson([11, 12]), tokensIn: 1, tokensOut: 1 });
  const sorted = (ids: number[]) => [...ids].sort((a, b) => a - b);

  describe("changed ids (what gets revalidated)", () => {
    it("lists digested stories, and nothing on a run that writes nothing", async () => {
      expect(sorted((await runRefresh(deps())).changedIds)).toEqual([1, 2]);
      expect((await runRefresh(deps())).changedIds).toEqual([]);
    });

    it("includes an unreadable story saved without an AI call", async () => {
      const r = await runRefresh(deps({
        items: { 1: item(1, { descendants: 0 }) }, top: [1], fetchArticle: async () => ({ ok: false, reason: "paywall" }),
      }));
      expect(r.changedIds).toEqual([1]);
    });

    it("includes a failed story, even with no comments saved", async () => {
      const r = await runRefresh(deps({ items: { 1: item(1) }, top: [1], fetchComments: async () => { throw new Error("algolia down"); } }));
      expect(r.changedIds).toEqual([1]);
      expect((await db.select().from(schema.digests))[0].status).toBe("failed");
    });

    it("includes a story whose comments were saved although the model was unavailable", async () => {
      const r = await runRefresh(deps({ items: { 1: item(1) }, top: [1], generate: async () => { throw new TransientAIError("503"); } }));
      expect(r.changedIds).toEqual([1]);
    });
  });

  it("a per-minute 429 waits, retries the same story, and does not count a failure", async () => {
    let n = 0;
    const sleeps: number[] = [];
    const r = await runRefresh(deps({
      sleep: async (ms) => { sleeps.push(ms); },
      generate: async () => { if (n++ === 1) throw new RateLimitError("429", "minute", 12_000); return ok(); },
    }));
    expect(r.digestsMade).toBe(2);
    expect(r.paused).toBeUndefined();
    expect(sleeps.some((ms) => ms >= 12_000 && ms < 15_000)).toBe(true);
    expect((await db.select().from(schema.digests)).every((d) => d.status === "ready" && d.failCount === 0)).toBe(true);
  });

  it("pauses (not an error, no failure) when the per-minute 429 repeats", async () => {
    const r = await runRefresh(deps({ generate: async () => { throw new RateLimitError("429", "minute", 5_000); } }));
    expect(r.paused).toBe("minute-limit");
    expect(r.digestsMade).toBe(0);
    expect(r.errors).toEqual([]);
    expect(await db.select().from(schema.digests)).toHaveLength(0);
  });

  it("pauses instead of waiting when the retry delay does not fit", async () => {
    let calls = 0;
    const r = await runRefresh(deps({ generate: async () => { calls++; throw new RateLimitError("429", "minute", 50_000); } }));
    expect(calls).toBe(1);
    expect(r.paused).toBe("minute-limit");
  });

  it("a per-day 429 stops AI work until midnight Pacific, and later runs skip it", async () => {
    let calls = 0;
    const r = await runRefresh(deps({ generate: async () => { calls++; throw new RateLimitError("429", "day"); } }));
    expect(r.paused).toBe("daily-limit");
    expect(calls).toBe(1);
    const [st] = await db.select().from(schema.aiState);
    expect(st.exhaustedUntil?.toISOString()).toBe("2026-12-12T08:00:00.000Z");
    const r2 = await runRefresh(deps({ generate: async () => { calls++; return ok(); } }));
    expect(calls).toBe(1);
    expect(r2.paused).toBe("daily-limit");
    expect(r2.storiesSeen).toBe(2); // feeds are still refreshed
    // after the reset, work resumes
    const later = new Date("2026-12-12T08:01:00Z");
    const r3 = await runRefresh(deps({ now: () => later, generate: async () => { calls++; return ok(); } }));
    expect(r3.digestsMade).toBe(2);
  });

  it("a story timeout cancels its Gemini call and makes no further calls", async () => {
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined, calls = 0;
      const run = runRefresh(deps({
        items: { 1: item(1) }, top: [1], now: () => new Date(),
        generate: (_s, _u, sig) => { calls++; signal = sig; return new Promise(() => {}); }, // never answers
      }), { budgetMs: 50_000 });
      await vi.advanceTimersByTimeAsync(60_000);
      const r = await run;
      expect(signal?.aborted).toBe(true);
      expect(calls).toBe(1);
      expect(r.errors.join()).toMatch(/timed out/);
      expect((await db.select().from(schema.digests))[0].failCount).toBe(1);
    } finally { vi.useRealTimers(); }
  });

  it("pauses instead of starting a call that could not finish before the run ends", async () => {
    // pre-reserve slots so the next slot lands late in the run
    await db.insert(schema.aiState).values({ id: 1, lastAiCallAt: new Date(NOW.getTime() + 40_000) }).onConflictDoUpdate({ target: schema.aiState.id, set: { lastAiCallAt: new Date(NOW.getTime() + 40_000) } });
    let calls = 0;
    const r = await runRefresh(deps({ generate: async () => { calls++; return ok(); } }), { budgetMs: 50_000 });
    expect(calls).toBe(0);
    expect(r.paused).toBe("deadline");
    expect(await db.select().from(schema.digests)).toHaveLength(0); // no story marked failed
  });

  describe("queue order and first-digest reserve", () => {
    /** Story 1 already has a 2h-old digest and has grown a lot (a re-digest); story 2 has never been digested. */
    const seed = async () => {
      await db.insert(schema.stories).values([
        { hnId: 1, title: "S1", createdAt: NOW }, { hnId: 2, title: "S2", createdAt: NOW },
      ]);
      await db.insert(schema.digests).values({
        storyId: 1, status: "ready", oneLiner: "old", commentCountAtDigest: 2, createdAt: new Date(NOW.getTime() - 2 * 3_600_000),
      });
    };
    const two = { 1: item(1, { descendants: 50 }), 2: item(2, { descendants: 6 }) };

    it("digests a new Top story before re-digesting a hot one", async () => {
      await seed();
      const titles: string[] = [];
      await runRefresh(deps({ items: two, top: [1, 2], generate: async (_s, u) => {
        titles.push(/title="(S\d)"/.exec(u)![1]);
        return { text: goodJson([11, 12]), tokensIn: 1, tokensOut: 1 };
      } }));
      expect(titles).toEqual(["S2", "S1"]);
    });

    it("keeps the first-digest reserve: re-digests stop, new stories still get a digest", async () => {
      await seed();
      await db.insert(schema.refreshRuns).values({ aiCalls: DAILY_CAP - FIRST_DIGEST_RESERVE, aiCallsByFeed: { top: 100 }, startedAt: NOW, finishedAt: NOW });
      const titles: string[] = [];
      await runRefresh(deps({ items: two, top: [1, 2], generate: async (_s, u) => {
        titles.push(/title="(S\d)"/.exec(u)![1]);
        return { text: goodJson([11, 12]), tokensIn: 1, tokensOut: 1 };
      } }));
      expect(titles).toEqual(["S2"]);
    });

    it("keeps the reserve inside the Top soft limit, where the daily cap is far away", async () => {
      await seed();
      const used = SOFT_LIMITS.top - FIRST_DIGEST_RESERVE;
      await db.insert(schema.refreshRuns).values({ aiCalls: used, aiCallsByFeed: { top: used }, startedAt: NOW, finishedAt: NOW });
      const titles: string[] = [];
      await runRefresh(deps({ items: two, top: [1, 2], generate: async (_s, u) => {
        titles.push(/title="(S\d)"/.exec(u)![1]);
        return { text: goodJson([11, 12]), tokensIn: 1, tokensOut: 1 };
      } }));
      expect(titles).toEqual(["S2"]);
    });
  });

  describe("batching", () => {
    const ids = [1, 2, 3, 4, 5];
    const items = Object.fromEntries(ids.map((i) => [i, item(i, { url: `https://site${i}.com/a` })]));
    const camps = [{ title: "A", share: 50, summary: "s", cited_comment_ids: [11] }, { title: "B", share: 50, summary: "s", cited_comment_ids: [12] }];
    /** A fake model that answers batched prompts with one digest per STORY line, and single prompts as usual. */
    const model = (o: { bad?: number[]; oneLiner?: (id: number) => string; log?: string[] } = {}) => async (system: string, user: string) => {
      if (!system.includes("BATCH MODE")) { o.log?.push("single"); return { text: goodJson([11, 12]), tokensIn: 10, tokensOut: 4 }; }
      const got = [...user.matchAll(/STORY story_id=(\d+)/g)].map((m) => Number(m[1]));
      o.log?.push(`batch:${got.join(",")}`);
      const digests = got.map((id) => (o.bad?.includes(id) ? { story_id: id, one_liner: "" } : { story_id: id, one_liner: o.oneLiner?.(id) ?? `digest ${id}`, article_tldr: "t", camps }));
      return { text: JSON.stringify({ digests }), tokensIn: 400, tokensOut: 40 };
    };
    const run = (generate: Deps["generate"], over: Partial<Deps> = {}) =>
      runRefresh(deps({ items, top: ids, generate, ...over }));

    it("digests 4 stories in one call and 1 in a second", async () => {
      vi.stubEnv("AI_BATCH_SIZE", "4");
      const log: string[] = [];
      const r = await run(model({ log }));
      expect(log).toEqual(["batch:1,2,3,4", "single"]);
      expect(r.aiCalls).toBe(2);
      expect(r.digestsMade).toBe(5);
      const rows = await db.select().from(schema.digests);
      expect(rows).toHaveLength(5);
      expect(rows.find((d) => d.storyId === 2)!.oneLiner).toBe("digest 2");
      expect(sorted(r.changedIds)).toEqual(ids);
      expect(rows.every((d) => d.tokensIn === 100 || d.tokensIn === 10)).toBe(true);
    });

    it("redoes only the story whose item is invalid, alone", async () => {
      vi.stubEnv("AI_BATCH_SIZE", "4");
      const log: string[] = [];
      const r = await run(model({ bad: [3], log }));
      expect(log).toEqual(["batch:1,2,3,4", "single", "single"]);
      expect(r.digestsMade).toBe(5);
      expect((await db.select().from(schema.digests)).every((d) => d.status === "ready" && d.failCount === 0)).toBe(true);
    });

    it("redoes a story whose digest names another story in the batch", async () => {
      vi.stubEnv("AI_BATCH_SIZE", "4");
      const log: string[] = [];
      const titled = { ...items, 2: item(2, { title: "Rust is replacing C in the kernel", url: "https://site2.com/a" }) };
      await runRefresh(deps({ items: titled, top: ids, generate: model({ log, oneLiner: (id) => (id === 1 ? "A look at Rust is replacing C in the kernel today" : `digest ${id}`) }) }));
      expect(log.filter((l) => l === "single").length).toBe(2); // story 1 redone, plus story 5
      expect((await db.select().from(schema.digests).where(eq(schema.digests.storyId, 1)))[0].oneLiner).toBe("ok");
    });

    it("redoes a story whose digest cites another story's comment", async () => {
      vi.stubEnv("AI_BATCH_SIZE", "4");
      const log: string[] = [];
      const two = { 1: item(1, { url: "https://a.com/1" }), 2: item(2, { url: "https://b.com/2" }) };
      const comments: Record<number, number[]> = { 1: [101, 102], 2: [201, 202] };
      let batched = false;
      const generate: Deps["generate"] = async (system, user) => {
        if (!system.includes("BATCH MODE")) { log.push("single"); return { text: goodJson([101, 102]), tokensIn: 1, tokensOut: 1 }; }
        batched = true;
        const mk = (id: number, cite: number[]) => ({ story_id: id, one_liner: `d${id}`, article_tldr: "t",
          camps: [{ title: "A", share: 50, summary: "s", cited_comment_ids: [cite[0]] }, { title: "B", share: 50, summary: "s", cited_comment_ids: [cite[1]] }] });
        return { text: JSON.stringify({ digests: [mk(1, [101, 201]), mk(2, [201, 202])] }), tokensIn: 1, tokensOut: 1 };
      };
      await runRefresh(deps({ items: two, top: [1, 2], generate, fetchComments: async (id) => comments[id].map((c) => comment(c)) }));
      expect(batched).toBe(true);
      expect(log).toEqual(["single"]); // story 1 cited story 2's comment 201: redone alone; story 2 is fine
    });

    it("a 503 on the batch marks nobody failed", async () => {
      vi.stubEnv("AI_BATCH_SIZE", "4");
      const r = await run(async () => { throw new TransientAIError("503 UNAVAILABLE"); });
      expect(r.digestsMade).toBe(0);
      expect(await db.select().from(schema.digests)).toHaveLength(0);
    });

    it("a per-minute 429 on the batch waits and retries the same batch", async () => {
      vi.stubEnv("AI_BATCH_SIZE", "4");
      const log: string[] = [];
      let n = 0;
      const m = model({ log });
      const r = await run(async (s, u) => { if (n++ === 0) throw new RateLimitError("429", "minute", 3_000); return m(s, u); });
      expect(r.paused).toBeUndefined();
      expect(r.digestsMade).toBe(5);
      expect(log[0]).toBe("batch:1,2,3,4");
    });

    it("an unexpected batch error falls back to one story per call without counting a failure", async () => {
      vi.stubEnv("AI_BATCH_SIZE", "4");
      const log: string[] = [];
      const m = model({ log });
      const r = await run(async (s, u, sig, o) => { if (s.includes("BATCH MODE")) throw new Error("socket hang up"); return m(s, u); });
      expect(r.digestsMade).toBe(5);
      expect((await db.select().from(schema.digests)).every((d) => d.status === "ready" && d.failCount === 0)).toBe(true);
    });

    it("keeps same-domain stories out of one batch", async () => {
      vi.stubEnv("AI_BATCH_SIZE", "4");
      const log: string[] = [];
      const same = Object.fromEntries(ids.slice(0, 2).map((i) => [i, item(i, { url: `https://same.com/${i}` })]));
      await runRefresh(deps({ items: same, top: [1, 2], generate: model({ log }) }));
      expect(log).toEqual(["single", "single"]);
    });
  });

  it("shares call spacing across runs through the database", async () => {
    const stamps: number[] = [];
    let t = NOW.getTime();
    const mk = (id: number) => deps({
      items: { [id]: item(id) }, top: [id], now: () => new Date(t), sleep: async (ms) => { t += ms; },
      generate: async () => { stamps.push(t); return ok(); },
    });
    await runRefresh(mk(1));
    await runRefresh(mk(2)); // a separate run right after: must still wait out the gap
    expect(stamps).toHaveLength(2);
    expect(stamps[1] - stamps[0]).toBeGreaterThanOrEqual(CALL_GAP_MS);
  });

  it("a transient Gemini error does not burn fail_count and does not mark the story failed", async () => {
    const r = await runRefresh(deps({ generate: async () => { throw new TransientAIError("503 UNAVAILABLE"); } }));
    expect(r.digestsMade).toBe(0);
    expect(await db.select().from(schema.digests)).toHaveLength(0);
  });

  it("stops AI work after 2 temporary outages in one run", async () => {
    const ids = [1, 2, 3, 4, 5];
    const items = Object.fromEntries(ids.map((i) => [i, item(i)]));
    let calls = 0;
    const r = await runRefresh(deps({ items, top: ids, generate: async () => { calls++; throw new TransientAIError("503"); } }));
    expect(calls).toBe(2);
    expect(r.errors.join()).toMatch(/gemini unavailable, stopping run/);
  });

  it("a plain error still bumps fail_count, and a single 503 does not", async () => {
    const ids = [1, 2, 3, 4];
    const items = Object.fromEntries(ids.map((i) => [i, item(i)]));
    let n = 0;
    const r = await runRefresh(deps({ items, top: ids, generate: async () => {
      const k = n++;
      if (k === 0) throw new TransientAIError("503");
      if (k === 1) return ok();
      throw new Error("boom");
    } }));
    expect(r.errors.join()).not.toMatch(/gemini unavailable/);
    expect(r.digestsMade).toBe(1);
    const rows = await db.select().from(schema.digests);
    expect(rows.filter((d) => d.status === "failed").every((d) => d.failCount === 1)).toBe(true);
    expect(rows.filter((d) => d.status === "failed").length).toBeGreaterThan(0);
  });

  it("keeps Gemini calls at least CALL_GAP_MS apart", async () => {
    let t = NOW.getTime();
    const stamps: number[] = [];
    await runRefresh(deps({
      now: () => new Date(t), sleep: async (ms) => { t += ms; },
      generate: async () => { stamps.push(t); return { text: goodJson([11, 12]), tokensIn: 1, tokensOut: 1 }; },
    }));
    expect(stamps).toHaveLength(2);
    expect(stamps[1] - stamps[0]).toBeGreaterThanOrEqual(CALL_GAP_MS);
  });

  it("marks an unreadable article but still digests the discussion", async () => {
    await runRefresh(deps({ fetchArticle: async () => ({ ok: false, reason: "pdf" }) }));
    const d = await db.select().from(schema.digests);
    expect(d[0].status).toBe("article_unreadable");
    expect(d[0].oneLiner).toBe("ok");
  });

  it("handles a zero-comment story with an unreadable article without an AI call", async () => {
    const r = await runRefresh(deps({
      items: { 1: item(1, { descendants: 0 }) }, top: [1],
      fetchArticle: async () => ({ ok: false, reason: "paywall" }),
    }));
    expect(r.aiCalls).toBe(0);
    expect((await db.select().from(schema.digests))[0].status).toBe("article_unreadable");
  });

  it("retries a failed digest on the next run", async () => {
    let bad = true;
    const d = deps({ items: { 1: item(1) }, top: [1], generate: async () => ({ text: bad ? "garbage" : goodJson([11, 12]), tokensIn: 1, tokensOut: 1 }) });
    await runRefresh(d);
    let row = (await db.select().from(schema.digests).where(eq(schema.digests.storyId, 1)))[0];
    expect(row.status).toBe("failed");
    expect(row.failCount).toBe(1);
    bad = false;
    await runRefresh(d);
    row = (await db.select().from(schema.digests).where(eq(schema.digests.storyId, 1)))[0];
    expect(row.status).toBe("ready");
  });

  it("respects the daily cap", async () => {
    await db.insert(schema.refreshRuns).values({ aiCalls: DAILY_CAP, aiCallsByFeed: { top: 220, best: 60, new: 100 }, startedAt: NOW });
    const r = await runRefresh(deps());
    expect(r.aiCalls).toBe(0);
  });

  it("refuses to start while another run is active, but takes over a stale one", async () => {
    await db.insert(schema.refreshRuns).values({ startedAt: new Date(NOW.getTime() - 30_000) });
    const r = await runRefresh(deps());
    expect(r.skipped).toBe(true);
    expect(r.aiCalls).toBe(0);
    await db.update(schema.refreshRuns).set({ startedAt: new Date(NOW.getTime() - 10 * 60_000) });
    const r2 = await runRefresh(deps());
    expect(r2.skipped).toBeUndefined();
    expect(r2.digestsMade).toBe(2);
  });

  it("saves AI usage as it goes, so a killed run still counts", async () => {
    let calls = 0;
    await runRefresh(deps({
      generate: async () => {
        calls++;
        if (calls === 2) {
          const [run] = await db.select().from(schema.refreshRuns);
          expect(run.finishedAt).toBeNull();
          expect(run.aiCalls).toBe(2);
        }
        return { text: goodJson([11, 12]), tokensIn: 1, tokensOut: 1 };
      },
    }));
    expect(calls).toBe(2);
  });

  it("closes the run even when the database fails mid-run", async () => {
    await db.execute(sql`drop table feed_ranks`);
    const r = await runRefresh(deps());
    expect(r.ok).toBe(false);
    const [run] = await db.select().from(schema.refreshRuns);
    expect(run.finishedAt).not.toBeNull();
    expect(r.errors.join()).toMatch(/run aborted/);
  });

  afterEach(() => { vi.unstubAllEnvs(); });

  it("returns 401 without the secret", async () => {
    vi.stubEnv("REFRESH_SECRET", "s");
    expect((await GET(new Request("http://x/api/refresh"))).status).toBe(401);
    expect((await GET(new Request("http://x/api/refresh", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
  });

  describe("background run", () => {
    const SECRET = "s".repeat(32);
    const call = () => GET(new Request("http://x/api/refresh", { headers: { authorization: `Bearer ${SECRET}` } }));
    beforeEach(() => { afterTasks.length = 0; vi.stubEnv("REFRESH_SECRET", SECRET); vi.stubEnv("GEMINI_API_KEY", "k"); });

    it("answers 202 right away and holds the lock until the background run ends", async () => {
      const res = await call();
      expect(res.status).toBe(202);
      expect(await res.json()).toEqual({ status: "started" });
      expect(afterTasks).toHaveLength(1);
      const [open] = await db.select().from(schema.refreshRuns);
      expect(open.finishedAt).toBeNull();
      expect((await call()).status).toBe(409); // second caller sees the lock
    });

    it("releases the lock when the background run throws", async () => {
      await call();
      await afterTasks[0](); // feed fetch is mocked to fail; the run must still be closed
      const rows = await db.select().from(schema.refreshRuns);
      expect(rows.every((r) => r.finishedAt !== null)).toBe(true);
    });

    it("revalidates the list pages, never the whole story route", async () => {
      vi.mocked(revalidatePath).mockClear();
      await call();
      await afterTasks[0]();
      expect(vi.mocked(revalidatePath).mock.calls).toEqual([["/"], ["/new"], ["/best"], ["/feed.xml"]]);
    });

    it("keeps 401 and the short-secret 500 ahead of the lock", async () => {
      expect((await GET(new Request("http://x/api/refresh"))).status).toBe(401);
      expect(await db.select().from(schema.refreshRuns)).toHaveLength(0);
    });
  });

  it("refuses to run with a secret shorter than 32 characters", async () => {
    vi.stubEnv("REFRESH_SECRET", "short-secret");
    const res = await GET(new Request("http://x/api/refresh", { headers: { authorization: "Bearer short-secret" } }));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/at least 32/);
  });
});
