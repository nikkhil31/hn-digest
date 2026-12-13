import type { Frequency } from "@/lib/db/schema";

export const FROM = "HN Digest <digest@hndigest.app>";
export const MIN_DAILY_STORIES = 5;
export const ISSUE_STORIES = 10;
/** Signups allowed per IP per hour. */
export const SIGNUP_LIMIT_PER_HOUR = 5;
/**
 * Daily caps on signup-form mail. Resend's free plan gives 100 a day, shared with another project.
 * The two are separate so that confirm mails can never use up the room for new readers.
 */
export const WELCOME_MAILS_PER_DAY = 50;
export const CONFIRM_MAILS_PER_DAY = 20;
/** Confirm mails one address can be sent per day through the form. */
export const CONFIRM_MAILS_PER_ADDRESS = 3;

export function newsletterSecret(): string | undefined {
  return process.env.NEWSLETTER_SECRET;
}

export function segmentId(kind: Frequency | "test"): string | undefined {
  const v = kind === "daily" ? process.env.RESEND_SEGMENT_DAILY : kind === "weekly" ? process.env.RESEND_SEGMENT_WEEKLY : process.env.RESEND_SEGMENT_TEST;
  return v || undefined;
}
