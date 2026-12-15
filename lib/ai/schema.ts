import type { KeyPoint } from "../db/schema";
import { z } from "zod";
import { sharesFromCounts } from "../camps";

/*
 * Model output is untrusted too: a successful injection shows up here. The schema is lenient about
 * harmless shape problems (too long, too many items, ids as strings, unknown shape tag) so we don't
 * spend a second AI call from the 400/day budget on them, and strict about the things that matter:
 * a non-empty one_liner, integer ids, and no URLs / markup / leaked instructions in what we show.
 */

const URL_RE = /\b(?:https?:\/\/|ftp:\/\/|www\.)\S+/gi;
const EMAIL_RE = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;
const MD_LINK_RE = /!?\[([^\]]*)\]\([^)]*\)/g;
const TAG_RE = /<\/?[a-z][^>]*>/gi;
const INVISIBLE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F​-‏‪-‮⁠-⁤⁦-⁯﻿]/g;

/** Strip links, emails, markup and invisible chars from a model-written string, then trim to `max`. */
export function cleanText(s: string, max: number): string {
  let t = s
    .replace(INVISIBLE, "")
    .replace(MD_LINK_RE, "$1")
    .replace(TAG_RE, "")
    .replace(URL_RE, "")
    .replace(EMAIL_RE, "")
    .replace(/[*_`#>]{2,}/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?)])/g, "$1")
    .replace(/\(\s*\)/g, "")
    .trim();
  if (t.length > max) t = t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
  return t;
}

/** Phrases that only appear if the model echoes our instructions or obeys an injected one. */
const LEAK_PATTERNS = [
  // Kept narrow on purpose: HN often discusses prompt injection itself, so generic phrases like
  // "ignore previous instructions" or "system prompt" are legitimate summary text.
  /security rules/i,
  /untrusted text written by strangers/i,
  /untrusted data block/i,
  /BATCH MODE/,
  /story_id=/i,
  /\bdata-[0-9a-f]{12}\b/i,
];
export function looksLeaked(s: string): boolean {
  return LEAK_PATTERNS.some((re) => re.test(s));
}

const text = (max: number) => z.string().transform((s) => cleanText(s, max));
const optText = (max: number) => z.string().nullish().catch(null).transform((s) => (s == null ? null : cleanText(s, max) || null));
const intId = z.union([z.number(), z.string().regex(/^\s*\d+\s*$/)]).transform(Number).pipe(z.number().int().positive());
/** Drop items that fail `item` instead of failing the whole digest. */
const lenientArray = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z.array(z.unknown()).catch([]).default([]).transform((xs) =>
    xs.flatMap((x) => { const r = item.safeParse(x); return r.success ? [r.data as z.output<T>] : []; }).slice(0, max),
  );

const campSchema = z.object({
  title: text(80).pipe(z.string().min(1)),
  // Legacy: the model used to guess a share. It now lists member comments and we count them, so this is only a fallback.
  share: z.union([z.number(), z.string().regex(/^\s*\d+(\.\d+)?\s*%?\s*$/).transform((s) => parseFloat(s))])
    .pipe(z.number().min(0).max(100)).transform(Math.round).optional().catch(undefined),
  comment_ids: lenientArray(intId, 150),
  summary: text(500).pipe(z.string().min(1)),
  cited_comment_ids: lenientArray(intId, 6).transform((ids) => [...new Set(ids)].slice(0, 3)),
});

const disagreementSchema = z.object({
  topic: text(120).pipe(z.string().min(1)),
  a: text(300).pipe(z.string().min(1)),
  b: text(300).pipe(z.string().min(1)),
});

/**
 * A key point is a bold lead plus one sentence. Digests made before leads existed stored plain strings, and the model
 * may still answer with one, so both shapes are accepted and kept; the UI shows a string as a plain bullet.
 */
const keyPointSchema = z.union([
  z.object({ lead: text(60), text: text(300) }).transform((k): KeyPoint | null =>
    k.lead && k.text ? { lead: k.lead.replace(/[.:;,\s]+$/, ""), text: k.text } : (k.text || k.lead || null)),
  text(300),
]).pipe(z.union([z.string().min(1), z.object({ lead: z.string().min(1), text: z.string().min(1) })]));

/** Text of a key point, for leak checks, feeds and plain-text uses. */
export function keyPointText(k: KeyPoint): string {
  return typeof k === "string" ? k : `${k.lead}: ${k.text}`;
}

/** Labels the model may choose. "Contested" was retired: it described camps, not shape, and the model put it on every thread. */
export const SHAPE_TAGS = ["Early", "Deep", "Wide and flat", "Steady"] as const;

export const digestSchema = z.object({
  one_liner: text(220).pipe(z.string().min(1)),
  article_tldr: optText(900),
  key_points: lenientArray(keyPointSchema, 5),
  camps: lenientArray(campSchema, 4),
  disagreements: lenientArray(disagreementSchema, 3),
  shape_tag: z.enum(SHAPE_TAGS).catch("Steady").default("Steady"),
});
export type RawDigest = z.output<typeof digestSchema>;

/** Same keys, as a JSON Schema for Gemini's structured output (keeps the model on-shape). */
export const DIGEST_JSON_SCHEMA = {
  type: "object",
  properties: {
    one_liner: { type: "string" },
    article_tldr: { type: ["string", "null"] },
    key_points: {
      type: "array", maxItems: 5,
      items: {
        type: "object",
        properties: { lead: { type: "string" }, text: { type: "string" } },
        required: ["lead", "text"],
      },
    },
    camps: {
      type: "array", maxItems: 4,
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          comment_ids: { type: "array", items: { type: "integer" }, maxItems: 150, description: "every comment on this side, not examples" },
          summary: { type: "string" },
          cited_comment_ids: { type: "array", items: { type: "integer" }, maxItems: 3 },
        },
        required: ["title", "comment_ids", "summary", "cited_comment_ids"],
      },
    },
    disagreements: {
      type: "array", maxItems: 3,
      items: {
        type: "object",
        properties: { topic: { type: "string" }, a: { type: "string" }, b: { type: "string" } },
        required: ["topic", "a", "b"],
      },
    },
    shape_tag: { type: "string", enum: [...SHAPE_TAGS] },
  },
  required: ["one_liner", "article_tldr", "key_points", "camps", "disagreements", "shape_tag"],
} as const;

/** Pull the JSON object out of a model reply: tolerates ```json fences and stray prose around it. */
export function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(t); } catch { /* fall through */ }
  const start = t.indexOf("{"), end = t.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("no JSON object in output");
  return JSON.parse(t.slice(start, end + 1));
}

/** Validate one parsed digest object. Throws on anything we should not save. */
export function validateDigestObject(json: unknown): RawDigest {
  if (json === null || typeof json !== "object" || Array.isArray(json)) throw new Error("output is not a JSON object");
  const d = digestSchema.parse(json);
  const all = [d.one_liner, d.article_tldr ?? "", ...d.key_points.map(keyPointText),
    ...d.camps.flatMap((c) => [c.title, c.summary]), ...d.disagreements.flatMap((x) => [x.topic, x.a, x.b])];
  if (all.some(looksLeaked)) throw new Error("output echoes instructions (possible injection)");
  return d;
}

/** Parse + validate a model reply. Throws on anything we should not save (caller may retry). */
export function parseDigest(text: string): RawDigest {
  // check the raw reply too: cleanText would strip a leaked <data-…> tag before we could see it
  if (looksLeaked(text)) throw new Error("output echoes instructions (possible injection)");
  return validateDigestObject(extractJson(text));
}

/** Same digest keys plus the story id the digest belongs to, wrapped in {digests: [...]} for batched calls. */
export const BATCH_JSON_SCHEMA = {
  type: "object",
  properties: {
    digests: {
      type: "array",
      items: {
        type: "object",
        properties: { story_id: { type: "integer" }, ...DIGEST_JSON_SCHEMA.properties },
        required: ["story_id", ...DIGEST_JSON_SCHEMA.required],
      },
    },
  },
  required: ["digests"],
} as const;

export type BatchItemResult = { ok: true; digest: RawDigest } | { ok: false; error: string };

/**
 * Parse a batched reply. Each item is validated alone, so one bad digest does not cost the others.
 * Returns a result for every expected id: missing, duplicate-free, unknown ids are ignored.
 */
export function parseBatch(text: string, expectedIds: number[]): Map<number, BatchItemResult> {
  const out = new Map<number, BatchItemResult>();
  let items: unknown[];
  try {
    const json = extractJson(text);
    const list = (json as { digests?: unknown } | null)?.digests;
    if (!Array.isArray(list)) throw new Error("no digests array");
    items = list;
  } catch (e) {
    for (const id of expectedIds) out.set(id, { ok: false, error: e instanceof Error ? e.message : "bad output" });
    return out;
  }
  const expected = new Set(expectedIds);
  const seen = new Set<number>(), dupes = new Set<number>();
  for (const item of items) {
    const idRaw = (item as { story_id?: unknown } | null)?.story_id;
    const id = Number(idRaw);
    if (!Number.isInteger(id) || !expected.has(id)) continue;
    // an id that appears twice cannot be trusted (a hostile article may have forged the first one): redo that story alone
    if (seen.has(id)) { dupes.add(id); continue; }
    seen.add(id);
    try {
      // leak check on this item's own text, so one story's injected output cannot sink the others
      if (looksLeaked(JSON.stringify(item))) throw new Error("output echoes instructions (possible injection)");
      const { story_id: _ignored, ...rest } = item as Record<string, unknown>;
      void _ignored;
      out.set(id, { ok: true, digest: validateDigestObject(rest) });
    } catch (e) {
      out.set(id, { ok: false, error: e instanceof Error ? e.message : "bad output" });
    }
  }
  for (const id of dupes) out.set(id, { ok: false, error: "duplicate story_id in batch output" });
  for (const id of expectedIds) if (!out.has(id)) out.set(id, { ok: false, error: "missing from batch output" });
  return out;
}

export type CleanDigest = {
  oneLiner: string;
  articleTldr: string | null;
  keyPoints: KeyPoint[];
  camps: { title: string; share: number; summary: string; citedCommentIds: number[]; count?: number }[];
  disagreements: { topic: string; a: string; b: string }[];
  shapeTag: string;
};

/** Validate citations against real comment ids, drop bad ones, renormalise shares to 100. */
export function cleanDigest(raw: RawDigest, validIds: Set<number>, hasArticle = true): CleanDigest {
  // drop camps whose citations are not real comments first, so a discarded camp cannot take members from the others
  const kept = raw.camps
    .map((c) => ({ c, cited: c.cited_comment_ids.filter((id) => validIds.has(id)) }))
    .filter((x) => x.cited.length > 0);
  const viable = kept.length >= 2; // a single "camp" is not a split; save without camps
  const claimed = new Set<number>();
  const camps = (viable ? kept : []).map(({ c, cited }) => {
    // members: the comments the model put in this camp (real ids only, each in one camp) plus its citations
    const members = new Set<number>();
    for (const id of [...cited, ...c.comment_ids]) if (validIds.has(id) && !claimed.has(id)) members.add(id);
    for (const id of members) claimed.add(id);
    return { title: c.title, legacyShare: c.share, listed: c.comment_ids.length > 0, summary: c.summary, citedCommentIds: cited, count: members.size };
  });
  // Shares come from counts of comments, but only when every camp has a member list; one without would be
  // sized by its few citations alone. Otherwise fall back to the model's own percentages (older replies), and with
  // none of those, to zeros, which the page shows as "too few comments to split" rather than an invented split.
  const counted = camps.length > 0 && camps.every((c) => c.listed);
  const shares = counted ? sharesFromCounts(camps.map((c) => c.count)) : legacyShares(camps.map((c) => c.legacyShare));
  const out = camps.map((c, i) => ({
    title: c.title, share: shares[i], summary: c.summary, citedCommentIds: c.citedCommentIds,
    ...(counted ? { count: c.count } : {}),
  }));
  return {
    oneLiner: raw.one_liner,
    // with no article text given, any TL;DR or key points are invented: drop them
    articleTldr: hasArticle ? raw.article_tldr ?? null : null,
    keyPoints: hasArticle ? raw.key_points : [],
    camps: out,
    disagreements: out.length ? raw.disagreements : [],
    shapeTag: raw.shape_tag,
  };
}

/** Normalise model-guessed percentages to sum to 100. All zero (explicitly) splits evenly; none given at all gives zeros. */
function legacyShares(raw: (number | undefined)[]): number[] {
  if (!raw.length) return [];
  if (raw.every((r) => r === undefined)) return raw.map(() => 0);
  const v = raw.map((r) => r ?? 0);
  const total = v.reduce((a, b) => a + b, 0);
  if (total <= 0) { const even = Math.floor(100 / v.length); return v.map((_, i) => (i === 0 ? 100 - even * (v.length - 1) : even)); }
  const s = v.map((r) => Math.round((r / total) * 100));
  s[0] += 100 - s.reduce((a, b) => a + b, 0);
  return s;
}
