import { FEED_SIZE, domainOf, type Feed, type HnItem } from "../hn/firebase";
import type { FlatComment } from "../hn/algolia";
import type { ArticleResult } from "../article/extract";
import { makeDigest, RateLimitError, TransientAIError, MODEL, type Generate } from "../ai/gemini";
import { selectComments } from "../ai/select";
import { canSpend, record, type Usage } from "../ai/budget";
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

export type RunSummary = { storiesSeen: number; digestsMade: number; aiCalls: number; errors: string[]; ok: boolean; skipped?: boolean };

const PRIORITY: Feed[] = ["top", "best", "new"];
/** Gemini free tier allows 15 requests per minute, so keep calls at least this far apart. */
export const MIN_CALL_GAP_MS = 4_500;
/** Stop the run after this many temporary Gemini outages (503/UNAVAILABLE) in a row. */
export const MAX_CONSECUTIVE_TRANSIENT = 3;

async function mapLimit<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

/** Reject if work takes longer than ms, so one stuck story cannot eat the whole function budget. */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  const timer = new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error(`${what} timed out after ${ms}ms`)), ms); });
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
  let lastCallAt = 0, transientStreak = 0;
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

    for (const { item, feeds } of candidates) {
      if (deps.now().getTime() > deadline) break;
      const feed = governingFeed(feeds)!;
      const commentCount = item.descendants ?? 0;
      const ex = existing.get(item.id) ?? null;
      if (!needsDigest({ feeds, commentCount, existing: ex, now: deps.now() })) continue;
      if (!canSpend(feed, usage)) continue;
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
          continue;
        }
        const out = await withTimeout(makeDigest(
          { title: item.title!, domain: domainOf(item.url), articleText, comments: picked, commentCount },
          deps.generate,
          {
            // count every call, retries included; a retry only runs if the budget still allows it
            beforeCall: async (attempt) => {
              if (attempt > 0 && (!canSpend(feed, usage) || deps.now().getTime() > deadline)) return false;
              const wait = lastCallAt + MIN_CALL_GAP_MS - deps.now().getTime();
              if (wait > 0) await (deps.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms))))(wait);
              // the outer timeout may have fired during the sleep: do not spend a call after the run moved on
              if (deps.now().getTime() > deadline + 6_000) throw new TransientAIError("run deadline passed before call");
              lastCallAt = deps.now().getTime();
              record(usage, feed);
              const s = spent();
              await q.saveRunUsage(runId, s.aiCalls, s.byFeed);
              return true;
            },
          },
        ), Math.min(40_000, Math.max(2_000, deadline + 6_000 - deps.now().getTime())), "digest");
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
        transientStreak = 0;
      } catch (e) {
        if (e instanceof RateLimitError) { errors.push(`rate limited, stopping run`); break; }
        errors.push(`story ${item.id}: ${msg(e)}`);
        log(`story ${item.id} failed: ${msg(e).slice(0, 200)}`);
        if (e instanceof TransientAIError) {
          // a Gemini outage is not the story's fault: leave its retry count alone, and stop if it keeps happening
          if (++transientStreak >= MAX_CONSECUTIVE_TRANSIENT) { errors.push("gemini unavailable, stopping run"); break; }
          continue;
        }
        transientStreak = 0;
        try { await q.markFailed(item.id, ex?.failCount ?? 0, commentCount); } catch { /* keep going */ }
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
  return { storiesSeen, digestsMade, aiCalls, errors, ok };
}

function msg(e: unknown) { return e instanceof Error ? e.message : String(e); }
