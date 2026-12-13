import { GoogleGenAI } from "@google/genai";
import { parseDigest, cleanDigest, DIGEST_JSON_SCHEMA, type CleanDigest } from "./schema";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt";
import type { SelComment } from "./select";

// "gemini-flash-lite-latest" returned 404 on the live API. Override with GEMINI_MODEL without a code change.
export const MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

export const CALL_TIMEOUT_MS = 20_000;

export class RateLimitError extends Error {}
/** Gemini is overloaded or slow (5xx, UNAVAILABLE, our call timeout). Not the story's fault, so it must not burn a retry. */
export class TransientAIError extends Error {}

export type DigestInput = {
  title: string; domain: string | null; articleText: string | null; comments: SelComment[]; commentCount: number;
};
export type DigestOutput = { digest: CleanDigest; tokensIn: number; tokensOut: number; calls: number };

/** Minimal surface so tests can inject a fake. */
export type Generate = (system: string, user: string) => Promise<{ text: string; tokensIn: number; tokensOut: number }>;

export function geminiGenerate(apiKey: string): Generate {
  const ai = new GoogleGenAI({ apiKey });
  return async (system, user) => {
    try {
      const res = await ai.models.generateContent({
        model: MODEL,
        contents: user,
        config: { systemInstruction: system, responseMimeType: "application/json", responseJsonSchema: DIGEST_JSON_SCHEMA, temperature: 0.3,
          // keep one story well inside the 60s function limit; a timed-out call still counts against the budget
          abortSignal: AbortSignal.timeout(CALL_TIMEOUT_MS),
        },
      });
      return {
        text: res.text ?? "",
        tokensIn: res.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: res.usageMetadata?.candidatesTokenCount ?? 0,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg) || (e as { status?: number }).status === 429) throw new RateLimitError(msg);
      const status = (e as { status?: number }).status;
      const name = (e as { name?: string }).name;
      if (/\b50[0-4]\b|UNAVAILABLE|high demand/i.test(msg) || (status !== undefined && status >= 500 && status <= 504) || name === "TimeoutError" || name === "AbortError") throw new TransientAIError(msg);
      throw e;
    }
  };
}

export type DigestOptions = {
  /** Called before every model call (attempt 0, 1). Return false to skip it, e.g. when the daily budget is spent. */
  beforeCall?: (attempt: number) => boolean | Promise<boolean>;
};

/** One call, one retry on bad or suspicious output. 429 throws RateLimitError so the run can stop. */
export async function makeDigest(input: DigestInput, generate: Generate, opts: DigestOptions = {}): Promise<DigestOutput> {
  const validIds = new Set(input.comments.map((c) => c.hnId));
  let tokensIn = 0, tokensOut = 0, calls = 0, lastErr = "bad output";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (opts.beforeCall && !(await opts.beforeCall(attempt))) { lastErr = `${lastErr}; retry skipped (budget)`; break; }
    const r = await generate(SYSTEM_PROMPT, buildUserPrompt(input)); // fresh nonce each attempt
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
