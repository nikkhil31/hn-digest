import { FEED_SIZE, domainOf, type Feed, type HnItem } from "../hn/firebase";
import type { FlatComment } from "../hn/algolia";
import type { ArticleResult } from "../article/extract";
import { makeDigest, CALL_TIMEOUT_MS, RateLimitError, TransientAIError, MODEL, type Generate } from "../ai/gemini";
import { selectComments } from "../ai/select";
import { canSpend, record, CALL_GAP_MS, nextDayStart, type Usage } from "../ai/budget";
import { governingFeed, needsDigest } from "./rules";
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
};

const PRIORITY: Feed[] = ["top", "best", "new"];
/** Stop AI work for the run after this many temporary Gemini outages (503/UNAVAILABLE). Retrying an overloaded model only burns quota. */
export const MAX_TRANSIENT_PER_RUN = 2;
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

export async function runRefresh(deps: Deps, opts: { budgetMs?: number } = {}): Promise<RunSummary> {
  const started = deps.now().getTime();
  const deadline = started + (opts.budgetMs ?? 50_000);
  const log = (m: string) => console.log(`[refresh] +${deps.now().getTime() - started}ms ${m}`);
  const runId = await q.startRun(deps.now());
  if (runId === null) {
    return { storiesSeen: 0, digestsMade: 0, aiCalls: 0, errors: ["another refresh run is in progress"], ok: false, skipped: true };
  }
  const errors: string[] = [];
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
  const takeCallSlot = async (feed: Feed, signal: AbortSignal) => {
    const slot = await q.reserveCallSlot(deps.now(), CALL_GAP_MS * gapMultiplier);
    const wait = slot.getTime() - deps.now().getTime();
    // A call needs room to finish: the story timeout ends at deadline + 6s, so a slot later than that minus the
    // call timeout would leave too little time and turn into a counted failure that is the clock's fault, not the story's.
    if (slot.getTime() > deadline + 6_000 - CALL_TIMEOUT_MS) throw new PausedError("deadline");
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

    stories: for (const { item, feeds } of candidates) {
      if (paused) break;
      if (deps.now().getTime() > deadline) break;
      const feed = governingFeed(feeds)!;
      const commentCount = item.descendants ?? 0;
      const ex = existing.get(item.id) ?? null;
      if (!needsDigest({ feeds, commentCount, existing: ex, now: deps.now() })) continue;
      if (!canSpend(feed, usage)) continue;

      // a per-minute 429 waits and retries the same story once, without counting a failure
      for (let rateTry = 0; rateTry < 2; rateTry++) {
        // one controller per story: when the story times out, its Gemini call and its spacing wait are cancelled
        const ctl = new AbortController();
        try {
          log(`story ${item.id} start`);
          const remaining = Math.max(2_000, deadline + 6_000 - deps.now().getTime());
          const [comments, article] = await withTimeout(Promise.all([
            commentCount > 0 ? deps.fetchComments(item.id) : Promise.resolve([] as FlatComment[]),
            deps.fetchArticle(item.url),
          ]), Math.min(15_000, remaining), "comments/article fetch");
          log(`story ${item.id} fetched`);
          if (comments.length) {
            await q.saveComments(comments.map((c) => ({ ...c, storyId: item.id })));
          }
          const picked = selectComments(comments.map((c) => ({ ...c })));
          const articleText = article.ok ? article.text : null;
          if (!articleText && picked.length === 0) {
            await q.saveDigest({ storyId: item.id, status: "article_unreadable", commentCountAtDigest: commentCount, commentsRead: 0, model: null });
            digestsMade++;
            continue stories;
          }
          // The spacing wait for the first call happens here, outside the story timeout, so waiting never counts as a failure.
          await takeCallSlot(feed, ctl.signal);
          const out = await withTimeout(makeDigest(
            { title: item.title!, domain: domainOf(item.url), articleText, comments: picked, commentCount },
            deps.generate,
            {
              signal: ctl.signal,
              // attempt 0 was counted and spaced above; a retry (bad JSON) is spaced and counted like any call, if the budget allows
              beforeCall: async (attempt) => {
                if (attempt === 0) return true;
                if (!canSpend(feed, usage) || deps.now().getTime() > deadline) return false;
                try { await takeCallSlot(feed, ctl.signal); } catch (e) { if (e instanceof PausedError) return false; throw e; }
                return true;
              },
            },
          ), Math.min(40_000, Math.max(2_000, deadline + 6_000 - deps.now().getTime())), "digest", ctl);
          log(`story ${item.id} digested`);
          await q.saveDigest({
            storyId: item.id, status: article.ok ? "ready" : "article_unreadable",
            oneLiner: out.digest.oneLiner, articleTldr: out.digest.articleTldr, keyPoints: out.digest.keyPoints,
            camps: out.digest.camps, disagreements: out.digest.disagreements, shapeTag: out.digest.shapeTag,
            commentsRead: picked.length, commentCountAtDigest: commentCount, failCount: 0,
            model: MODEL, tokensIn: out.tokensIn, tokensOut: out.tokensOut,
          });
          await q.replaceCommentCamps(item.id, out.digest.camps);
          digestsMade++;
          continue stories;
        } catch (e) {
          if (e instanceof PausedError) { paused = e.reason; break stories; }
          if (e instanceof RateLimitError) {
            if (e.kind === "day") {
              const until = nextDayStart(deps.now());
              await q.markExhausted(until);
              paused = "daily-limit";
              log(`gemini daily quota hit, no AI calls until ${until.toISOString()}`);
              break stories;
            }
            // per-minute (or unknown): slow down for the rest of the run, wait what Google asked, then retry this story once
            gapMultiplier = Math.min(4, gapMultiplier * 2);
            const wait = (e.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS) + Math.floor(Math.random() * 3_000);
            if (rateTry === 1 || wait > MAX_RETRY_WAIT_MS || deps.now().getTime() + wait > deadline) {
              paused = "minute-limit"; log(`gemini per-minute limit, pausing run`); break stories;
            }
            log(`gemini per-minute limit, waiting ${wait}ms`);
            await sleepFor(wait);
            continue; // retry the same story
          }
          errors.push(`story ${item.id}: ${msg(e)}`);
          log(`story ${item.id} failed: ${msg(e).slice(0, 200)}`);
          if (e instanceof TransientAIError) {
            // a Gemini outage is not the story's fault: leave its retry count alone, and stop AI work if it keeps happening
            if (++transientCount >= MAX_TRANSIENT_PER_RUN) { errors.push("gemini unavailable, stopping run"); break stories; }
            continue stories;
          }
          try { await q.markFailed(item.id, ex?.failCount ?? 0, commentCount); } catch { /* keep going */ }
          continue stories;
        }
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
  return { storiesSeen, digestsMade, aiCalls, errors, ok, ...(paused ? { paused } : {}) };
}

function msg(e: unknown) { return e instanceof Error ? e.message : String(e); }
