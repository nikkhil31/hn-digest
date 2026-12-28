import { and, asc, desc, eq, gte, inArray, isNull, lt, notInArray, sql } from "drizzle-orm";
import { db } from "./client";
import { aiState, comments, commentCamps, digests, feedRanks, refreshRuns, stories } from "./schema";
import type { Feed } from "../hn/firebase";
import { dayStart, emptyUsage, type Usage } from "../ai/budget";

export type StoryRow = typeof stories.$inferSelect;
export type DigestRow = typeof digests.$inferSelect;

export async function upsertStories(rows: (typeof stories.$inferInsert)[]) {
  if (!rows.length) return;
  await db().insert(stories).values(rows).onConflictDoUpdate({
    target: stories.hnId,
    set: {
      title: sql`excluded.title`, url: sql`excluded.url`, domain: sql`excluded.domain`,
      points: sql`excluded.points`, commentCount: sql`excluded.comment_count`, lastSeenAt: sql`now()`,
    },
  });
}

export async function replaceFeedRanks(feed: Feed, ids: number[]) {
  await db().delete(feedRanks).where(eq(feedRanks.feed, feed));
  if (ids.length) await db().insert(feedRanks).values(ids.map((storyId, i) => ({ feed, storyId, rank: i + 1 })));
}

export async function digestsFor(ids: number[]) {
  if (!ids.length) return new Map<number, DigestRow>();
  const rows = await db().select().from(digests).where(inArray(digests.storyId, ids));
  return new Map(rows.map((r) => [r.storyId, r]));
}

export async function saveComments(rows: (typeof comments.$inferInsert)[]) {
  for (let i = 0; i < rows.length; i += 500) {
    await db().insert(comments).values(rows.slice(i, i + 500)).onConflictDoUpdate({
      target: comments.hnId,
      set: { text: sql`excluded.text`, depth: sql`excluded.depth`, dead: sql`excluded.dead` },
    });
  }
}

export async function saveDigest(row: typeof digests.$inferInsert) {
  const { storyId, ...rest } = row;
  await db().insert(digests).values(row).onConflictDoUpdate({ target: digests.storyId, set: row.status === "failed" ? { ...rest } : { ...rest, createdAt: sql`now()` } });
}

/** Record a failure. The comment count is stored so that, once retries are used up, the next attempt waits for real growth. */
export async function markFailed(storyId: number, prevFails: number, commentCount: number) {
  await saveDigest({ storyId, status: "failed", failCount: prevFails + 1, commentCountAtDigest: commentCount });
}

export async function replaceCommentCamps(storyId: number, camps: { citedCommentIds: number[] }[]) {
  await db().delete(commentCamps).where(eq(commentCamps.storyId, storyId));
  const rows = camps.flatMap((c, campIndex) => c.citedCommentIds.map((commentId) => ({ commentId, storyId, campIndex })));
  if (rows.length) await db().insert(commentCamps).values(rows).onConflictDoNothing();
}

export async function usageToday(now = new Date()): Promise<Usage> {
  const rows = await db().select({ byFeed: refreshRuns.aiCallsByFeed, n: refreshRuns.aiCalls })
    .from(refreshRuns).where(gte(refreshRuns.startedAt, dayStart(now)));
  const u = emptyUsage();
  for (const r of rows) {
    u.total += r.n;
    for (const f of ["top", "best", "new"] as const) u.byFeed[f] += r.byFeed?.[f] ?? 0;
  }
  return u;
}

/**
 * A run that has not finished after this long was killed (function timeout) and no longer holds the lock.
 * Must stay above the refresh route's maxDuration (300s), or a second caller could expire a run that is still working.
 */
export const STALE_RUN_MS = 6 * 60_000;

/**
 * Start a run, or return null if another run is still active. The partial unique index
 * refresh_runs_one_active allows only one row with finished_at null, so two overlapping calls
 * cannot both start (they would double-spend the AI budget and collide on feed_ranks).
 */
export async function startRun(now = new Date()): Promise<number | null> {
  await db().update(refreshRuns)
    .set({ finishedAt: now, errors: ["abandoned: run did not finish (likely function timeout)"] })
    .where(and(isNull(refreshRuns.finishedAt), lt(refreshRuns.startedAt, new Date(now.getTime() - STALE_RUN_MS))));
  const rows = await db().insert(refreshRuns).values({ startedAt: now }).onConflictDoNothing().returning({ id: refreshRuns.id });
  return rows[0]?.id ?? null;
}

/** Persist AI usage as it happens, so calls made by a run that gets killed still count toward the daily cap. */
export async function saveRunUsage(id: number, aiCalls: number, aiCallsByFeed: Record<string, number>) {
  await db().update(refreshRuns).set({ aiCalls, aiCallsByFeed }).where(eq(refreshRuns.id, id));
}
export async function finishRun(id: number, v: Partial<typeof refreshRuns.$inferInsert>) {
  await db().update(refreshRuns).set({ ...v, finishedAt: new Date() }).where(eq(refreshRuns.id, id));
}
/** Safety net: close a run that is still open (never touches one that already finished). */
export async function releaseRun(id: number) {
  await db().update(refreshRuns)
    .set({ finishedAt: new Date(), ok: false, errors: ["run ended without closing itself"] })
    .where(and(eq(refreshRuns.id, id), isNull(refreshRuns.finishedAt)));
}
export async function lastGoodRun() {
  const [r] = await db().select().from(refreshRuns).where(eq(refreshRuns.ok, true)).orderBy(desc(refreshRuns.finishedAt)).limit(1);
  return r ?? null;
}

export async function feedList(feed: Feed) {
  return db().select({ story: stories, digest: digests, rank: feedRanks.rank })
    .from(feedRanks)
    .innerJoin(stories, eq(feedRanks.storyId, stories.hnId))
    .leftJoin(digests, eq(digests.storyId, stories.hnId))
    .where(eq(feedRanks.feed, feed))
    .orderBy(asc(feedRanks.rank));
}

export async function storyPage(id: number) {
  const [story] = await db().select().from(stories).where(eq(stories.hnId, id)).limit(1);
  if (!story) return null;
  const [digest] = await db().select().from(digests).where(eq(digests.storyId, id)).limit(1);
  // times and depths only: the page shows the text of cited comments, not of the whole thread
  const cs = await db().select({ createdAt: comments.createdAt, depth: comments.depth }).from(comments).where(eq(comments.storyId, id));
  const tags = await db().select().from(commentCamps).where(eq(commentCamps.storyId, id));
  const ids = [...new Set(tags.map((t) => t.commentId))];
  const citedComments = ids.length === 0 ? [] : await db().select().from(comments)
    .where(and(eq(comments.storyId, id), inArray(comments.hnId, ids))).orderBy(asc(comments.hnId));
  return { story, digest: digest ?? null, comments: cs, cited: tags, citedComments };
}

/** Every comment of a story with its text, for /api/story/[id]/comments. */
export async function storyThread(id: number) {
  const [cs, cited] = await Promise.all([
    db().select().from(comments).where(eq(comments.storyId, id)).orderBy(asc(comments.hnId)),
    db().select().from(commentCamps).where(eq(commentCamps.storyId, id)),
  ]);
  return { comments: cs, cited };
}

export type StoryLink = { id: number; title: string; rank?: number };

/** Start of the UTC day that holds d. */
export function utcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Other stories to link from a story page, so crawlers and readers can reach a story after it leaves the front page:
 * its neighbours on the front page (when it is on it) and digested stories posted the same UTC day, most points first.
 */
export async function storyLinks(story: { hnId: number; createdAt: Date }, limit = 8) {
  const [mine] = await db().select({ rank: feedRanks.rank }).from(feedRanks)
    .where(and(eq(feedRanks.feed, "top"), eq(feedRanks.storyId, story.hnId))).limit(1);
  let prev: StoryLink | null = null, next: StoryLink | null = null;
  if (mine) {
    const around = await db().select({ id: stories.hnId, title: stories.title, rank: feedRanks.rank })
      .from(feedRanks).innerJoin(stories, eq(feedRanks.storyId, stories.hnId))
      .where(and(eq(feedRanks.feed, "top"), inArray(feedRanks.rank, [mine.rank - 1, mine.rank + 1])));
    prev = around.find((r) => r.rank === mine.rank - 1) ?? null;
    next = around.find((r) => r.rank === mine.rank + 1) ?? null;
  }
  const day = utcDay(story.createdAt);
  const skip = [story.hnId, ...(prev ? [prev.id] : []), ...(next ? [next.id] : [])];
  const sameDay: StoryLink[] = await db().select({ id: stories.hnId, title: stories.title })
    .from(digests).innerJoin(stories, eq(digests.storyId, stories.hnId))
    .where(and(
      sql`${digests.oneLiner} is not null`,
      notInArray(stories.hnId, skip),
      gte(stories.createdAt, day),
      lt(stories.createdAt, new Date(day.getTime() + 86_400_000)),
    ))
    .orderBy(desc(stories.points), desc(stories.hnId)).limit(limit);
  return { rank: mine?.rank ?? null, prev, next, sameDay, day };
}

export async function digestedCount(feed: Feed) {
  const rows = await feedList(feed);
  return { total: rows.length, digested: rows.filter((r) => !!r.digest?.oneLiner).length };
}

export type Activity = { bins: number[]; maxDepth: number; total: number; first: number; last: number };

/** Comment volume over time in 12 equal buckets between the first and last comment. Depth is 1 for top-level only. */
export function shapeOf(cs: { t: number; d: number }[]): Activity | null {
  if (!cs.length) return null;
  const first = Math.min(...cs.map((c) => c.t)), last = Math.max(...cs.map((c) => c.t));
  const bins = new Array(12).fill(0);
  for (const c of cs) bins[last === first ? 0 : Math.min(11, Math.floor(((c.t - first) / (last - first)) * 12))]++;
  return { bins, maxDepth: Math.max(...cs.map((c) => c.d)) + 1, total: cs.length, first, last };
}

export async function activityFor(ids: number[]) {
  const out = new Map<number, Activity>();
  if (!ids.length) return out;
  const rows = await db().select({ s: comments.storyId, t: comments.createdAt, d: comments.depth })
    .from(comments).where(inArray(comments.storyId, ids));
  const by = new Map<number, { t: number; d: number }[]>();
  for (const r of rows) (by.get(r.s) ?? by.set(r.s, []).get(r.s)!).push({ t: r.t.getTime(), d: r.d });
  for (const [id, cs] of by) { const a = shapeOf(cs); if (a) out.set(id, a); }
  return out;
}

/** Title and one-liner only, for social cards (no comment loading). */
export async function storyCard(id: number) {
  const [r] = await db().select({ title: stories.title, oneLiner: digests.oneLiner })
    .from(stories).leftJoin(digests, eq(digests.storyId, stories.hnId)).where(eq(stories.hnId, id)).limit(1);
  return r ?? null;
}

/** Stories that have a real digest (same test as the story page: a non-empty one-liner). Only these are worth indexing: the rest are a title and a comment tree. */
export async function digestedStories(limit = 45000) {
  return db().select({
    id: stories.hnId, title: stories.title, url: stories.url, createdAt: stories.createdAt,
    lastSeenAt: stories.lastSeenAt, oneLiner: digests.oneLiner, digestAt: digests.createdAt,
  })
    .from(digests).innerJoin(stories, eq(digests.storyId, stories.hnId))
    .where(sql`${digests.oneLiner} is not null`)
    .orderBy(desc(digests.createdAt)).limit(limit);
}

/**
 * Claim the next Gemini call slot. Atomic, so concurrent triggers get distinct slots at least `gapMs` apart.
 * Returns the slot start time; the caller waits until then before calling Gemini.
 */
export async function reserveCallSlot(now: Date, gapMs: number): Promise<Date> {
  const nowIso = now.toISOString();
  const [row] = await db().insert(aiState).values({ id: 1, lastAiCallAt: now })
    .onConflictDoUpdate({
      target: aiState.id,
      set: { lastAiCallAt: sql`greatest(${nowIso}::timestamptz, ${aiState.lastAiCallAt} + (${gapMs} * interval '1 millisecond'))` },
    })
    .returning({ t: aiState.lastAiCallAt });
  return row.t!;
}

/** When Gemini's daily quota clears, if a per-day 429 was seen and that time is still ahead. */
export async function exhaustedUntil(now: Date): Promise<Date | null> {
  const [r] = await db().select({ t: aiState.exhaustedUntil }).from(aiState).where(eq(aiState.id, 1));
  return r?.t && r.t.getTime() > now.getTime() ? r.t : null;
}

export async function markExhausted(until: Date) {
  await db().insert(aiState).values({ id: 1, exhaustedUntil: until })
    .onConflictDoUpdate({ target: aiState.id, set: { exhaustedUntil: until } });
}
