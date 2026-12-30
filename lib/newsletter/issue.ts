import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { newsletterIssues, type Frequency } from "@/lib/db/schema";
import { siteUrl } from "@/lib/site";
import { FROM, ISSUE_STORIES, MIN_DAILY_STORIES, newsletterSecret, segmentId } from "./config";
import { renderIssue, subjectFor } from "./render";
import * as resend from "./resend";
import { topStories, type IssueStory } from "./stories";

export type IssueResult = { status: "sent" | "published" | "skipped" | "failed" | "duplicate"; reason?: string; stories?: number };

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Claim (kind, date). Only the first caller gets true, so a second trigger the same day does nothing. */
export async function claimIssue(kind: Frequency, date: string): Promise<number | null> {
  const rows = await db().insert(newsletterIssues).values({ kind, issueDate: date }).onConflictDoNothing().returning({ id: newsletterIssues.id });
  return rows[0]?.id ?? null;
}

async function close(id: number, v: Partial<typeof newsletterIssues.$inferInsert>) {
  await db().update(newsletterIssues).set(v).where(eq(newsletterIssues.id, id));
}

/** Window of stories for an issue. Weekly covers the previous 7 days. */
export function windowStart(kind: Frequency, now: Date): Date {
  return new Date(now.getTime() - (kind === "daily" ? 1 : 7) * 86_400_000);
}

export async function sendIssue(
  kind: Frequency, now: Date,
  deps: { send: typeof resend.sendBroadcast; stories?: (since: Date) => Promise<IssueStory[]>; segment?: string } = { send: resend.sendBroadcast },
): Promise<IssueResult> {
  const date = isoDate(now);
  const segment = deps.segment ?? segmentId(kind);
  const secret = newsletterSecret();
  // Before Resend is set up, a cron hit does nothing: no claim row, no error.
  if (!segment || !secret || !process.env.RESEND_API_KEY) return { status: "skipped", reason: "newsletter not set up" };
  const id = await claimIssue(kind, date);
  if (id === null) return { status: "duplicate" };
  let sent = false;
  try {
    const items = await (deps.stories ?? ((s) => topStories(s, ISSUE_STORIES)))(windowStart(kind, now));
    if (kind === "daily" && items.length < MIN_DAILY_STORIES) {
      await close(id, { status: "skipped", note: `only ${items.length} stories with a ready digest`, storyIds: items.map((s) => s.id) });
      return { status: "skipped", reason: `only ${items.length} stories with a ready digest`, stories: items.length };
    }
    if (!items.length) {
      await close(id, { status: "skipped", note: "no stories with a ready digest" });
      return { status: "skipped", reason: "no stories with a ready digest", stories: 0 };
    }
    const site = siteUrl();
    // A broadcast has one body for the whole segment, so the footer link cannot carry a per-reader token. It opens the signup page
    // with the other frequency preselected; signing up again with the same address switches it. Signed links are in the welcome mail.
    const { html, text } = await renderIssue(kind, date, items, { site, switchUrl: `${site}/subscribe?switch=${kind === "daily" ? "weekly" : "daily"}` });
    const storyIds = items.map((s) => s.id);
    let r: { id: string };
    try {
      r = await deps.send({ segmentId: segment, from: FROM, subject: subjectFor(kind, date, items[0].title), html, text, name: `${kind} ${date}` });
    } catch (e) {
      // A weekly issue is also a page on the site, so it is published even when nobody gets it by email.
      if (kind !== "weekly" || !resend.isEmptySegment(e)) throw e;
      console.warn("[newsletter] the Weekly segment has no contacts: issue published on the site only");
      await close(id, { status: "published", note: "no weekly readers, not emailed", storyIds, sentAt: new Date() });
      return { status: "published", reason: "no weekly readers", stories: items.length };
    }
    sent = true;
    await close(id, { status: "sent", resendBroadcastId: r.id, storyIds, sentAt: new Date() });
    return { status: "sent", stories: items.length };
  } catch (e) {
    console.error("[newsletter] send failed", e);
    if (sent) {
      // the broadcast went out but recording it failed: keep the claim so a retry cannot send it twice
      await close(id, { status: "sent", note: "sent, but recording the broadcast failed" }).catch(() => {});
      return { status: "sent", reason: "recorded without broadcast id" };
    }
    // free the claim so a retry can send; nothing was sent if the broadcast call failed
    await db().delete(newsletterIssues).where(and(eq(newsletterIssues.id, id), eq(newsletterIssues.status, "claimed")));
    return { status: "failed", reason: e instanceof Error ? e.message : String(e) };
  }
}
