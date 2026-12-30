import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { digests, newsletterIssues, stories, type Frequency, type KeyPoint } from "@/lib/db/schema";
import { leadText } from "@/lib/keypoints";
import { campDisplay } from "@/lib/camps";
import { ISSUE_STORIES } from "./config";

export type IssueStory = {
  id: number; title: string; domain: string | null; points: number; commentCount: number;
  oneLiner: string; keyPoints: KeyPoint[]; split: { title: string; share: number; summary: string } | null;
};

export function keyPointText(k: KeyPoint): string {
  return typeof k === "string" ? k : `${leadText(k.lead)} ${k.text}`.trim();
}

type Row = { story: typeof stories.$inferSelect; digest: typeof digests.$inferSelect };

export function toIssueStory({ story, digest }: Row): IssueStory {
  // a split from a handful of comments is noise: leave it out of the issue
  const top = campDisplay(digest.camps ?? [], digest.commentsRead).mode === "percent" ? [...(digest.camps ?? [])].sort((a, b) => b.share - a.share)[0] : undefined;
  const biggest = top && top.share > 0 ? top : undefined;
  return {
    id: story.hnId, title: story.title, domain: story.domain, points: story.points, commentCount: story.commentCount,
    oneLiner: digest.oneLiner ?? "",
    keyPoints: (digest.keyPoints ?? []).slice(0, 3),
    split: biggest ? { title: biggest.title, share: biggest.share, summary: biggest.summary } : null,
  };
}

/** Top stories with a ready digest posted in the window, most points first. */
export async function topStories(since: Date, limit = ISSUE_STORIES): Promise<IssueStory[]> {
  const rows = await db().select({ story: stories, digest: digests })
    .from(digests).innerJoin(stories, eq(digests.storyId, stories.hnId))
    .where(and(gte(stories.createdAt, since), sql`${digests.oneLiner} is not null`))
    .orderBy(desc(stories.points), desc(stories.hnId)).limit(limit);
  return rows.map(toIssueStory);
}

/** The stories of a sent issue, in the order they were sent. Stories deleted since are skipped. */
export async function storiesByIds(ids: number[]): Promise<IssueStory[]> {
  if (!ids.length) return [];
  const rows = await db().select({ story: stories, digest: digests })
    .from(digests).innerJoin(stories, eq(digests.storyId, stories.hnId))
    .where(and(inArray(stories.hnId, ids), sql`${digests.oneLiner} is not null`));
  const by = new Map(rows.map((r) => [r.story.hnId, toIssueStory(r)]));
  return ids.flatMap((id) => by.get(id) ?? []);
}

/** A weekly issue has a page once it was emailed, or published without readers. */
const onSite = inArray(newsletterIssues.status, ["sent", "published"]);

export async function weeklyIssue(date: string) {
  const [r] = await db().select().from(newsletterIssues)
    .where(and(eq(newsletterIssues.kind, "weekly" satisfies Frequency), eq(newsletterIssues.issueDate, date), onSite)).limit(1);
  return r ?? null;
}

export async function weeklyIssues(limit = 500) {
  return db().select({ date: newsletterIssues.issueDate, sentAt: newsletterIssues.sentAt }).from(newsletterIssues)
    .where(and(eq(newsletterIssues.kind, "weekly"), onSite))
    .orderBy(desc(newsletterIssues.issueDate)).limit(limit);
}
