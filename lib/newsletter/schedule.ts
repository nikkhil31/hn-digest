import type { Frequency } from "@/lib/db/schema";

/** Issues go out at this UTC hour (vercel.json crons); weekly ones on Sundays. Safe to import in the browser. */
export const SEND_HOUR_UTC = 12;

export function nextIssueAt(f: Frequency, now = new Date()): Date {
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), SEND_HOUR_UTC));
  while (at.getTime() <= now.getTime() || (f === "weekly" && at.getUTCDay() !== 0)) at.setUTCDate(at.getUTCDate() + 1);
  return at;
}

/** The given IANA zone if this runtime knows it, else "UTC". */
export function safeTimeZone(tz: unknown): string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch { return "UTC"; }
}

function clock(at: Date, timeZone: string): string {
  const t = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(at);
  return timeZone === "UTC" ? `${t} UTC` : t;
}

const day = (at: Date, timeZone: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone, ...opts }).format(at);

/** "today at around 5:30 PM" for the next issue, in the reader's zone. */
export function firstIssueText(f: Frequency, timeZone = "UTC", now = new Date()): string {
  const at = nextIssueAt(f, now);
  const ymd = (d: Date) => day(d, timeZone, { year: "numeric", month: "2-digit", day: "2-digit" });
  const when = ymd(at) === ymd(now) ? "today"
    : ymd(at) === ymd(new Date(now.getTime() + 86_400_000)) ? "tomorrow"
    : `on ${day(at, timeZone, { weekday: "long", month: "short", day: "numeric" })}`;
  return `${when} at around ${clock(at, timeZone)}`;
}

/** "Daily at around 5:30 PM, or weekly on Sundays at around 5:30 PM." */
export function scheduleText(timeZone = "UTC", now = new Date()): string {
  const weekly = nextIssueAt("weekly", now);
  return `Daily at around ${clock(nextIssueAt("daily", now), timeZone)}, or weekly on ${day(weekly, timeZone, { weekday: "long" })}s at around ${clock(weekly, timeZone)}.`;
}
