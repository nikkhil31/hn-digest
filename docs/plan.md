# HN Digest plan: learning from Threadwise

Status: updated 2026-12-09. Items marked (default) are working defaults that can still change.

Design: `design/current/` (approved redesign; previous prototype in `design/archive/plex-prototype/`).

## In one line
Threadwise answers "what is the argument in this thread?". HN Digest should answer that **and** "what does the article say?", on a faster, friendlier front page.

## What the reference does
- **Front page:** the current HN top 30 as a ranked list. Each row has rank, points, title, domain, comments, author, age, then a one-line digest labelled with how many "camps" the thread splits into.
- **Thread shape:** each row has a small bar chart of comment activity plus a tag (Early, Contested, Wide & flat) and reply depth.
- **Honest states:** "No comments yet" and "Digest queued" instead of fake text, and a header counter such as "27 of 30 digested".
- **Story page:** stats strip (points, comments, depth, peak comments per hour, link to HN). The full comment tree on the left, each comment tagged with its camp. A sticky side panel lists the camps by share, each with a short summary and a "jump to source" button.
- **Provenance:** a footer on every digest says it is machine-written, how many comments were read, tokens, passes and the model used.
- **Look:** dark by default with a light toggle, serif titles, monospace metadata, one orange accent, green-tinted digest boxes.

## Borrow
1. Ranked dense list that mirrors HN order, with the digest inline.
2. Camps with share % and a jump to the cited comment.
3. Thread shape sparkline and tag on each row.
4. Honest empty and queued states, plus the "N of 30 digested" counter.
5. Provenance line on every AI block (comments read, model, time).

## Do differently
1. **Summarise the article too.** The story page leads with a TL;DR and key points from the article, then the discussion.
2. **Disagreements as pairs.** Besides camps, show 2 or 3 "A says / B says" clashes.
3. **Full comment tree.** Decided: show the full comment tree with camp tags, "cited in digest" marks and collapsible replies.
4. **Tabs:** Top, New, Ask, Show, Best, plus a "Last 24h" view (designed; the first version ships Top only).
5. **Freshness:** "Updated 12 min ago, next refresh in 18 min" in the header.
6. **Own identity:** green AI marks (indigo until 2026-12-13) and sans titles instead of serif and orange.
7. **Newsletter** slot in the footer and story page (daily or weekly), from the earlier design.
8. **Mobile:** camps become a tab above the comments instead of a sidebar.

## Build plan
**Stack (decided 2026-12-08):** Next.js on Vercel Hobby, Neon Postgres, free Gemini Flash-Lite for digests. Large-thread model to be decided.

**Pipeline, every 30 minutes, top 30 only (decided):**
1. Pull the top 30 ids from the official HN Firebase API.
2. For each story, fetch the comment tree in one call from the Algolia HN items endpoint. Very large threads are capped at about 800 comments (all top-level replies first, then depth), and the page says how many were read.
3. Fetch the article and extract readable text (Readability). Skip PDFs and paywalls, mark them "article not readable".
4. Re-digest only when the story is new, comments grew more than 25%, or the last digest is over 2 hours old.
5. One model call returns JSON: article TL;DR and key points, one-line digest, camps (title, share, summary, cited comment ids), disagreement pairs, shape tag.
6. Save to Postgres with model, tokens and timestamp. Pages are statically rendered and revalidated after each run.
7. Delete stories (and their digests) older than 7 days; their pages then show the 404 state (default).

**Cron:** a GitHub Actions scheduled workflow (`.github/workflows/refresh.yml`, secrets `APP_URL` and `REFRESH_SECRET`) calls a protected `/api/refresh` route every 30 minutes. Vercel Cron is not used because Hobby runs it only once a day. Caveats: GitHub scheduled runs can be delayed, and are auto-disabled after 60 days without repo activity.

**Pages (first version):** front page (top 30), story page, about (how digests are made). Newsletter subscribe, confirm and unsubscribe come after the digest works. The New, Ask, Show, Best and Last 24h tabs on the canvas are design-only and not in the first version.

**Newsletter:** built (issue #31): Resend Broadcasts, daily and weekly segments, added without confirmation and guarded by Turnstile, honeypot, rate limit, MX check and bounce webhook.

**Later:** search, tags, saving.

## Decisions
1. Story page shows the full HN comment tree.
2. Light or dark follows the visitor's system setting.
3. Refresh every 30 minutes, top 30 only, triggered by a GitHub Actions schedule (Vercel Hobby cron runs once a day).
4. Working defaults, not yet confirmed: stories kept 7 days; newsletter emails carry the top 10 stories.
