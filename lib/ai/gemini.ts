import { GoogleGenAI } from "@google/genai";
import { parseDigest, parseBatch, cleanDigest, DIGEST_JSON_SCHEMA, BATCH_JSON_SCHEMA, type CleanDigest } from "./schema";
import { SYSTEM_PROMPT, BATCH_SYSTEM_PROMPT, buildUserPrompt, buildBatchPrompt } from "./prompt";
import { namesOtherStory } from "./batch";
import type { SelComment } from "./select";

// "gemini-flash-lite-latest" returned 404 on the live API. Override with GEMINI_MODEL without a code change.
export const MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

export const CALL_TIMEOUT_MS = 20_000;
/** A batch writes ~4 digests, so it gets longer than a single story. */
export const BATCH_CALL_TIMEOUT_MS = 40_000;

/**
 * Gemini said 429. `kind` tells a per-minute limit (clears in seconds, wait and go on) from a per-day limit
 * (clears at midnight Pacific, stop for the day). `unknown` is handled like per-minute.
 */
export class RateLimitError extends Error {
  constructor(message: string, readonly kind: "minute" | "day" | "unknown" = "unknown", readonly retryDelayMs: number | null = null) {
    super(message);
  }
}
/** Gemini is overloaded (503/UNAVAILABLE). Not the story's fault, so it must not burn a retry. */
export class TransientAIError extends Error {}

/** Read the quota name and retry delay out of the JSON error body that @google/genai puts in `message`. */
export function parseRateLimit(message: string): RateLimitError {
  let kind: RateLimitError["kind"] = "unknown";
  let retryDelayMs: number | null = null;
  try {
    const body = JSON.parse(message.slice(message.indexOf("{")));
    const details: Record<string, unknown>[] = body?.error?.details ?? [];
    const ids = details.flatMap((d) => (Array.isArray(d.violations) ? d.violations : []))
      .map((v: { quotaId?: string }) => v.quotaId ?? "").join(" ");
    if (/PerDay/i.test(ids)) kind = "day";
    else if (/PerMinute/i.test(ids)) kind = "minute";
    const retry = details.find((d) => typeof d.retryDelay === "string")?.retryDelay as string | undefined;
    const m = retry?.match(/^(\d+(?:\.\d+)?)s$/);
    if (m) retryDelayMs = Math.ceil(Number(m[1]) * 1000);
  } catch { /* not JSON: leave unknown */ }
  return new RateLimitError(message, kind, retryDelayMs);
}

export type DigestInput = {
  title: string; domain: string | null; articleText: string | null; comments: SelComment[]; commentCount: number;
};
export type DigestOutput = { digest: CleanDigest; tokensIn: number; tokensOut: number; calls: number };

/** Minimal surface so tests can inject a fake. */
export type GenerateOptions = { timeoutMs?: number; schema?: object };
export type Generate = (system: string, user: string, signal?: AbortSignal, opts?: GenerateOptions) => Promise<{ text: string; tokensIn: number; tokensOut: number }>;

export function geminiGenerate(apiKey: string): Generate {
  const ai = new GoogleGenAI({ apiKey });
  return async (system, user, signal, gopts) => {
    const timeoutMs = gopts?.timeoutMs ?? CALL_TIMEOUT_MS;
    try {
      const res = await ai.models.generateContent({
        model: MODEL,
        contents: user,
        config: { systemInstruction: system, responseMimeType: "application/json", responseJsonSchema: gopts?.schema ?? DIGEST_JSON_SCHEMA, temperature: 0.3,
          // keep one story well inside the 60s function limit; a timed-out call still counts against the budget.
          // `signal` is the story's own controller, so a story that timed out cancels its call.
          abortSignal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
        },
      });
      return {
        text: res.text ?? "",
        tokensIn: res.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: res.usageMetadata?.candidatesTokenCount ?? 0,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg) || (e as { status?: number }).status === 429) throw parseRateLimit(msg);
      const status = (e as { status?: number }).status;
      const name = (e as { name?: string }).name;
      if (/\b50[0-4]\b|UNAVAILABLE|high demand/i.test(msg) || (status !== undefined && status >= 500 && status <= 504)) throw new TransientAIError(msg);
      if (name === "TimeoutError" || name === "AbortError") throw new Error(`gemini call ${signal?.aborted ? "cancelled" : "timed out"}`);
      throw e;
    }
  };
}

export type DigestOptions = {
  /** Called before every model call (attempt 0, 1). Return false to skip it, e.g. when the daily budget is spent. */
  beforeCall?: (attempt: number) => boolean | Promise<boolean>;
  /** Cancels the in-flight call and stops further attempts (the story timed out). */
  signal?: AbortSignal;
};

/** One call, one retry on bad or suspicious output. 429 throws RateLimitError so the run can stop. */
export async function makeDigest(input: DigestInput, generate: Generate, opts: DigestOptions = {}): Promise<DigestOutput> {
  const validIds = new Set(input.comments.map((c) => c.hnId));
  let tokensIn = 0, tokensOut = 0, calls = 0, lastErr = "bad output";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (opts.signal?.aborted) throw new Error("digest cancelled");
    if (opts.beforeCall && !(await opts.beforeCall(attempt))) { lastErr = `${lastErr}; retry skipped (budget)`; break; }
    const r = await generate(SYSTEM_PROMPT, buildUserPrompt(input), opts.signal); // fresh nonce each attempt
    calls++; tokensIn += r.tokensIn; tokensOut += r.tokensOut;
    try {
      const parsed = parseDigest(r.text);
      return { digest: cleanDigest(parsed, validIds, !!input.articleText), tokensIn, tokensOut, calls };
    } catch (e) {
      lastErr = e instanceof Error ? e.message : "bad output";
    }
  }
  throw new Error(`digest invalid after retry: ${lastErr.slice(0, 200)}`);
}

export type BatchStoryInput = DigestInput & { id: number };
export type BatchOutput = {
  /** One entry per story. A failed entry should be retried alone with makeDigest. */
  results: Map<number, { ok: true; digest: CleanDigest } | { ok: false; error: string }>;
  tokensIn: number; tokensOut: number;
};

/**
 * One call for several stories. No retry here: a call-level failure (429, 503, timeout) throws and leaves every
 * story untouched; a story whose item is missing or invalid is reported as failed so the caller can redo it alone.
 */
export async function makeBatchDigest(stories: BatchStoryInput[], generate: Generate, opts: { signal?: AbortSignal } = {}): Promise<BatchOutput> {
  if (opts.signal?.aborted) throw new Error("digest cancelled");
  const r = await generate(BATCH_SYSTEM_PROMPT, buildBatchPrompt(stories), opts.signal, { timeoutMs: BATCH_CALL_TIMEOUT_MS, schema: BATCH_JSON_SCHEMA });
  const parsed = parseBatch(r.text, stories.map((s) => s.id));
  const results: BatchOutput["results"] = new Map();
  for (const st of stories) {
    const p = parsed.get(st.id)!;
    if (!p.ok) { results.set(st.id, p); continue; }
    const own = new Set(st.comments.map((c) => c.hnId));
    // a citation of a comment that belongs to another story in the batch means the digests got mixed up
    const foreign = new Set(stories.filter((o) => o.id !== st.id).flatMap((o) => o.comments.map((c) => c.hnId)));
    if (p.digest.camps.some((c) => c.cited_comment_ids.some((id) => foreign.has(id) && !own.has(id)))) {
      results.set(st.id, { ok: false, error: "digest cites a comment from another story in the batch" });
      continue;
    }
    const digest = cleanDigest(p.digest, own, !!st.articleText);
    const other = namesOtherStory(digest.oneLiner, st.title, stories.filter((o) => o.id !== st.id).map((o) => o.title));
    results.set(st.id, other ? { ok: false, error: `digest names another story in the batch ("${other.slice(0, 60)}")` } : { ok: true, digest });
  }
  return { results, tokensIn: r.tokensIn, tokensOut: r.tokensOut };
}
