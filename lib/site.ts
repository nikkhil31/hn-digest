export const SITE_NAME = "HN Digest";
export const SITE_DESCRIPTION = "Hacker News stories with an AI digest of the article and where the comments split.";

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
