import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";

import { USER_AGENT } from "../http";

export type ArticleResult =
  | { ok: true; title: string | null; text: string }
  | { ok: false; reason: string };

const MAX_BYTES = 1_500_000;
const MAX_CHARS = 12_000;

/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") || /^fe[89ab]/.test(x) || x.startsWith("ff") || x.startsWith("::ffff:");
  }
  return true;
}

/** Reject URLs that are not plain http(s) to a public-looking host (SSRF guard, first pass). */
export function isSafeUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== "80" && u.port !== "443") return false;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (h.startsWith("[")) return false; // no IPv6 literals
  if (isIP(h) && isPrivateIp(h)) return false;
  return true;
}

type Resolver = (host: string) => Promise<string[]>;
const dnsResolve: Resolver = async (host) => (await lookup(host, { all: true })).map((a) => a.address);

/** Second pass: every address the host resolves to must be public. */
export async function resolvesPublic(raw: string, resolve: Resolver = dnsResolve): Promise<boolean> {
  const h = new URL(raw).hostname;
  if (isIP(h)) return !isPrivateIp(h);
  try {
    const ips = await resolve(h);
    return ips.length > 0 && ips.every((ip) => !isPrivateIp(ip));
  } catch { return false; }
}

const MAX_REDIRECTS = 5;

export function extractFromHtml(html: string, url: string): ArticleResult {
  const { document } = parseHTML(html);
  const article = new Readability(document as unknown as Document, { charThreshold: 300 }).parse();
  const text = article?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  if (text.length < 300) return { ok: false, reason: "no readable text" };
  void url;
  return { ok: true, title: article?.title ?? null, text: text.slice(0, MAX_CHARS) };
}

export async function fetchArticle(url: string | null | undefined, resolve: Resolver = dnsResolve): Promise<ArticleResult> {
  if (!url) return { ok: false, reason: "no url" };
  if (/\.pdf($|\?)/i.test(url)) return { ok: false, reason: "pdf" };
  try {
    const signal = AbortSignal.timeout(8000);
    let current = url;
    let res: Response | null = null;
    // follow redirects by hand so every hop gets the same SSRF checks
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isSafeUrl(current) || !(await resolvesPublic(current, resolve))) return { ok: false, reason: "unsafe url" };
      res = await fetch(current, {
        signal,
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml" },
        redirect: "manual",
      });
      const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!loc) break;
      await res.body?.cancel();
      current = new URL(loc, current).toString();
      res = null;
    }
    if (!res) return { ok: false, reason: "too many redirects" };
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
