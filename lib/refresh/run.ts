import { FEED_SIZE, domainOf, type Feed, type HnItem } from "../hn/firebase";
import type { FlatComment } from "../hn/algolia";
import type { ArticleResult } from "../article/extract";
import { makeDigest, makeBatchDigest, CALL_TIMEOUT_MS, RateLimitError, TransientAIError, MODEL, type Generate } from "../ai/gemini";
import { batchLimits, estimateTokens, planBatches } from "../ai/batch";
import type { CleanDigest } from "../ai/schema";
import { selectComments } from "../ai/select";
import { canSpend, record, CALL_GAP_MS, tokenGapMs, nextDayStart, type Usage } from "../ai/budget";
import { governingFeed, digestKind, type DigestKind } from "./rules";
import * as q from "../db/queries";

export type Deps = {
  fetchFeedIds: (feed: Feed, limit?: number) => Promise<number[]>;
  fetchItem: (id: number) => Promise<HnItem | null>;
  fetchComments: (id: number) => Promise<FlatComment[]>;
  fetchArticle: (url: string | null | undefined) => Promise<ArticleResult>;
  generate: Generate;
  now: () => Date;
  /** Wait between Gemini calls. Defaults to a real timer; tests inject a fake that advances the clock. */
  sleep?: (ms: number) => Promise<void>;
};

export type RunSummary = {
  storiesSeen: number; digestsMade: number; aiCalls: number; errors: string[]; ok: boolean; skipped?: boolean;
  /** Why AI work stopped early without a failure: a rate limit, not an error. */
  paused?: "minute-limit" | "daily-limit" | "deadline";
  /** Stories whose page or share card may now read differently (digest, comments or failure written). */
  changedIds: number[];
};

const PRIORITY: Feed[] = ["top", "best", "new"];
/** Stop AI work for the run after this many temporary Gemini outages (503/UNAVAILABLE). Retrying an overloaded model only burns quota. */
export const MAX_TRANSIENT_PER_RUN = 2;
/** A batched call needs this much time left in the run to finish (it writes several digests). */
const BATCH_NEED_MS = 30_000;
/** How long to wait after a per-minute 429 that gave no retry delay. */
export const DEFAULT_RETRY_DELAY_MS = 20_000;
/** Longest wait we accept after a per-minute 429 inside one run. */
const MAX_RETRY_WAIT_MS = 35_000;

class PausedError extends Error {
  constructor(readonly reason: NonNullable<RunSummary["paused"]>) { super(`paused: ${reason}`); }
}

async function mapLimit<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

/** Reject if work takes longer than ms, and abort `ctl` so the orphaned work makes no further calls. */
function withTimeout<T>(p: Promise<T>, ms: number, what: string, ctl?: AbortController): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  const timer = new Promise<never>((_, rej) => { t = setTimeout(() => { ctl?.abort(); rej(new Error(`${what} timed out after ${ms}ms`)); }, ms); });
  return Promise.race([p, timer]).finally(() => clearTimeout(t));
}

/** Time a run may spend before it stops starting new work. Must stay under the route's maxDuration (300s). */
export const DEFAULT_BUDGET_MS = 240_000;

/** Claim the one-run lock. Returns the run id, or null if another run is in progress. Pass the id to runRefresh. */
export const claimRun = (now: Date) => q.startRun(now);
export const releaseRun = (id: number) => q.releaseRun(id);

export async function runRefresh(deps: Deps, opts: { budgetMs?: number; runId?: number | null } = {}): Promise<RunSummary> {
  const started = deps.now().getTime();
  const deadline = started + (opts.budgetMs ?? DEFAULT_BUDGET_MS);
  const log = (m: string) => console.log(`[refresh] +${deps.now().getTime() - started}ms ${m}`);
  const runId = opts.runId !== undefined ? opts.runId : await q.startRun(deps.now());
  if (runId === null) {
    return { storiesSeen: 0, digestsMade: 0, aiCalls: 0, errors: ["another refresh run is in progress"], ok: false, skipped: true, changedIds: [] };
  }
  const errors: string[] = [];
  // added before each write: an extra revalidation is cheap, a missed one leaves a stale page for hours
  const changed = new Set<number>();
  const usage: Usage = await q.usageToday(deps.now());
  const before = { ...usage, byFeed: { ...usage.byFeed } };
  const spent = () => ({
    aiCalls: usage.total - before.total,
    byFeed: Object.fromEntries(PRIORITY.map((f) => [f, usage.byFeed[f] - before.byFeed[f]])),
  });
  let digestsMade = 0, storiesSeen = 0;
  let transientCount = 0, gapMultiplier = 1;
  let paused: RunSummary["paused"];
  const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  /** Sleep, but wake early (rejecting) if the story's signal aborts. */
  const sleepFor = (ms: number, signal?: AbortSignal) => {
    const sleeping = (deps.sleep ?? realSleep)(ms);
    if (!signal) return sleeping;
    if (signal.aborted) return Promise.reject(new Error("cancelled"));
    return Promise.race([sleeping, new Promise<never>((_, rej) => signal.addEventListener("abort", () => rej(new Error("cancelled")), { once: true }))]);
  };
  /**
   * Claim the next call slot from the database (shared by every trigger) and wait for it. Counts the call.
   * Throws PausedError if the slot is past the run deadline.
   */
  const takeCallSlot = async (feed: Feed, signal: AbortSignal, estTokens = 0, needMs = CALL_TIMEOUT_MS) => {
    const slot = await q.reserveCallSlot(deps.now(), Math.max(CALL_GAP_MS * gapMultiplier, tokenGapMs(estTokens)));
    const wait = slot.getTime() - deps.now().getTime();
    // A call needs room to finish: the story timeout ends at deadline + 6s, so a slot later than that minus the
    // call timeout would leave too little time and turn into a counted failure that is the clock's fault, not the story's.
    if (slot.getTime() > deadline + 6_000 - needMs) throw new PausedError("deadline");
    if (wait > 0) await sleepFor(wait, signal);
    record(usage, feed);
    const s = spent();
    await q.saveRunUsage(runId, s.aiCalls, s.byFeed);
  };
  let okFeeds: Feed[] = [];
  try {
    const feedIds: Partial<Record<Feed, number[]>> = {};

    for (const feed of PRIORITY) {
      try { feedIds[feed] = await deps.fetchFeedIds(feed, FEED_SIZE); }
      catch (e) { errors.push(`feed ${feed}: ${msg(e)}`); }
    }
    okFeeds = PRIORITY.filter((f) => feedIds[f]);
    log(`feeds ok: ${okFeeds.join(",") || "none"}`);
    const feedsOf = new Map<number, Feed[]>();
    const rankOf = new Map<string, number>();
    for (const f of okFeeds) feedIds[f]!.forEach((id, i) => {
      feedsOf.set(id, [...(feedsOf.get(id) ?? []), f]); rankOf.set(`${f}:${id}`, i);
    });
    const allIds = [...feedsOf.keys()];

    const items = (await mapLimit(allIds, 10, async (id) => {
      try { return await deps.fetchItem(id); } catch (e) { errors.push(`item ${id}: ${msg(e)}`); return null; }
    })).filter((i): i is HnItem => !!i && i.type === "story" && !i.dead && !i.deleted && !!i.title);
    const itemById = new Map(items.map((i) => [i.id, i]));
    storiesSeen = items.length;
    log(`fetched ${items.length} items`);

    if (items.length) {
      await q.upsertStories(items.map((i) => ({
        hnId: i.id, title: i.title!, url: i.url ?? null, domain: domainOf(i.url), author: i.by ?? null,
        points: i.score ?? 0, commentCount: i.descendants ?? 0, createdAt: new Date((i.time ?? 0) * 1000),
      })));
      for (const f of okFeeds) await q.replaceFeedRanks(f, feedIds[f]!.filter((id) => itemById.has(id)));
    }

    // candidates by priority: governing feed, then rank in that feed
    const candidates = items
      .map((i) => ({ item: i, feeds: feedsOf.get(i.id)! }))
      .sort((a, b) => {
        const fa = governingFeed(a.feeds)!, fb = governingFeed(b.feeds)!;
        return PRIORITY.indexOf(fa) - PRIORITY.indexOf(fb) || rankOf.get(`${fa}:${a.item.id}`)! - rankOf.get(`${fb}:${b.item.id}`)!;
      });
    const existing = await q.digestsFor(candidates.map((c) => c.item.id));
    log(`stories saved, ${candidates.length} candidates`);

    const exhausted = await q.exhaustedUntil(deps.now());
    if (exhausted) { paused = "daily-limit"; log(`gemini daily quota used up until ${exhausted.toISOString()}, skipping AI work`); }

    type Prepared = {
      item: HnItem; feed: Feed; ex: (typeof existing extends Map<number, infer V> ? V | null : never); commentCount: number;
      picked: ReturnType<typeof selectComments>; articleText: string | null; articleOk: boolean; tokens: number; domain: string | null;
      /** A re-digest of a story that already has one: must leave the first-digest reserve alone. */
      redigest: boolean;
    };
    let halt = false;       // stop AI work for this run (Gemini unavailable)
    let batchingOff = false; // a batch call failed in an unexpected way: one story per call for the rest of the run
    const stop = () => halt || !!paused || deps.now().getTime() > deadline;

    const saveOne = async (p: Prepared, d: CleanDigest, tokensIn: number, tokensOut: number) => {
      changed.add(p.item.id);
      await q.saveDigest({
        storyId: p.item.id, status: p.articleOk ? "ready" : "article_unreadable",
        oneLiner: d.oneLiner, articleTldr: d.articleTldr, keyPoints: d.keyPoints,
        camps: d.camps, disagreements: d.disagreements, shapeTag: d.shapeTag,
        commentsRead: p.picked.length, commentCountAtDigest: p.commentCount, failCount: 0,
        model: MODEL, tokensIn, tokensOut,
      });
      await q.replaceCommentCamps(p.item.id, d.camps);
      digestsMade++;
    };

    /** Fetch comments and article and pick what goes in the prompt. Returns null if the story needs no AI call (or failed). */
    const prepare = async ({ item, feeds, kind }: { item: HnItem; feeds: Feed[]; kind: DigestKind }): Promise<Prepared | null> => {
      const feed = governingFeed(feeds)!;
      const commentCount = item.descendants ?? 0;
      const ex = existing.get(item.id) ?? null;
      try {
        log(`story ${item.id} start`);
        const remaining = Math.max(2_000, deadline + 6_000 - deps.now().getTime());
        const [comments, article] = await withTimeout(Promise.all([
          commentCount > 0 ? deps.fetchComments(item.id) : Promise.resolve([] as FlatComment[]),
          deps.fetchArticle(item.url),
        ]), Math.min(15_000, remaining), "comments/article fetch");
        log(`story ${item.id} fetched`);
        if (comments.length) {
          changed.add(item.id);
          await q.saveComments(comments.map((c) => ({ ...c, storyId: item.id })));
        }
        const picked = selectComments(comments.map((c) => ({ ...c })));
        const articleText = article.ok ? article.text : null;
        if (!articleText && picked.length === 0) {
          changed.add(item.id);
          await q.saveDigest({ storyId: item.id, status: "article_unreadable", commentCountAtDigest: commentCount, commentsRead: 0, model: null });
          digestsMade++;
          return null;
        }
        return { item, feed, ex, commentCount, picked, articleText, articleOk: article.ok, tokens: estimateTokens(articleText, picked), domain: domainOf(item.url), redigest: kind === "redigest" };
      } catch (e) {
        errors.push(`story ${item.id}: ${msg(e)}`);
        log(`story ${item.id} failed: ${msg(e).slice(0, 200)}`);
        changed.add(item.id);
        try { await q.markFailed(item.id, ex?.failCount ?? 0, commentCount); } catch { /* keep going */ }
        return null;
      }
    };

    /** A call-level Gemini error. Returns "retry" to repeat the same call once, or "stop" to end AI work. Never counts a story failure. */
    const onRateLimit = async (e: RateLimitError, rateTry: number): Promise<"retry" | "stop"> => {
      if (e.kind === "day") {
        const until = nextDayStart(deps.now());
        await q.markExhausted(until);
        paused = "daily-limit";
        log(`gemini daily quota hit, no AI calls until ${until.toISOString()}`);
        return "stop";
      }
      // per-minute (or unknown): slow down for the rest of the run, wait what Google asked, then retry once
      gapMultiplier = Math.min(4, gapMultiplier * 2);
      const wait = (e.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS) + Math.floor(Math.random() * 3_000);
      if (rateTry === 1 || wait > MAX_RETRY_WAIT_MS || deps.now().getTime() + wait > deadline) {
        paused = "minute-limit"; log(`gemini per-minute limit, pausing run`); return "stop";
      }
      log(`gemini per-minute limit, waiting ${wait}ms`);
      await sleepFor(wait);
      return "retry";
    };

    /** One story, one call (plus one retry on bad output). */
    const digestSingle = async (p: Prepared) => {
      for (let rateTry = 0; rateTry < 2; rateTry++) {
        // one controller per story: when the story times out, its Gemini call and its spacing wait are cancelled
        const ctl = new AbortController();
        try {
          // The spacing wait for the first call happens here, outside the story timeout, so waiting never counts as a failure.
          await takeCallSlot(p.feed, ctl.signal, p.tokens);
          const out = await withTimeout(makeDigest(
            { title: p.item.title!, domain: p.domain, articleText: p.articleText, comments: p.picked, commentCount: p.commentCount },
            deps.generate,
            {
              signal: ctl.signal,
              // attempt 0 was counted and spaced above; a retry (bad JSON) is spaced and counted like any call, if the budget allows
              beforeCall: async (attempt) => {
                if (attempt === 0) return true;
                if (!canSpend(p.feed, usage, undefined, undefined, p.redigest) || deps.now().getTime() > deadline) return false;
                try { await takeCallSlot(p.feed, ctl.signal, p.tokens); } catch (e) { if (e instanceof PausedError) return false; throw e; }
                return true;
              },
            },
          ), Math.min(40_000, Math.max(2_000, deadline + 6_000 - deps.now().getTime())), "digest", ctl);
          log(`story ${p.item.id} digested`);
          await saveOne(p, out.digest, out.tokensIn, out.tokensOut);
          return;
        } catch (e) {
          if (e instanceof PausedError) { paused = e.reason; return; }
          if (e instanceof RateLimitError) { if ((await onRateLimit(e, rateTry)) === "retry") continue; return; }
          errors.push(`story ${p.item.id}: ${msg(e)}`);
          log(`story ${p.item.id} failed: ${msg(e).slice(0, 200)}`);
          if (e instanceof TransientAIError) {
            // a Gemini outage is not the story's fault: leave its retry count alone, and stop AI work if it keeps happening
            if (++transientCount >= MAX_TRANSIENT_PER_RUN) { errors.push("gemini unavailable, stopping run"); halt = true; }
            return;
          }
          changed.add(p.item.id);
          try { await q.markFailed(p.item.id, p.ex?.failCount ?? 0, p.commentCount); } catch { /* keep going */ }
          return;
        }
      }
    };

    /**
     * Several stories, one call. A story whose digest is missing or invalid is redone alone; a failed call marks nobody
     * as failed. The call is charged to the first story's feed, so a mixed group can take another feed a little past its soft limit.
     */
    const digestBatch = async (batch: Prepared[]) => {
      const redo: Prepared[] = [];
      let out: Awaited<ReturnType<typeof makeBatchDigest>> | null = null;
      for (let rateTry = 0; rateTry < 2 && !out; rateTry++) {
        const ctl = new AbortController();
        try {
          await takeCallSlot(batch[0].feed, ctl.signal, batch.reduce((n, p) => n + p.tokens, 0), BATCH_NEED_MS);
          log(`batch of ${batch.length} start: ${batch.map((p) => p.item.id).join(",")}`);
          out = await withTimeout(makeBatchDigest(
            batch.map((p) => ({ id: p.item.id, title: p.item.title!, domain: p.domain, articleText: p.articleText, comments: p.picked, commentCount: p.commentCount })),
            deps.generate, { signal: ctl.signal },
          ), Math.min(45_000, Math.max(2_000, deadline + 6_000 - deps.now().getTime())), "batch digest", ctl);
        } catch (e) {
          if (e instanceof PausedError) { paused = e.reason; return; }
          if (e instanceof RateLimitError) { if ((await onRateLimit(e, rateTry)) === "retry") continue; return; }
          errors.push(`batch: ${msg(e)}`);
          log(`batch failed: ${msg(e).slice(0, 200)}`);
          if (e instanceof TransientAIError) {
            if (++transientCount >= MAX_TRANSIENT_PER_RUN) { errors.push("gemini unavailable, stopping run"); halt = true; }
            return; // nobody is marked failed; the stories stay queued
          }
          // timeout or unexpected error: stop batching for this run and do these stories one per call, with no failure counted for the batch
          batchingOff = true;
          redo.push(...batch);
          break;
        }
      }
      if (out) {
        // saving is outside the call's try/catch: a database error here must not redo stories that were already saved
        for (const p of batch) {
          const r = out.results.get(p.item.id)!;
          if (!r.ok) { log(`story ${p.item.id} not usable from batch (${r.error.slice(0, 120)}), redoing alone`); redo.push(p); continue; }
          try { await saveOne(p, r.digest, Math.round(out.tokensIn / batch.length), Math.round(out.tokensOut / batch.length)); }
          catch (e) {
            errors.push(`story ${p.item.id}: ${msg(e)}`);
            changed.add(p.item.id);
            try { await q.markFailed(p.item.id, p.ex?.failCount ?? 0, p.commentCount); } catch { /* keep going */ }
          }
        }
        log(`batch done: ${batch.length - redo.length}/${batch.length} usable`);
      }
      for (const p of redo) { if (stop()) return; await digestSingle(p); }
    };

    // Queue order: first digests of Top stories, then failed stories with retries left, then first digests of Best/New,
    // then re-digests (Top before the rest). Within each group the order is feed priority, then rank.
    const queueRank = (kind: DigestKind, feeds: Feed[]) =>
      kind === "first" ? (governingFeed(feeds) === "top" ? 0 : 2) : kind === "retry" ? 1 : 3;
    const eligible = candidates
      .map((c) => ({ ...c, kind: digestKind({ feeds: c.feeds, commentCount: c.item.descendants ?? 0, existing: existing.get(c.item.id) ?? null, now: deps.now() }) }))
      .filter((c) => c.kind !== null)
      .sort((a, b) => queueRank(a.kind, a.feeds) - queueRank(b.kind, b.feeds));
    const limits = batchLimits();
    let next = 0;
    while (next < eligible.length && !stop()) {
      // take a window of stories, fetch their text together, then group them into calls
      const window: typeof eligible = [];
      while (next < eligible.length && window.length < limits.maxStories * 2) {
        const c = eligible[next++];
        if (canSpend(governingFeed(c.feeds)!, usage, undefined, undefined, c.kind === "redigest")) window.push(c);
      }
      const prepared = (await mapLimit(window, 4, prepare)).filter((x): x is Prepared => !!x);
      const groups = planBatches(prepared.map((p) => ({ ...p, id: p.item.id })), limits);
      for (const g of groups) {
        if (stop()) break;
        if (!canSpend(g[0].feed, usage, undefined, undefined, g.every((p) => p.redigest))) continue;
        if (g.length === 1 || batchingOff) { for (const p of g) { if (stop()) break; await digestSingle(p); } }
        else await digestBatch(g);
      }
    }
  } catch (e) {
    // a database or other unexpected error must still close the run, or the next one is locked out
    errors.push(`run aborted: ${msg(e)}`);
  }

  const ok = okFeeds.length > 0 && !errors.some((e) => e.startsWith("run aborted"));
  const { aiCalls, byFeed } = spent();
  await q.finishRun(runId, {
    storiesSeen, digestsMade, aiCalls, aiCallsByFeed: byFeed, errors: errors.slice(0, 50), ok,
  });
  return { storiesSeen, digestsMade, aiCalls, errors, ok, changedIds: [...changed], ...(paused ? { paused } : {}) };
}

function msg(e: unknown) { return e instanceof Error ? e.message : String(e); }
