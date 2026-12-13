import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { hasMx, normalizeEmail, parseFrequency } from "@/lib/newsletter/validate";
import { honeypotTripped, turnstileOk } from "@/lib/newsletter/guards";
import { makeToken, readToken } from "@/lib/newsletter/token";
import { verifyWebhook } from "@/lib/newsletter/webhook";
import { renderConfirm, renderIssue, renderWelcome, shortDate, subjectFor, weekRange } from "@/lib/newsletter/render";
import { sampleStories } from "@/emails/fixtures";
import type { IssueStory } from "@/lib/newsletter/stories";

const SECRET = "x".repeat(40);
const story = (n: number, over: Partial<IssueStory> = {}): IssueStory => ({
  id: n, title: `Story <${n}>`, domain: "example.com", points: 100 - n, commentCount: n, oneLiner: `One & liner ${n}`,
  keyPoints: ["Point A", "Point B"], split: { title: "Pro", share: 61.6, summary: "They like it." }, ...over,
});

describe("signup validation", () => {
  it("normalizes and rejects emails", () => {
    expect(normalizeEmail("  Reader@Example.COM ")).toBe("reader@example.com");
    for (const bad of ["", "a@b", "a b@c.com", "@x.com", "a@@x.com", "<a>@x.com", 5, null, `${"a".repeat(250)}@x.com`]) expect(normalizeEmail(bad)).toBeNull();
  });
  it("accepts only daily or weekly", () => {
    expect(parseFrequency("daily")).toBe("daily");
    expect(parseFrequency("weekly")).toBe("weekly");
    expect(parseFrequency("hourly")).toBeNull();
  });
  it("MX check: no record fails, resolver trouble passes", async () => {
    expect(await hasMx("a@x.com", async () => [{}])).toBe(true);
    expect(await hasMx("a@x.com", async () => [])).toBe(false);
    expect(await hasMx("a@x.com", async () => { throw Object.assign(new Error(), { code: "ENOTFOUND" }); })).toBe(false);
    expect(await hasMx("a@x.com", async () => { throw Object.assign(new Error(), { code: "ESERVFAIL" }); })).toBe(true);
  });
});

describe("guards", () => {
  it("honeypot trips on any text", () => {
    expect(honeypotTripped("http://spam")).toBe(true);
    expect(honeypotTripped("")).toBe(false);
    expect(honeypotTripped(null)).toBe(false);
  });
  it("turnstile: off without a secret, strict with one", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    expect(await turnstileOk(undefined, null)).toBe(true);
    process.env.TURNSTILE_SECRET_KEY = "s";
    try {
      expect(await turnstileOk(undefined, null)).toBe(false);
      const ok = (async () => new Response(JSON.stringify({ success: true }))) as unknown as typeof fetch;
      const no = (async () => new Response(JSON.stringify({ success: false }))) as unknown as typeof fetch;
      expect(await turnstileOk("tok", "1.2.3.4", ok)).toBe(true);
      expect(await turnstileOk("tok", null, no)).toBe(false);
    } finally { delete process.env.TURNSTILE_SECRET_KEY; }
  });
  it("confirm links expire; links without a lifetime do not", () => {
    const s = "s".repeat(40);
    expect(readToken(makeToken("a@b.com", "resub", s, "daily", -1), s)).toBeNull();
    expect(readToken(makeToken("a@b.com", "resub", s, "daily", 60_000), s)).toMatchObject({ freq: "daily" });
  });
  it("turnstile: a missing secret fails closed on Vercel production", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    process.env.VERCEL_ENV = "production";
    try { expect(await turnstileOk("tok", null)).toBe(false); }
    finally { delete process.env.VERCEL_ENV; }
  });
});

describe("signed tokens", () => {
  it("round-trips and rejects tampering", () => {
    const t = makeToken("a@b.com", "switch", SECRET, "weekly");
    expect(readToken(t, SECRET)).toEqual({ email: "a@b.com", action: "switch", freq: "weekly" });
    expect(readToken(t, "y".repeat(40))).toBeNull();
    const [p, s] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ e: "evil@b.com", a: "unsub" })).toString("base64url");
    expect(readToken(`${forged}.${s}`, SECRET)).toBeNull();
    expect(readToken(`${p}.x`, SECRET)).toBeNull();
    expect(readToken("junk", SECRET)).toBeNull();
  });
});

describe("webhook signature", () => {
  const key = Buffer.from("super secret key bytes");
  const secret = `whsec_${key.toString("base64")}`;
  const body = '{"type":"email.bounced"}';
  const sign = (id: string, ts: string) => `v1,${createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64")}`;
  const now = 1_800_000_000_000, ts = String(now / 1000);
  it("accepts a good signature, also among several", () => {
    expect(verifyWebhook(body, { id: "m1", timestamp: ts, signature: sign("m1", ts) }, secret, now)).toBe(true);
    expect(verifyWebhook(body, { id: "m1", timestamp: ts, signature: `v1,AAAA ${sign("m1", ts)}` }, secret, now)).toBe(true);
  });
  it("rejects bad signatures, changed bodies and old timestamps", () => {
    expect(verifyWebhook(body, { id: "m1", timestamp: ts, signature: "v1,AAAA" }, secret, now)).toBe(false);
    expect(verifyWebhook(`${body} `, { id: "m1", timestamp: ts, signature: sign("m1", ts) }, secret, now)).toBe(false);
    expect(verifyWebhook(body, { id: "m1", timestamp: ts, signature: sign("m1", ts) }, secret, now + 10 * 60_000)).toBe(false);
    expect(verifyWebhook(body, { id: null, timestamp: ts, signature: sign("m1", ts) }, secret, now)).toBe(false);
  });
});

describe("issue rendering", () => {
  it("formats dates and subjects", () => {
    expect(shortDate("2026-12-14")).toBe("14 Dec");
    expect(weekRange("2026-12-20")).toBe("14–20 Dec");
    expect(weekRange("2027-01-03")).toBe("28 Dec–3 Jan");
    expect(subjectFor("daily", "2026-12-14", "Hello")).toBe("HN Digest, 14 Dec: Hello");
    expect(subjectFor("weekly", "2026-12-20", "Hello")).toBe("HN Digest weekly, 14–20 Dec: Hello");
    expect(subjectFor("daily", "2026-12-14", "x".repeat(200)).length).toBeLessThan(100);
  });
  it("escapes HTML, has a text part, unsubscribe and no tracking pixel", async () => {
    const { html, text } = await renderIssue("daily", "2026-12-14", [story(1), story(2)], { site: "https://hndigest.app", switchUrl: "https://hndigest.app/subscribe?switch=weekly" });
    expect(html).toContain("Story &lt;1&gt;");
    expect(html).not.toContain("Story <1>");
    expect(html).toContain("One &amp; liner 1");
    expect(html).toContain("{{{RESEND_UNSUBSCRIBE_URL}}}");
    expect(html).toContain("https://hndigest.app/s/1");
    expect(html).toContain("news.ycombinator.com/item?id=2");
    expect(html).toContain("(62%)");
    expect(html).not.toMatch(/<img/i);
    expect(text).toContain("1. Story <1>");
    expect(text).toContain("Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}");
    expect(text).toContain("Switch to weekly");
  });
  it("has a preheader, bold key-point leads, a web link and stays well under Gmail's clip size", async () => {
    const links = { site: "https://hndigest.app", switchUrl: "https://hndigest.app/subscribe?switch=daily" };
    const { html } = await renderIssue("weekly", "2026-12-20", sampleStories, links);
    expect(html).toContain("Also: Why our build got four times faster");
    expect(html).toMatch(/<strong>Setup is small\.<\/strong>/);
    expect(html).toContain("Migration took an afternoon."); // older digests stored plain strings
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain("https://hndigest.app/weekly/2026-12-20");
    expect(html).toContain("Also this week");
    expect(Buffer.byteLength(html)).toBeLessThan(80 * 1024);
  });
  it("welcome shows sample stories and both links; confirm carries its link", async () => {
    const links = { site: "https://hndigest.app", switchUrl: "https://hndigest.app/sw", unsubUrl: "https://hndigest.app/un" };
    const w = await renderWelcome("daily", "tomorrow", links, sampleStories.slice(0, 2));
    for (const part of [w.html, w.text]) for (const s of ["tomorrow", links.switchUrl, links.unsubUrl, "/s/1000"]) expect(part).toContain(s);
    const c = await renderConfirm("resub", "weekly", "https://hndigest.app/subscribe/confirm?t=abc");
    expect(c.html).toContain("https://hndigest.app/subscribe/confirm?t=abc");
    expect(c.text).toContain("7 days");
  });
});
