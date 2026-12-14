# HN Digest

Hacker News, with an AI digest of every story: what the article says, and where the comment thread splits.

HN Digest lists the Top, New and Best stories in Hacker News order. Each story page shows a short summary of the article, the "camps" the discussion falls into (with links to the comments they cite), the main disagreements, and the full comment thread. Light and dark mode follow your system. No accounts, no cookies. Anonymous, cookieless, aggregate visit stats via Vercel Web Analytics.

Live at [hndigest.app](https://hndigest.app). An unofficial project, not affiliated with or endorsed by Y Combinator or Hacker News.

## How it works
- A GitHub Actions workflow calls a protected `/api/refresh` route every 30 minutes.
- The refresh reads the three lists from the [official HN API](https://github.com/HackerNews/API), comment trees from the [Algolia HN API](https://hn.algolia.com/api), and the article itself (Readability, with SSRF checks).
- Google Gemini Flash-Lite writes the digest as JSON, which is validated before it is saved. Article and comment text are treated as data, never as instructions.
- A daily budget (400 AI calls, split across feeds) keeps the site inside Gemini's free tier. Digests are only re-run when a thread has grown a lot.
- Pages are statically regenerated after each refresh, so visitors never hit the AI or the HN API.

More detail: [docs/architecture.md](docs/architecture.md) and the site's `/about` page.

## Stack
Next.js (App Router, TypeScript) on Vercel, Neon Postgres with Drizzle, Gemini Flash-Lite via `@google/genai`, Vitest with in-process Postgres (PGlite) for tests.

## Run it locally
Needs Node 22.

```sh
npm ci
cp .env.example .env.local    # fill in DATABASE_URL, GEMINI_API_KEY, REFRESH_SECRET
npm run db:migrate
npm run dev
# in another terminal, fill the database:
curl -H "Authorization: Bearer $REFRESH_SECRET" http://localhost:3000/api/refresh
```

You do **not** need a database or a Gemini key to run the tests: `npm test` uses an in-process Postgres and fake AI responses.

Scripts: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run db:generate` (after schema changes), `npm run db:migrate`.

## Host your own copy
Everything runs on free tiers (Vercel Hobby, Neon, Gemini, GitHub Actions). Step-by-step guide: [docs/self-hosting.md](docs/self-hosting.md).

## Project layout
`app/` pages and API routes · `components/` · `lib/` (db, hn, article, ai, refresh) · `tests/` · `drizzle/` migrations · `design/` prototypes and tokens · `docs/`.

## Contributing
Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Please report security problems privately, as described in [SECURITY.md](SECURITY.md).

## License
The code and design files are [MIT](LICENSE). The license does not cover Hacker News content (stories and comments belong to their authors) or the AI-generated digests shown on the live site.
