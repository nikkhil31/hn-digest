import { NextResponse } from "next/server";
import { isAuthorized, MIN_SECRET_LENGTH, secretTooShort } from "@/lib/auth";
import { fetchArticle } from "@/lib/article/extract";
import { geminiGenerate, makeBatchDigest, makeDigest, MODEL } from "@/lib/ai/gemini";
import { selectComments } from "@/lib/ai/select";
import { CALL_GAP_MS, tokenGapMs } from "@/lib/ai/budget";
import { estimateTokens } from "@/lib/ai/batch";
import { domainOf } from "@/lib/hn/firebase";
import * as q from "@/lib/db/queries";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// TODO: remove after the batching quality check (docs/rate-limit-plan.md 3.8). Temporary, not part of the product.
/**
 * Quality check for batching (docs/rate-limit-plan.md 3.8). Digests already-stored stories with Gemini, either one per
 * call (mode=single, up to 3 ids) or all in one call (mode=batch, up to 4 ids), and returns the digests as JSON.
 * Saves nothing. Protected by the refresh secret. Example: /api/admin/batch-check?mode=batch&ids=1,2,3,4
 */
export async function GET(req: Request) {
  const secrets = [process.env.REFRESH_SECRET, process.env.CRON_SECRET].filter((x): x is string => !!x);
  const matched = secrets.find((x) => isAuthorized(req.headers.get("authorization"), x));
  if (!matched) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (secretTooShort(matched)) return NextResponse.json({ error: `secret must be at least ${MIN_SECRET_LENGTH} characters` }, { status: 500 });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "GEMINI_API_KEY not set" }, { status: 500 });

  const url = new URL(req.url);
  const mode = url.searchParams.get("mode");
  const ids = (url.searchParams.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if ((mode !== "single" && mode !== "batch") || ids.length === 0 || ids.length > (mode === "single" ? 3 : 4)) {
    return NextResponse.json({ error: "mode=single (1-3 ids) or mode=batch (1-4 ids), ids=comma,separated" }, { status: 400 });
  }

  if (await q.exhaustedUntil(new Date())) return NextResponse.json({ error: "Gemini daily quota is used up until the next Pacific midnight" }, { status: 429 });

  const pages = await Promise.all(ids.map((id) => q.storyPage(id)));
  const inputs = await Promise.all(pages.map(async (p, i) => {
    if (!p) throw new Error(`story ${ids[i]} not in the database`);
    const article = await fetchArticle(p.story.url);
    const comments = selectComments(p.comments.map((c) => ({ hnId: c.hnId, parentId: c.parentId, depth: c.depth, text: c.text, author: c.author, dead: c.dead })));
    const articleText = article.ok ? article.text : null;
    return { id: p.story.hnId, title: p.story.title, domain: domainOf(p.story.url ?? undefined), articleText, comments, commentCount: p.story.commentCount };
  }));

  const generate = geminiGenerate(key);
  const started = Date.now();
  // same shared spacing as the refresh, so this cannot push the free tier over its per-minute limit
  const space = async (tokens: number) => {
    const slot = await q.reserveCallSlot(new Date(), Math.max(CALL_GAP_MS, tokenGapMs(tokens)));
    const wait = slot.getTime() - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  };
  const out: Record<string, unknown>[] = [];
  let calls = 0;
  if (mode === "single") {
    for (const input of inputs) {
      await space(estimateTokens(input.articleText, input.comments)); calls++;
      const r = await makeDigest(input, generate);
      out.push({ id: input.id, title: input.title, tokensIn: r.tokensIn, tokensOut: r.tokensOut, digest: r.digest });
    }
  } else {
    await space(inputs.reduce((n, i) => n + estimateTokens(i.articleText, i.comments), 0)); calls++;
    const r = await makeBatchDigest(inputs, generate);
    for (const input of inputs) {
      const x = r.results.get(input.id)!;
      out.push({ id: input.id, title: input.title, ...(x.ok ? { digest: x.digest } : { error: x.error }) });
    }
    out.push({ batchTokensIn: r.tokensIn, batchTokensOut: r.tokensOut });
  }
  return NextResponse.json({ mode, model: MODEL, calls, ms: Date.now() - started, results: out });
}
