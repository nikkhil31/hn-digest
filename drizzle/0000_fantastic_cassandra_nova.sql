CREATE TABLE "comment_camps" (
	"comment_id" integer NOT NULL,
	"story_id" integer NOT NULL,
	"camp_index" integer NOT NULL,
	CONSTRAINT "comment_camps_comment_id_camp_index_pk" PRIMARY KEY("comment_id","camp_index")
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"hn_id" integer PRIMARY KEY NOT NULL,
	"story_id" integer NOT NULL,
	"parent_id" integer,
	"author" text,
	"text" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"depth" integer DEFAULT 0 NOT NULL,
	"dead" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "digests" (
	"story_id" integer PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"one_liner" text,
	"article_tldr" text,
	"key_points" jsonb,
	"camps" jsonb,
	"disagreements" jsonb,
	"shape_tag" text,
	"comments_read" integer,
	"comment_count_at_digest" integer,
	"fail_count" integer DEFAULT 0 NOT NULL,
	"model" text,
	"tokens_in" integer,
	"tokens_out" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feed_ranks" (
	"feed" text NOT NULL,
	"story_id" integer NOT NULL,
	"rank" integer NOT NULL,
	CONSTRAINT "feed_ranks_feed_story_id_pk" PRIMARY KEY("feed","story_id")
);
--> statement-breakpoint
CREATE TABLE "refresh_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"stories_seen" integer DEFAULT 0 NOT NULL,
	"digests_made" integer DEFAULT 0 NOT NULL,
	"ai_calls" integer DEFAULT 0 NOT NULL,
	"ai_calls_by_feed" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ok" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stories" (
	"hn_id" integer PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"url" text,
	"domain" text,
	"author" text,
	"points" integer DEFAULT 0 NOT NULL,
	"comment_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_story_id_stories_hn_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("hn_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "digests" ADD CONSTRAINT "digests_story_id_stories_hn_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("hn_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_ranks" ADD CONSTRAINT "feed_ranks_story_id_stories_hn_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("hn_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comment_camps_story" ON "comment_camps" USING btree ("story_id");--> statement-breakpoint
CREATE INDEX "comments_story_id" ON "comments" USING btree ("story_id");--> statement-breakpoint
CREATE INDEX "digests_story_id" ON "digests" USING btree ("story_id");--> statement-breakpoint
CREATE INDEX "feed_ranks_feed_rank" ON "feed_ranks" USING btree ("feed","rank");