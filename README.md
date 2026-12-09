# HN Digest

A public site that lists Hacker News stories, each with an AI-written digest. Right now this repo holds the **design work only**; there is no application code yet.

## The idea
- A ranked front page that mirrors HN order, with a one-line digest on every row.
- Each story page has a summary of the article, the **camps** the comment thread splits into (with share of the discussion and a jump to the cited comment), a few "A says / B says" disagreements, and the **full comment tree** with camp tags.
- A newsletter (daily or weekly) comes later.
- A cron job refreshes the data. The refresh interval is undecided; the plan guesses 15 minutes.
- Search, tags and saving are deferred.

## Design decisions
- Follows the visitor's system light/dark setting.
- AI-written content is always clearly labelled, with a provenance line.
- Palette "Mint Paper": indigo is used only for AI-written content; primary buttons are ink.
- Type: Inter Tight for titles, Inter for text, JetBrains Mono for figures and metadata.
- Honest states: "digest queued" and "no comments yet" instead of fake text.

The [Threadwise](https://threadwise-six.vercel.app) site was only a reference for structure (dense ranked list, camps, thread shape). HN Digest has its own identity and also summarises the article.

## Layout
| Path | What it is |
| --- | --- |
| `design/current/` | Approved design: canvas artboard sources, `tokens.css`, palette contrast check. See its README. Sample data only. |
| `design/archive/plex-prototype/` | Previous clickable prototype (IBM Plex Sans, open `index.html`). |
| `design/archive/redesign/` | Earlier redesign (AI-native, Space Grotesk and DM Sans). |
| `design/archive/first-prototype/` | First prototype, rejected as not attractive enough. Includes the newsletter, unsubscribe and email designs. |
| `docs/plan.md` | Plan: what to borrow, what to do differently, and the build plan. |

## Status
Design only. Next step is to decide the refresh interval and stack, then build.
