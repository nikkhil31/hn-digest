import type { Feed } from "../hn/firebase";

export type ExistingDigest = {
  status: "queued" | "ready" | "article_unreadable" | "failed";
  createdAt: Date;
  commentCountAtDigest: number | null;
  failCount: number;
} | null;

export const MIN_COMMENTS_NEW = 5;
export const GROWTH = 0.25;
export const MAX_FAILS = 3;
const HOUR = 3_600_000;

/** The feed whose rule applies: Top beats Best beats New. */
export function governingFeed(feeds: Feed[]): Feed | null {
  if (feeds.includes("top")) return "top";
  if (feeds.includes("best")) return "best";
  if (feeds.includes("new")) return "new";
  return null;
}

/** What kind of AI work a story needs, which decides its place in the queue. */
export type DigestKind = "first" | "retry" | "redigest" | null;

/** A digest is not redone sooner than this after it was made, so a hot thread cannot use a call every run. */
export const MIN_REDIGEST_AGE_MS = HOUR;

export function digestKind(input: {
  feeds: Feed[]; commentCount: number; existing: ExistingDigest; now: Date; retryFailed?: boolean;
}): DigestKind {
  const feed = governingFeed(input.feeds);
  if (!feed) return null;
  const { existing, commentCount, now } = input;

  if (feed === "new" && commentCount < MIN_COMMENTS_NEW) return null;

  if (!existing || existing.status === "queued") return "first";
  // failed: retry up to MAX_FAILS times, then wait for the normal re-digest trigger below
  if (existing.status === "failed" && existing.failCount < MAX_FAILS) return "retry";

  // a digest exists (ready or article_unreadable), or retries are used up (failed)
  if (feed === "new") return null; // never re-digest while only in New
  const base = existing.commentCountAtDigest ?? 0;
  const grew = commentCount > base;
  if (!grew) return null;
  const ageMs = now.getTime() - existing.createdAt.getTime();
  if (ageMs < MIN_REDIGEST_AGE_MS) return null;
  if (base === 0 || (commentCount - base) / base > GROWTH) return "redigest";
  const maxAge = feed === "best" ? 12 * HOUR : 2 * HOUR;
  return ageMs > maxAge ? "redigest" : null;
}

export function needsDigest(input: Parameters<typeof digestKind>[0]): boolean {
  return digestKind(input) !== null;
}
