import { siteUrl } from "../site";

/** If the last good refresh is older than this, a page visit asks for a new one. */
export const STALE_AFTER_MIN = 40;

export function shouldKick(lastRun: Date | null, now: Date, env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL_ENV !== "production" || !env.REFRESH_SECRET) return false;
  // after() also runs while prerendering at build time; a deploy should not kick a refresh
  if (env.NEXT_PHASE === "phase-production-build") return false;
  if (!lastRun) return true;
  return (now.getTime() - lastRun.getTime()) / 60_000 > STALE_AFTER_MIN;
}

/**
 * Backup trigger for when the scheduled job does not fire: a visit to a stale page calls /api/refresh itself.
 * Bounded: ISR regenerates each feed path at most once per 30 minutes (after() runs on regen, not per request),
 * the route holds a one-run lock (409 if busy), and a good run stops kicks for STALE_AFTER_MIN.
 * The route answers 202 right away and keeps working in the background, so a short timeout is enough.
 * Call it inside after() so it never delays the response.
 */
export async function kickRefresh(fetcher: typeof fetch = fetch): Promise<void> {
  try {
    await fetcher(`${siteUrl()}/api/refresh`, {
      headers: { authorization: `Bearer ${process.env.REFRESH_SECRET}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch { /* best effort */ }
}
