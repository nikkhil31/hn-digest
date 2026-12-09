# Current design

Approved redesign, made on a Claude Design canvas on 2026-12-09. All stories, numbers and comments are **sample data**.

## What is here
| Path | What it is |
| --- | --- |
| `canvas/*.dc.html` | One file per artboard (the source). `canvas/canvas.json` holds the layout and artboard titles. |
| `tokens.css` | Colour, font and dark-mode tokens, ready to use in the app. |
| `palette/` | `contrast.py` and its output `contrast.json`: WCAG ratios for the three candidate palettes in light and dark. |

The `.dc.html` files need the Design canvas runtime (`support.js`), which is not in this repo, so they do not render when opened directly. View them on the canvas: https://claude.ai/artifact/7dcAfz22t22dVoKTc18qju (private to the owner). Treat them as readable reference for markup, copy and states when building the real pages.

## Artboards
- Desktop light: `Main` (front page), `Story` (Ask HN post), `StoryLink` (link post with article summary), `StoryLinkPaywall` (article not readable), `About`, `Newsletter` (subscribe, invalid, check inbox, expired, confirmed, unsubscribed).
- `States`: refresh failed, story left the top 30, loading, 404, huge thread partly read, digest failed.
- Desktop dark: `FrontDark`, `StoryDark`.
- Mobile 390x844: `MobileFront`, `MobileStory`, `MobileThread` (Camps tab), `MobileComments`, plus dark `MobileFrontDark` and `MobileThreadDark`.
- `Tokens`: palettes with measured contrast, type scale, spacing, components.

## Decisions
- **Tabs:** New, Ask, Show, Best and Last 24h are design-only; the first version ships Top (top 30) only.
- **Warning colour:** `--warn` (its own token, not a camp colour) marks stale data and failures on the `States` board.
- **Palette B · Mint Paper.** Near-white and greys with a faint green cast, so indigo is the only violet-blue and marks AI-written content. Primary buttons are ink, not indigo. The other candidates (A Slate Indigo, C Iris Fog) put the chrome too close to indigo.
- **Camps:** four colours (blue, teal, magenta, amber) that differ in lightness as well as hue, and each chip carries a letter A to D.
- **Type:** Inter Tight for titles, Inter for UI and body, JetBrains Mono for metadata.
- **Dark mode** follows the system setting. The dark artboards are generated copies of the light ones: edit the light source, then regenerate the dark one.

## Open assumptions (not yet confirmed)
- Shape tags: Early = under 3 hours old or under 50 comments; Contested = long back-and-forth between camps; Wide & flat = many top-level replies, little depth.
- "No comments yet" until a story has 10 comments.
- Newsletter: double opt-in, daily 07:00 UTC or weekly on Sunday, top 10 stories with digests per email.
- Provenance shows Gemini Flash-Lite (the chosen free model); token counts are illustrative.
- Stories are kept for 7 days (404 copy on `States`).
