import { NextResponse } from "next/server";
import { newsletterSecret } from "@/lib/newsletter/config";
import { unsubscribe } from "@/lib/newsletter/subscribers";
import { readToken } from "@/lib/newsletter/token";

export const dynamic = "force-dynamic";

/** One-click unsubscribe (RFC 8058): the mail app POSTs to the List-Unsubscribe address. */
export async function POST(req: Request) {
  const secret = newsletterSecret();
  const t = new URL(req.url).searchParams.get("t");
  const tok = secret && t ? readToken(t, secret) : null;
  if (tok?.action !== "unsub") return NextResponse.json({ error: "That link is not valid." }, { status: 400 });
  try {
    await unsubscribe(tok.email);
  } catch (e) {
    console.error("[newsletter] one-click unsubscribe failed", e);
    return NextResponse.json({ error: "Please try again." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}

/** Opening the address in a browser changes nothing: it shows the page with the button. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  return NextResponse.redirect(new URL(`/unsubscribe${url.search}`, url), 303);
}
