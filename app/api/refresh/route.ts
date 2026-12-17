import { revalidatePath } from "next/cache";
import { after, NextResponse } from "next/server";
import { isAuthorized, MIN_SECRET_LENGTH, secretTooShort } from "@/lib/auth";
import { claimRun, releaseRun, runRefresh } from "@/lib/refresh/run";
import { LIST_PATHS, pathsToRevalidate } from "@/lib/refresh/revalidate";
import { fetchFeedIds, fetchItem } from "@/lib/hn/firebase";
import { fetchComments } from "@/lib/hn/algolia";
import { fetchArticle } from "@/lib/article/extract";
import { geminiGenerate } from "@/lib/ai/gemini";

// Hobby with Fluid compute allows up to 300s. The refresh runs after the 202 response, so callers with short
// timeouts (cron-job.org waits 30s) never hang up on it.
export const maxDuration = 300;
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
  // Claim the one-run lock before answering, so a busy run is a 409 and not a silent 202.
  const runId = await claimRun(new Date());
  if (runId === null) return NextResponse.json({ status: "skipped", error: "another refresh run is in progress" }, { status: 409 });
  after(async () => {
    try {
      // runRefresh closes the run itself; the finally below covers anything thrown before it could
      const summary = await runRefresh({
        fetchFeedIds, fetchItem, fetchComments, fetchArticle,
        generate: geminiGenerate(key), now: () => new Date(),
      }, { runId });
      console.log(`[refresh] finished ok=${summary.ok} stories=${summary.storiesSeen} digests=${summary.digestsMade} changed=${summary.changedIds.length}`);
      for (const p of pathsToRevalidate(summary.changedIds)) revalidatePath(p);
    } catch (e) {
      console.error("[refresh] run failed", e);
      // the run may have saved stories before it failed; the lists at least should show them
      for (const p of LIST_PATHS) revalidatePath(p);
    } finally {
      await releaseRun(runId).catch(() => {});
    }
  });
  return NextResponse.json({ status: "started" }, { status: 202 });
}
export const GET = handle;
export const POST = handle;
