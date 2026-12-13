import type { Feed } from "../hn/firebase";

export type BatchLimits = { maxStories: number; maxTokens: number; soloTokens: number };

function envInt(name: string, fallback: number): number {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Batching limits. AI_BATCH_SIZE=1 turns batching off. Default 3 stories per call: the quality check showed batches of 3
 * match one-story-per-call digests, while batches of 4 were thinner. At most 30K input tokens per call, and a story over
 * ~12K tokens always goes alone.
 */
export function batchLimits(): BatchLimits {
  return {
    maxStories: envInt("AI_BATCH_SIZE", 3),
    maxTokens: envInt("AI_BATCH_MAX_TOKENS", 30_000),
    soloTokens: envInt("AI_BATCH_SOLO_TOKENS", 12_000),
  };
}

/** Rough input size of a story's prompt (about 4 characters per token). */
export function estimateTokens(articleText: string | null, comments: { text: string }[]): number {
  const chars = (articleText?.length ?? 0) + comments.reduce((n, c) => n + c.text.length + 40, 0);
  return Math.ceil(chars / 4) + 400;
}

export type Batchable = { id: number; domain: string | null; tokens: number; feed: Feed };

/**
 * Split stories (already in priority order) into batches. A batch never holds two stories from the same domain,
 * stays under the story and token caps, and an oversized story goes alone. Order is kept as far as those rules allow.
 */
export function planBatches<T extends Batchable>(stories: T[], limits: BatchLimits): T[][] {
  const batches: T[][] = [];
  const rest = [...stories];
  while (rest.length) {
    const first = rest.shift()!;
    const batch = [first];
    if (limits.maxStories > 1 && first.tokens <= limits.soloTokens) {
      let tokens = first.tokens;
      for (let i = 0; i < rest.length && batch.length < limits.maxStories; ) {
        const c = rest[i];
        const dup = c.domain !== null && batch.some((b) => b.domain === c.domain);
        if (c.tokens > limits.soloTokens || dup || tokens + c.tokens > limits.maxTokens) { i++; continue; }
        batch.push(c); tokens += c.tokens; rest.splice(i, 1);
      }
    }
    batches.push(batch);
  }
  return batches;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Cross-contamination check: does this digest's one-liner quote the full title of another story in the batch
 * (and not its own)? Returns that title, or null. Short titles are ignored: they match by accident.
 */
export function namesOtherStory(oneLiner: string, ownTitle: string, otherTitles: string[]): string | null {
  const text = norm(oneLiner), own = norm(ownTitle);
  for (const t of otherTitles) {
    const n = norm(t);
    if (n.length >= 15 && text.includes(n) && !own.includes(n) && !text.includes(own)) return t;
  }
  return null;
}
