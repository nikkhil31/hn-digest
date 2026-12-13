# Self-hosting HN Digest

Run your own copy on free tiers: Vercel Hobby (site), Neon (Postgres), Google AI Studio (Gemini), GitHub Actions (the 30-minute refresh). About 20 minutes.

## 1. Fork
Fork this repository to your GitHub account.

## 2. Database (Neon)
1. Create a free project at neon.tech.
2. Copy the **pooled** connection string. This is your `DATABASE_URL`.

Any Postgres works; Neon's serverless driver is what the code uses.

## 3. Gemini key
1. Create a key in Google AI Studio (aistudio.google.com/apikey).
2. Leave billing **off** on that Google project unless you want paid limits. With billing off, a leaked key can only use up the free quota; it cannot cost money.
3. Read the [Gemini API terms](https://ai.google.dev/terms) before you put a site in front of the public. In short: on the free tier Google may use prompts and responses to improve its products, and the terms say apps offered to users in the EEA, Switzerland or the UK must use the paid tier. Decide what fits your situation.

## 4. Refresh secret
Generate a random secret of at least 32 characters:

```sh
openssl rand -hex 32
```

The refresh route refuses shorter secrets.

## 5. Try it locally (optional)
```sh
npm ci
cp .env.example .env.local   # fill in the three values
npm run db:migrate
npm run dev
curl -H "Authorization: Bearer <your secret>" http://localhost:3000/api/refresh
```

The first refresh takes up to a minute and digests a batch of stories. Run it a few times to fill the front page.

## 6. Deploy to Vercel
1. Import your fork in Vercel (Next.js is detected automatically).
2. Add `DATABASE_URL`, `GEMINI_API_KEY` and `REFRESH_SECRET` as environment variables for **Production only**. Do not give them to Preview deployments: previews build pull requests, and pull-request code should never see your keys.
3. Keep Vercel's Git fork protection on (the default), so pull requests from other people's forks need your approval before they deploy.
4. Nothing to run by hand: the repo's `vercel-build` script applies database migrations automatically on every **Production** build (`VERCEL_ENV=production`), then builds the app. Migrations are idempotent, and a failed migration fails the build so the previous deployment stays live. Preview builds skip migrations, so they never touch your database.
5. Deploy. Your site URL looks like `https://your-project.vercel.app`.

Vercel Hobby is for non-commercial use. Its built-in cron runs only once a day, which is why the refresh uses GitHub Actions.

## 7. Scheduled refresh (GitHub Actions)
1. In your fork, go to **Settings → Secrets and variables → Actions** and add:
   - `APP_URL`: your site URL, starting with `https://`, no trailing slash.
   - `REFRESH_SECRET`: the same secret as in Vercel.
2. Edit `.github/workflows/refresh.yml` and change `if: github.repository == 'nikkhil31/hn-digest'` to your own `owner/repo`. Without this, the job skips in forks.
3. Go to the **Actions** tab, enable workflows (forks start with them off), open **Refresh**, and click **Run workflow** once to check it works.

Things to know:
- Scheduled runs can start several minutes late when GitHub is busy.
- In a public repository, GitHub disables scheduled workflows after **60 days without repository activity**. Re-enable it in the Actions tab, or keep the repo active (merging Dependabot PRs counts).
- Actions minutes on standard runners are free for public repositories.

## 8. Tuning
| What | Where |
| --- | --- |
| Daily AI call cap (default 450, counted per Pacific day like Google does) | `AI_DAILY_CAP` env var |
| Requests per minute (default 10; Google allows 15 on the free tier) | `AI_RPM` env var |
| Stories per Gemini call (default 3; 1 turns batching off), token caps | `AI_BATCH_SIZE`, `AI_BATCH_MAX_TOKENS` (30000), `AI_BATCH_SOLO_TOKENS` (12000), `AI_TPM` (200000) |
| Per-feed daily limits | `SOFT_LIMITS` in `lib/ai/budget.ts` |
| When a digest is re-run | `lib/refresh/rules.ts` |
| Comments sent to the model | `MAX_COMMENTS`, `MAX_DEPTH`, `MAX_CHARS` in `lib/ai/select.ts` |
| Model id | `GEMINI_MODEL` env var, or `MODEL` in `lib/ai/gemini.ts` |
| Refresh interval | `cron` in `.github/workflows/refresh.yml` |

Keep the cap within your Gemini quota. Check current free-tier limits for your model in Google AI Studio.

## 10. Email newsletter (optional)
Without these settings the signup form answers "not set up yet" and nothing else changes.
1. Create a [Resend](https://resend.com) account, add your domain and publish the DNS records it shows (DKIM, SPF and MX on a sending subdomain). Add a DMARC TXT record at `_dmarc.<domain>`, starting at `p=none`.
2. In Resend turn open and click tracking off, and create three segments: Daily, Weekly and Test.
3. Create a Cloudflare Turnstile widget for your domain. It is required on Vercel production, where signups are refused without `TURNSTILE_SECRET_KEY`; elsewhere it is optional but recommended.
4. Set the variables in `.env.example` under "Email newsletter" in Vercel Production, and change the sender in `lib/newsletter/config.ts`.
5. Add a Resend webhook for `email.bounced`, `email.complained`, `contact.updated` and `contact.deleted` pointing at `/api/newsletter/webhook`.
6. Schedule `GET /api/newsletter?kind=daily` at 12:00 UTC and `?kind=weekly` on Sundays at 12:00 UTC with header `Authorization: Bearer $NEWSLETTER_SECRET`. `vercel.json` has a backup for both (Hobby crons can run up to an hour late).
7. Before turning the schedule on, point `RESEND_SEGMENT_DAILY` at the Test segment for one run.

## 9. Troubleshooting
| Symptom | Likely cause |
| --- | --- |
| Refresh returns **401** | `REFRESH_SECRET` differs between Vercel and the GitHub secret, or the header is missing. |
| Refresh returns **500** "REFRESH_SECRET must be at least 32 characters" | Use a longer secret (step 4). |
| Refresh returns **500** "GEMINI_API_KEY not set" | Add the key to Vercel Production env and redeploy. |
| Refresh returns **409** | A run is already in progress. It expires after 3 minutes if it crashed. |
| Stories show "Digest queued" for hours | Today's AI budget is used up, or Gemini returned 429. Check `/api/health`. |
| Front page empty | No refresh has run yet. Trigger one manually. |
| `/api/health` says database unavailable | Wrong `DATABASE_URL`, or the migration was not run. |
| Workflow never runs on schedule | Workflows not enabled in the fork, the repository guard not updated, or the 60-day pause. |
