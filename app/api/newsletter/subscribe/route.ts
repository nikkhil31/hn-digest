import { NextResponse } from "next/server";
import { newsletterSecret, segmentId } from "@/lib/newsletter/config";
import { clientIp, honeypotTripped, turnstileOk, underRateLimit } from "@/lib/newsletter/guards";
import { firstIssueText, safeTimeZone } from "@/lib/newsletter/schedule";
import { SignupLimitError, subscribe } from "@/lib/newsletter/subscribers";
import { hasMx, normalizeEmail, parseFrequency } from "@/lib/newsletter/validate";

export const dynamic = "force-dynamic";

/** The page's script sends JSON; a form posted without JavaScript is answered with a redirect to a result page. */
export async function POST(req: Request) {
  const json = req.headers.get("content-type")?.includes("application/json") ?? false;
  const fail = (result: "invalid" | "check" | "limit" | "error", error: string, status: number) =>
    json ? NextResponse.json({ error }, { status }) : NextResponse.redirect(new URL(`/subscribe?result=${result}`, req.url), 303);
  const done = (message: string) =>
    json ? NextResponse.json({ ok: true, message }) : NextResponse.redirect(new URL("/subscribe?result=sent", req.url), 303);

  let body: Record<string, unknown>;
  try {
    body = json ? await req.json() : Object.fromEntries(await req.formData());
  } catch { return fail("invalid", "Invalid request.", 400); }
  const freq = parseFrequency(body.frequency);
  const email = normalizeEmail(body.email);
  const tz = safeTimeZone(body.timeZone);
  // The same words whether the address is new, known or a bot's, so the form reveals nothing about who reads us.
  const sent = () => done(`Check your inbox. If this address is new, a welcome mail is on its way and your first issue arrives ${firstIssueText(freq!, tz)}. If it already had a subscription, any change needs the link we email you.`);
  if (honeypotTripped(body.website)) return done("Check your inbox.");
  if (!email || !freq) return fail("invalid", "Please enter a valid email address and pick daily or weekly.", 400);
  if (!newsletterSecret() || !process.env.RESEND_API_KEY || !segmentId("daily") || !segmentId("weekly")) return fail("error", "The newsletter is not set up yet.", 503);
  const ip = clientIp(req);
  if (!(await turnstileOk(body.turnstile ?? body["cf-turnstile-response"], ip))) return fail("check", "The bot check failed. Please try again.", 400);
  if (!(await underRateLimit(ip))) return fail("limit", "Too many signups from your network. Try again later.", 429);
  if (!(await hasMx(email))) return fail("invalid", "That email domain cannot receive mail. Check the spelling.", 400);
  try {
    await subscribe(email, freq, typeof body.source === "string" ? body.source.slice(0, 80) : null, tz);
  } catch (e) {
    if (e instanceof SignupLimitError) return fail("limit", "We have had too many signups today. Please try again tomorrow.", 429);
    console.error("[newsletter] subscribe failed", e);
    return fail("error", "Could not subscribe you right now. Please try again later.", 502);
  }
  return sent();
}
