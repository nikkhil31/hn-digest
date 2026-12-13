# HN Digest

A public site that lists Hacker News stories (Top, New, Best) with an AI digest of the article and of where the comment thread splits. Next.js on Vercel, Neon Postgres, Drizzle, Gemini Flash-Lite (free AI Studio key).

## Setup
1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in `DATABASE_URL` (Neon), `GEMINI_API_KEY` (Google AI Studio) and `REFRESH_SECRET` (any long random string).
3. `npm run db:migrate` to create the tables.
4. `npm run dev`, then trigger a refresh: `curl -H "Authorization: Bearer $REFRESH_SECRET" http://localhost:3000/api/refresh`

## Scripts
`npm test` (unit and integration, in-process Postgres), `npm run typecheck`, `npm run lint`, `npm run build`, `npm run db:generate` after schema changes.

## Refresh
`/api/refresh` needs the bearer secret and is called every 30 minutes by the GitHub Actions workflow `.github/workflows/refresh.yml` (Vercel Hobby cron is once a day). It needs the repo secrets `APP_URL` and `REFRESH_SECRET`. Scheduled runs can start late, and GitHub pauses them after 60 days without repo activity; use the Actions tab to re-enable or run it manually. `/api/health` shows the last good run and today's AI call count.

## Layout
`app/` pages and API routes, `components/`, `lib/` (db, hn, article, ai, refresh), `tests/`, `drizzle/` migrations, `design/` prototypes and tokens, `docs/` plan.

Specs: `docs/plan.md`. Digest budget: 400 AI calls a day (Top 220, Best 60, New 100 soft limits).
