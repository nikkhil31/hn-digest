import {
  pgTable, integer, text, timestamp, boolean, jsonb, serial, primaryKey, index, uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const stories = pgTable("stories", {
  hnId: integer("hn_id").primaryKey(),
  title: text("title").notNull(),
  url: text("url"),
  domain: text("domain"),
  author: text("author"),
  points: integer("points").notNull().default(0),
  commentCount: integer("comment_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

export const feedRanks = pgTable(
  "feed_ranks",
  {
    feed: text("feed", { enum: ["top", "new", "best"] }).notNull(),
    storyId: integer("story_id").notNull().references(() => stories.hnId),
    rank: integer("rank").notNull(),
  },
  (t) => [primaryKey({ columns: [t.feed, t.storyId] }), index("feed_ranks_feed_rank").on(t.feed, t.rank)],
);

export const comments = pgTable(
  "comments",
  {
    hnId: integer("hn_id").primaryKey(),
    storyId: integer("story_id").notNull().references(() => stories.hnId),
    parentId: integer("parent_id"),
    author: text("author"),
    text: text("text").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    depth: integer("depth").notNull().default(0),
    dead: boolean("dead").notNull().default(false),
  },
  (t) => [index("comments_story_id").on(t.storyId)],
);

/** `count` is the number of comments the model put in the camp; digests made before it existed have none. */
export type Camp = { title: string; share: number; summary: string; citedCommentIds: number[]; count?: number };
export type Disagreement = { topic: string; a: string; b: string };
/** Bold lead + one sentence. Older digests hold plain strings. */
export type KeyPoint = string | { lead: string; text: string };

export const digests = pgTable(
  "digests",
  {
    storyId: integer("story_id").primaryKey().references(() => stories.hnId),
    status: text("status", { enum: ["queued", "ready", "article_unreadable", "failed"] }).notNull(),
    oneLiner: text("one_liner"),
    articleTldr: text("article_tldr"),
    keyPoints: jsonb("key_points").$type<KeyPoint[]>(),
    camps: jsonb("camps").$type<Camp[]>(),
    disagreements: jsonb("disagreements").$type<Disagreement[]>(),
    shapeTag: text("shape_tag"),
    commentsRead: integer("comments_read"),
    commentCountAtDigest: integer("comment_count_at_digest"),
    failCount: integer("fail_count").notNull().default(0),
    model: text("model"),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("digests_story_id").on(t.storyId)],
);

export const commentCamps = pgTable(
  "comment_camps",
  {
    commentId: integer("comment_id").notNull(),
    storyId: integer("story_id").notNull(),
    campIndex: integer("camp_index").notNull(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.campIndex] }), index("comment_camps_story").on(t.storyId)],
);

export const refreshRuns = pgTable("refresh_runs", {
  id: serial("id").primaryKey(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  storiesSeen: integer("stories_seen").notNull().default(0),
  digestsMade: integer("digests_made").notNull().default(0),
  aiCalls: integer("ai_calls").notNull().default(0),
  aiCallsByFeed: jsonb("ai_calls_by_feed").$type<Record<string, number>>().notNull().default({}),
  errors: jsonb("errors").$type<string[]>().notNull().default([]),
  ok: boolean("ok").notNull().default(false),
}, () => [
  // at most one unfinished run at a time (see startRun)
  uniqueIndex("refresh_runs_one_active").on(sql`(true)`).where(sql`finished_at is null`),
]);

/** One row (id 1): shared Gemini pacing state, so every trigger (cron, manual, backup) respects the same spacing. */
export const aiState = pgTable("ai_state", {
  id: integer("id").primaryKey().default(1),
  /** Start time of the most recently reserved Gemini call slot. */
  lastAiCallAt: timestamp("last_ai_call_at", { withTimezone: true }),
  /** Set after a per-day 429: no AI calls until this time (next midnight Pacific). */
  exhaustedUntil: timestamp("exhausted_until", { withTimezone: true }),
});

export const FREQUENCIES = ["daily", "weekly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** Newsletter readers. Resend holds who actually receives mail; the webhook keeps `status` in step. */
export const subscribers = pgTable("subscribers", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  frequency: text("frequency", { enum: FREQUENCIES }).notNull(),
  status: text("status", { enum: ["active", "unsubscribed", "bounced"] }).notNull().default("active"),
  resendContactId: text("resend_contact_id"),
  source: text("source"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One row per issue sent. The unique (kind, issue_date) is claimed before sending, so a second trigger does nothing. */
export const newsletterIssues = pgTable("newsletter_issues", {
  id: serial("id").primaryKey(),
  kind: text("kind", { enum: FREQUENCIES }).notNull(),
  issueDate: text("issue_date").notNull(), // YYYY-MM-DD, UTC
  storyIds: jsonb("story_ids").$type<number[]>().notNull().default([]),
  resendBroadcastId: text("resend_broadcast_id"),
  // published: a weekly issue that is on the site but had no readers to mail
  status: text("status", { enum: ["claimed", "sent", "published", "skipped", "failed"] }).notNull().default("claimed"),
  note: text("note"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("newsletter_issues_kind_date").on(t.kind, t.issueDate)]);

/** Signup attempts per hashed IP, for the per-IP rate limit. Rows older than a day are pruned on insert. */
export const signupAttempts = pgTable("signup_attempts", {
  id: serial("id").primaryKey(),
  ipHash: text("ip_hash").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("signup_attempts_ip_at").on(t.ipHash, t.at)]);
