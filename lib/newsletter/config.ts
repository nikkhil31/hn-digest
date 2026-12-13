import type { Frequency } from "@/lib/db/schema";

export const FROM = "HN Digest <digest@hndigest.app>";
export const MIN_DAILY_STORIES = 5;
export const ISSUE_STORIES = 10;
/** Signups allowed per IP per hour. */
export const SIGNUP_LIMIT_PER_HOUR = 5;

export function newsletterSecret(): string | undefined {
  return process.env.NEWSLETTER_SECRET;
}

export function segmentId(kind: Frequency | "test"): string | undefined {
  const v = kind === "daily" ? process.env.RESEND_SEGMENT_DAILY : kind === "weekly" ? process.env.RESEND_SEGMENT_WEEKLY : process.env.RESEND_SEGMENT_TEST;
  return v || undefined;
}

/** First issue time shown on the signup confirmation. */
export function firstIssueText(f: Frequency): string {
  return f === "daily" ? "tomorrow at 12:00 UTC (7 AM New York, noon London)" : "next Sunday at 12:00 UTC (7 AM New York, noon London)";
}
