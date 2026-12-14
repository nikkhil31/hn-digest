# Share a story: plan

Status: 2026-12-14. Intent, spec and plan in one short page, because the feature is small.

## Intent
A reader who finds a digest useful can send it to someone in two taps, and what the recipient sees (link preview, search result) looks right and points back to the canonical story page.

## Spec
**Where:** a Share button just under the stats strip of the story page (`/s/[id]`). Not on list rows: the list is already dense and the story page is the shareable unit.

**Behaviour**
- Where the browser supports `navigator.share` (most phones), the button opens the native share sheet with title, one-liner and canonical URL.
- Elsewhere it opens a small menu: Copy link, X, LinkedIn, WhatsApp, Reddit, Email. Copy shows "Copied" and announces it to screen readers. Esc and outside click close the menu; focus returns to the button.
- Every target gets the canonical URL `https://hndigest.app/s/<id>` with no tracking parameters. Share text is the story title (X, Reddit, email subject) plus the AI one-liner where the target has room (WhatsApp, email body).
- Only shown when the story has a digest; undigested stories are `noindex` and not worth sharing.
- Light and dark use existing tokens (`--line`, `--surface`, `--ink`); menu items are at least 44px high on touch; the control needs JS; the menu targets are real anchors and the email target is a plain `mailto:` link.

**SEO for shared links** (most of it exists from the SEO PR; this adds the gaps)
- Already in place: canonical URL, Open Graph and Twitter `summary_large_image` tags, per-story generated OG image (`/s/[id]/opengraph-image`), Article JSON-LD, sitemap coverage, noindex for undigested stories.
- Added: `article:published_time` / `modified_time` and `og:locale` on story pages; share links carry no query string so there are no duplicate URLs to canonicalise.
- Sharing links use `rel="noopener noreferrer"` and open in a new tab.
- Not done: `twitter:site` (needs an account handle), hreflang (single language).

## Plan
1. `lib/share.ts`: pure `shareTargets({url,title,text})` building the target URLs. Unit tests.
2. `components/ShareButton.tsx`: client component using the helper.
3. Wire into the story page; CSS in `app/globals.css`.
4. Metadata additions in `generateMetadata`.
5. Update README/docs only if needed. Run lint, typecheck, tests, build.
6. PR, Opus review, merge if clean.
