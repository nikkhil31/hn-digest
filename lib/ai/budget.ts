import type { Feed } from "../hn/firebase";

/** Google's free-tier daily request limit is 500; stay under it. Override with AI_DAILY_CAP. */
export const DAILY_CAP = envInt("AI_DAILY_CAP", 450);
export const SOFT_LIMITS: Record<Feed, number> = { top: 220, best: 60, new: 100 };
/** Google's free tier allows 15 requests per minute; default to 10 so there is headroom. Override with AI_RPM. */
export const AI_RPM = envInt("AI_RPM", 10);
/** Minimum time between the starts of two Gemini calls. */
export const CALL_GAP_MS = Math.ceil(60_000 / Math.max(1, AI_RPM));

/** Input tokens per minute we allow ourselves (Google's free tier is 250K). Only matters for big batched calls. */
export const AI_TPM = envInt("AI_TPM", 200_000);
/** Minimum gap that keeps `tokens` of input inside the per-minute token budget. */
export function tokenGapMs(tokens: number): number {
  return Math.ceil((tokens * 60_000) / AI_TPM);
}

function envInt(name: string, fallback: number): number {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export type Usage = { total: number; byFeed: Record<Feed, number> };

export function emptyUsage(): Usage {
  return { total: 0, byFeed: { top: 0, best: 0, new: 0 } };
}

/**
 * Calls kept back each day for first digests: re-digests cannot use them, so new stories always get one.
 * Kept out of both the daily cap and the Top soft limit (Top re-digests share that limit with Top first digests,
 * and with the default soft limits the total never gets near the cap, so the cap alone would never bind).
 */
export const FIRST_DIGEST_RESERVE = 60;

/**
 * Can another AI call be spent on a story governed by `feed`? A re-digest (`redigest: true`) must leave
 * FIRST_DIGEST_RESERVE calls of the daily cap, and of the Top soft limit, untouched.
 */
export function canSpend(feed: Feed, usage: Usage, cap = DAILY_CAP, soft = SOFT_LIMITS, redigest = false): boolean {
  if (usage.total >= cap) return false;
  if (redigest) {
    if (usage.total >= cap - FIRST_DIGEST_RESERVE) return false;
    if (feed === "top" && usage.byFeed.top >= soft.top - FIRST_DIGEST_RESERVE) return false;
  }
  return usage.byFeed[feed] < soft[feed];
}

const PACIFIC = "America/Los_Angeles";

/** Milliseconds that Pacific time is behind UTC at this instant (28_800_000 in winter, 25_200_000 in summer). */
function pacificOffsetMs(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PACIFIC, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return Math.floor(at.getTime() / 1000) * 1000 - asUtc;
}

/** Midnight Pacific at the start of the day containing `now`. Google resets the daily quota then. */
export function dayStart(now: Date): Date {
  const off = pacificOffsetMs(now);
  const local = new Date(now.getTime() - off); // UTC fields now read as Pacific wall-clock
  const midnightLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  // the offset can differ at midnight on a DST change day, so recompute it at the guess
  return new Date(midnightLocal + pacificOffsetMs(new Date(midnightLocal + off)));
}

/** The next midnight Pacific after `now`: when a per-day quota error clears. */
export function nextDayStart(now: Date): Date {
  // 36 hours later is always inside the next Pacific day, whatever DST does
  return dayStart(new Date(dayStart(now).getTime() + 36 * 3_600_000));
}

export function record(usage: Usage, feed: Feed): void {
  usage.total += 1;
  usage.byFeed[feed] += 1;
}
