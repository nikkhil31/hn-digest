import type { Feed } from "../hn/firebase";

export const DAILY_CAP = 400;
export const SOFT_LIMITS: Record<Feed, number> = { top: 220, best: 60, new: 100 };

export type Usage = { total: number; byFeed: Record<Feed, number> };

export function emptyUsage(): Usage {
  return { total: 0, byFeed: { top: 0, best: 0, new: 0 } };
}

/** Can another AI call be spent on a story governed by `feed`? */
export function canSpend(feed: Feed, usage: Usage, cap = DAILY_CAP, soft = SOFT_LIMITS): boolean {
  if (usage.total >= cap) return false;
  return usage.byFeed[feed] < soft[feed];
}

/** Start of the budget day (UTC). */
export function dayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function record(usage: Usage, feed: Feed): void {
  usage.total += 1;
  usage.byFeed[feed] += 1;
}
