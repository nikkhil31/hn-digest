import { NextResponse } from "next/server";
import { firstIssueText, newsletterSecret, segmentId } from "@/lib/newsletter/config";
import { clientIp, honeypotTripped, turnstileOk, underRateLimit } from "@/lib/newsletter/guards";
import { subscribe } from "@/lib/newsletter/subscribers";
import { hasMx, normalizeEmail, parseFrequency } from "@/lib/newsletter/validate";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const freq = parseFrequency(body.frequency);
  const email = normalizeEmail(body.email);
  // A filled honeypot gets the normal success answer, so bots learn nothing.
  if (honeypotTripped(body.website)) return NextResponse.json({ ok: true, message: "Check your inbox for a welcome mail." });
  if (!email || !freq) return NextResponse.json({ error: "Please enter a valid email address and pick daily or weekly." }, { status: 400 });
  if (!newsletterSecret() || !process.env.RESEND_API_KEY || !segmentId("daily") || !segmentId("weekly")) return NextResponse.json({ error: "The newsletter is not set up yet." }, { status: 503 });
  const ip = clientIp(req);
  if (!(await turnstileOk(body.turnstile, ip))) return NextResponse.json({ error: "The bot check failed. Reload the page and try again." }, { status: 400 });
  if (!(await underRateLimit(ip))) return NextResponse.json({ error: "Too many signups from your network. Try again later." }, { status: 429 });
  if (!(await hasMx(email))) return NextResponse.json({ error: "That email domain cannot receive mail. Check the spelling." }, { status: 400 });
  try {
    await subscribe(email, freq, typeof body.source === "string" ? body.source.slice(0, 80) : null);
  } catch (e) {
    console.error("[newsletter] subscribe failed", e);
    return NextResponse.json({ error: "Could not subscribe you right now. Please try again later." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, message: `Your first issue arrives ${firstIssueText(freq)}.` });
}
