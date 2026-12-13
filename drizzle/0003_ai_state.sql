CREATE TABLE "ai_state" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"last_ai_call_at" timestamp with time zone,
	"exhausted_until" timestamp with time zone
);
--> statement-breakpoint
INSERT INTO "ai_state" ("id") VALUES (1) ON CONFLICT DO NOTHING;
