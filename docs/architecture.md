# Architecture

A short tour for contributors. The code is small; start with `lib/refresh/run.ts`.

## Request paths
- **Visitors** read statically generated pages (`/`, `/new`, `/best`, `/s/[id]`, `/about`). At the end of each refresh the list pages and the story pages that changed (digest, comments or failure) are revalidated, with their share cards. Timers are only a fallback, to stay within Vercel's ISR write allowance: list pages, the feed and the sitemap 30 minutes, story pages 6 hours, share cards 1 day. So points and comment counts on a story page can lag by a few hours. Never revalidate the whole `/s/[id]` route. Visitors never trigger HN, article or AI calls.
- **`/api/story/[id]/comments`** returns the full thread as JSON, cached at the CDN for 30 minutes. The story page itself carries only the digest and the comments it cites (long ones cut), because a page that is mostly a copy of the HN thread is dropped from Google's index (issue #48). `components/Thread.tsx` fetches the thread when a reader asks for it or follows a `#c<id>` link. Do not render the full tree into the page, not even hidden: the text would still be in the HTML.
- **`/api/refresh`** (GET or POST, `Authorization: Bearer $REFRESH_SECRET`) starts one refresh. Called every 30 minutes by `.github/workflows/refresh.yml`. Returns 202 `{"status":"started"}` at once and runs the refresh in `after()` (up to 300 seconds), 401 without the secret, 409 if another run is in progress, 500 if the secret is shorter than 32 characters or `GEMINI_API_KEY` is missing.
- **Newsletter** (optional, see `docs/self-hosting.md` section 10). `/api/newsletter?kind=daily|weekly` (Bearer `NEWSLETTER_SECRET` or `CRON_SECRET`) claims a `newsletter_issues` row for (kind, UTC date), picks the top 10 digested stories of the last 24 hours or 7 days, renders HTML plus text (`lib/newsletter/render.ts`) and sends one Resend Broadcast to the Daily or Weekly segment. The unique (kind, date) row means a second trigger does nothing; a failed send frees the claim. Daily is skipped under 5 digested stories; weekly runs only on Sundays. `POST /api/newsletter/subscribe` adds a reader at once (honeypot, Turnstile, per-IP limit through `signup_attempts`, MX check) and sends a welcome mail. Signed links (`lib/newsletter/token.ts`) drive `/subscribe/switch` and `/unsubscribe`, which act on a POST to `/api/newsletter/manage`. `/api/newsletter/webhook` verifies the Svix signature and mirrors bounces, complaints and unsubscribes into `subscribers.status`. Weekly issues are public at `/weekly/[date]`; with no contacts in the Weekly segment the issue is still published there (status `published`), just not emailed. No Gemini calls are involved.
- **`/api/health`** returns the last good run and today's AI call count. Cached at the CDN for 60 seconds.

## One refresh (`lib/refresh/run.ts`)
1. Take the one-run lock (a row in `refresh_runs`; a unique index allows only one active run, and stale runs expire after 6 minutes, longer than the route's 300-second limit).
2. Fetch the top 30 ids of each feed from the HN Firebase API (`lib/hn/firebase.ts`), upsert stories, replace `feed_ranks`.
3. Pick stories that need a digest (`lib/refresh/rules.ts`). The governing feed is Top, then Best, then New:
   - no digest yet: digest it (New needs at least 5 comments);
   - failed: retry up to 3 times;
   - otherwise re-digest only if the digest is at least 1 hour old and comments grew by more than 25%, or grew at all and the digest is older than 2 hours (12 hours for Best). Stories only in New are never re-digested.
   - queue order each run: first digests of Top stories, then failed stories with retries left, then first digests of Best and New, then re-digests. Re-digests cannot use the last 60 calls of the day's cap or of the Top soft limit, so new stories always get a digest.
4. For each picked story, in priority order, while time and budget remain:
   - fetch the comment tree from Algolia (`lib/hn/algolia.ts`) and the article (`lib/article/extract.ts`: manual redirects, public-IP checks on every hop, size cap, Readability, PDFs and paywalls marked unreadable);
   - select up to 150 comments, breadth first, at most 4 deep, each cut to 800 characters (`lib/ai/select.ts`);
   - ask Gemini for JSON (`lib/ai/prompt.ts`, `lib/ai/gemini.ts`), validate with zod (`lib/ai/schema.ts`), drop citations of comments that do not exist, retry once on bad JSON, stop the run on a 429;
   - save the digest, the comments, and which comments each camp cites.
5. Record usage after every AI call, close the run, revalidate pages.

The run stops before about 50 seconds so it fits Vercel Hobby's 60-second limit. Anything left is picked up by the next run.

## Budget (`lib/ai/budget.ts`)
400 AI calls per UTC day, with soft limits per feed: Top 220, Best 60, New 100. Usage is persisted after each call, so a crash cannot overspend.

## Data (`lib/db/schema.ts`)
`stories`, `feed_ranks`, `comments`, `digests`, `comment_camps`, `refresh_runs`. Article text is **not** stored; only the AI summary is. Migrations live in `drizzle/`.

## Safety
- Article and comment text go to the model as delimited data with instructions to ignore anything inside them; output is schema-validated and citations are checked (`tests/injection.test.ts`).
- Comment HTML is sanitised before rendering (`lib/sanitize.ts`).
- The refresh secret is compared in constant time (`lib/auth.ts`).
