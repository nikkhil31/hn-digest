import { siteUrl } from "../site";

/** If the last good refresh is older than this, a page visit asks for a new one. */
export const STALE_AFTER_MIN = 40;

export function shouldKick(lastRun: Date | null, now: Date, env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL_ENV !== "production" || !env.REFRESH_SECRET) return false;
  if (!lastRun) return true;
  return (now.getTime() - lastRun.getTime()) / 60_000 > STALE_AFTER_MIN;
}

/**
 * Backup trigger for when the scheduled job does not fire: a visit to a stale page calls /api/refresh itself.
 * The route holds a one-run lock (409 if busy) and pages are cached for 5 minutes, so this cannot stampede.
 * Call it inside after() so it never delays the response.
 */
export async function kickRefresh(): Promise<void> {
  try {
    await fetch(`${siteUrl()}/api/refresh`, {
      headers: { authorization: `Bearer ${process.env.REFRESH_SECRET}` },
      signal: AbortSignal.timeout(65_000),
    });
  } catch { /* best effort */ }
}
