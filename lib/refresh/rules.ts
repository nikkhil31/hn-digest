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

export function needsDigest(input: {
  feeds: Feed[]; commentCount: number; existing: ExistingDigest; now: Date; retryFailed?: boolean;
}): boolean {
  const feed = governingFeed(input.feeds);
  if (!feed) return false;
  const { existing, commentCount, now } = input;

  if (feed === "new" && commentCount < MIN_COMMENTS_NEW) return false;

  if (!existing || existing.status === "queued") return true;
  // failed: retry up to MAX_FAILS times, then wait for the normal re-digest trigger below
  if (existing.status === "failed" && existing.failCount < MAX_FAILS) return true;

  // a digest exists (ready or article_unreadable), or retries are used up (failed)
  if (feed === "new") return false; // never re-digest while only in New
  const base = existing.commentCountAtDigest ?? 0;
  const grew = commentCount > base;
  if (!grew) return false;
  if (base === 0 || (commentCount - base) / base > GROWTH) return true;
  const ageMs = now.getTime() - existing.createdAt.getTime();
  const maxAge = feed === "best" ? 12 * HOUR : 2 * HOUR;
  return ageMs > maxAge;
}
