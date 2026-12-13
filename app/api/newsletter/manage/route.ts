import { NextResponse } from "next/server";
import { newsletterSecret } from "@/lib/newsletter/config";
import { resubscribe, switchFrequency, unsubscribe } from "@/lib/newsletter/subscribers";
import { makeToken, readToken } from "@/lib/newsletter/token";

export const dynamic = "force-dynamic";

/** Acts on a signed link after the reader presses the button on the page (a POST, so mail scanners that open links change nothing). */
export async function POST(req: Request) {
  const secret = newsletterSecret();
  const form = await req.formData().catch(() => null);
  const t = form?.get("t");
  const back = (path: string) => NextResponse.redirect(new URL(path, req.url), 303);
  if (!secret || typeof t !== "string") return back("/unsubscribe?error=1");
  const tok = readToken(t, secret);
  if (!tok) return back("/unsubscribe?error=1");
  try {
    if (tok.action === "unsub") {
      if (!(await unsubscribe(tok.email))) return back("/unsubscribe?error=1");
      return back(`/unsubscribe?done=1&undo=${encodeURIComponent(makeToken(tok.email, "resub", secret))}`);
    }
    if (tok.action === "resub") {
      if (!(await resubscribe(tok.email, tok.freq))) return back("/unsubscribe?error=1");
      return back("/unsubscribe?back=1");
    }
    if (!tok.freq || !(await switchFrequency(tok.email, tok.freq))) return back("/subscribe/switch?error=1");
    return back(`/subscribe/switch?done=${tok.freq}`);
  } catch (e) {
    console.error("[newsletter] manage failed", e);
    return back(tok.action === "switch" ? "/subscribe/switch?error=1" : "/unsubscribe?error=1");
  }
}
