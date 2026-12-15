export const SITE_NAME = "HN Digest";
export const SITE_DESCRIPTION = "Hacker News stories with an AI digest of the article and where the comments split.";
/** The homepage title says what the site is, in the words people search for. */
export const HOME_TITLE = "HN Digest: Hacker News stories summarized by AI";
export const REPO_URL = "https://github.com/nikkhil31/hn-digest";

/** Search results cut titles at about this many characters. */
export const TITLE_MAX = 65;
const STORY_SUFFIX = ": summary and HN discussion";

/**
 * Story page <title>. The bare story title is the same as the article's and HN's, so it competes with both;
 * "summary and HN discussion" matches how people search for a thread. The story title is trimmed so the whole fits TITLE_MAX.
 */
export function storyTitle(title: string): string {
  const room = TITLE_MAX - STORY_SUFFIX.length;
  const t = title.trim().replace(/\s+/g, " ");
  return `${t.length <= room ? t : clip(t, room)}${STORY_SUFFIX}`;
}

/** Cut to at most n characters including the ellipsis, at a word boundary when one is close. */
function clip(s: string, n: number): string {
  const cut = s.slice(0, n - 1);
  const space = cut.lastIndexOf(" ");
  const base = space >= n * 0.6 ? cut.slice(0, space) : cut;
  return `${base.replace(/[\s,.;:!?\-\u2013\u2014(]+$/, "")}\u2026`;
}

/** Public base URL, no trailing slash. Production uses https://hndigest.app; NEXT_PUBLIC_SITE_URL overrides it (e.g. self-hosting). */
export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")
    || "https://hndigest.app";
  return raw.replace(/\/+$/, "");
}

export function storyPath(id: number) { return `/s/${id}`; }

/** Escape text for XML. */
export function xml(s: string): string {
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

/** Serialise JSON-LD safely for inline <script> (no "</script>" breakout). */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Only http(s) links are passed on to structured data. */
export function httpUrl(u: string | null | undefined): string | undefined {
  return u && /^https?:\/\//i.test(u) ? u : undefined;
}

/** Feed autodiscovery. Next replaces a layout's `alternates` when a page sets its own, so every page spreads this in. */
export const FEED_TYPES = { "application/atom+xml": "/feed.xml" } as const;
