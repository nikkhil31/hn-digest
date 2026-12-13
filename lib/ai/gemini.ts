import { GoogleGenAI } from "@google/genai";
import { parseDigest, cleanDigest, DIGEST_JSON_SCHEMA, type CleanDigest } from "./schema";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt";
import type { SelComment } from "./select";

// "gemini-flash-lite-latest" returned 404 on the live API. Override with GEMINI_MODEL without a code change.
export const MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

export const CALL_TIMEOUT_MS = 20_000;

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
export type Generate = (system: string, user: string, signal?: AbortSignal) => Promise<{ text: string; tokensIn: number; tokensOut: number }>;

export function geminiGenerate(apiKey: string): Generate {
  const ai = new GoogleGenAI({ apiKey });
  return async (system, user, signal) => {
    try {
      const res = await ai.models.generateContent({
        model: MODEL,
        contents: user,
        config: { systemInstruction: system, responseMimeType: "application/json", responseJsonSchema: DIGEST_JSON_SCHEMA, temperature: 0.3,
          // keep one story well inside the 60s function limit; a timed-out call still counts against the budget.
          // `signal` is the story's own controller, so a story that timed out cancels its call.
          abortSignal: signal ? AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]) : AbortSignal.timeout(CALL_TIMEOUT_MS),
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
