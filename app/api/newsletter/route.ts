import { NextResponse } from "next/server";
import { isAuthorized, secretTooShort, MIN_SECRET_LENGTH } from "@/lib/auth";
import { newsletterSecret } from "@/lib/newsletter/config";
import { sendIssue } from "@/lib/newsletter/issue";
import { sendBroadcast } from "@/lib/newsletter/resend";
import { revalidatePath } from "next/cache";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

async function handle(req: Request) {
  // NEWSLETTER_SECRET (cron-job.org) or CRON_SECRET (Vercel's own cron sends this one); either works
  const header = req.headers.get("authorization");
  const secret = [newsletterSecret(), process.env.CRON_SECRET].find((x) => isAuthorized(header, x));
  if (!secret) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (secretTooShort(secret)) return NextResponse.json({ error: `NEWSLETTER_SECRET must be at least ${MIN_SECRET_LENGTH} characters` }, { status: 500 });
  const kind = new URL(req.url).searchParams.get("kind");
  if (kind !== "daily" && kind !== "weekly") return NextResponse.json({ error: "kind must be daily or weekly" }, { status: 400 });
  // weekly issues go out on Sundays only, so a stray trigger on another day cannot send one
  const now = new Date();
  if (kind === "weekly" && now.getUTCDay() !== 0) return NextResponse.json({ status: "skipped", reason: "weekly issues go out on Sundays" });
  const r = await sendIssue(kind, now, { send: sendBroadcast });
  if (kind === "weekly" && (r.status === "sent" || r.status === "published")) revalidatePath("/weekly", "layout");
  return NextResponse.json(r, { status: r.status === "failed" ? 502 : 200 });
}
export const GET = handle;
export const POST = handle;
