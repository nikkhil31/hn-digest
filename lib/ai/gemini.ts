import { GoogleGenAI } from "@google/genai";
import { digestSchema, cleanDigest, type CleanDigest } from "./schema";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt";
import type { SelComment } from "./select";

export const MODEL = "gemini-flash-lite-latest";

export class RateLimitError extends Error {}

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
        config: { systemInstruction: system, responseMimeType: "application/json", temperature: 0.3 },
      });
      return {
        text: res.text ?? "",
        tokensIn: res.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: res.usageMetadata?.candidatesTokenCount ?? 0,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg) || (e as { status?: number }).status === 429) throw new RateLimitError(msg);
      throw e;
    }
  };
}

/** One call, one retry on bad JSON. 429 throws RateLimitError so the run can stop. */
export async function makeDigest(input: DigestInput, generate: Generate): Promise<DigestOutput> {
  const user = buildUserPrompt(input);
  const validIds = new Set(input.comments.map((c) => c.hnId));
  let tokensIn = 0, tokensOut = 0, calls = 0, lastErr = "bad output";
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await generate(SYSTEM_PROMPT, user);
    calls++; tokensIn += r.tokensIn; tokensOut += r.tokensOut;
    try {
      const parsed = digestSchema.parse(JSON.parse(r.text));
      return { digest: cleanDigest(parsed, validIds), tokensIn, tokensOut, calls };
    } catch (e) {
      lastErr = e instanceof Error ? e.message : "bad output";
    }
  }
  throw new Error(`digest invalid after retry: ${lastErr.slice(0, 200)}`);
}
