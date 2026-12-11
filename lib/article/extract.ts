import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";

export type ArticleResult =
  | { ok: true; title: string | null; text: string }
  | { ok: false; reason: string };

const MAX_BYTES = 1_500_000;
const MAX_CHARS = 12_000;

/** Reject hosts that point at private networks (SSRF guard). */
export function isSafeUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return false;
  }
  if (h.startsWith("[")) return false; // no IPv6 literals
  return true;
}

export function extractFromHtml(html: string, url: string): ArticleResult {
  const { document } = parseHTML(html);
  const article = new Readability(document as unknown as Document, { charThreshold: 300 }).parse();
  const text = article?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  if (text.length < 300) return { ok: false, reason: "no readable text" };
  void url;
  return { ok: true, title: article?.title ?? null, text: text.slice(0, MAX_CHARS) };
}

export async function fetchArticle(url: string | null | undefined): Promise<ArticleResult> {
  if (!url) return { ok: false, reason: "no url" };
  if (!isSafeUrl(url)) return { ok: false, reason: "unsafe url" };
  if (/\.pdf($|\?)/i.test(url)) return { ok: false, reason: "pdf" };
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { "user-agent": "HNDigestBot/1.0 (+article summary)", accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
    });
    if (!res.ok) return { ok: false, reason: `http ${res.status}` };
    const type = res.headers.get("content-type") ?? "";
    if (!/html|xml/i.test(type)) return { ok: false, reason: `content-type ${type || "unknown"}` };
    const reader = res.body?.getReader();
    if (!reader) return { ok: false, reason: "no body" };
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) { await reader.cancel(); break; }
      chunks.push(value);
    }
    const html = Buffer.concat(chunks).toString("utf8");
    return extractFromHtml(html, url);
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "fetch failed" };
  }
}
