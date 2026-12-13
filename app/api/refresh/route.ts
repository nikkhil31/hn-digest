import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { isAuthorized, MIN_SECRET_LENGTH, secretTooShort } from "@/lib/auth";
import { runRefresh } from "@/lib/refresh/run";
import { fetchFeedIds, fetchItem } from "@/lib/hn/firebase";
import { fetchComments } from "@/lib/hn/algolia";
import { fetchArticle } from "@/lib/article/extract";
import { geminiGenerate } from "@/lib/ai/gemini";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

async function handle(req: Request) {
  // REFRESH_SECRET (GitHub Action) or CRON_SECRET (Vercel's own cron sends this one); either works
  const secrets = [process.env.REFRESH_SECRET, process.env.CRON_SECRET].filter((x): x is string => !!x);
  const header = req.headers.get("authorization");
  const matched = secrets.find((x) => isAuthorized(header, x));
  if (!matched) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (secretTooShort(matched)) {
    return NextResponse.json({ error: `REFRESH_SECRET must be at least ${MIN_SECRET_LENGTH} characters` }, { status: 500 });
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "GEMINI_API_KEY not set" }, { status: 500 });
  const summary = await runRefresh({
    fetchFeedIds, fetchItem, fetchComments, fetchArticle,
    generate: geminiGenerate(key), now: () => new Date(),
  });
  if (summary.skipped) return NextResponse.json(summary, { status: 409 });
  for (const p of ["/", "/new", "/best", "/about"]) revalidatePath(p);
  revalidatePath("/s/[id]", "page");
  return NextResponse.json(summary);
}
export const GET = handle;
export const POST = handle;
