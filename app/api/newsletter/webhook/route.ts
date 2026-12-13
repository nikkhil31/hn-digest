import { NextResponse } from "next/server";
import { applyWebhook } from "@/lib/newsletter/subscribers";
import { verifyWebhook } from "@/lib/newsletter/webhook";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "webhook not configured" }, { status: 503 });
  const body = await req.text();
  const ok = verifyWebhook(body, {
    id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature"),
  }, secret);
  if (!ok) return NextResponse.json({ error: "bad signature" }, { status: 401 });
  try {
    const changed = await applyWebhook(JSON.parse(body));
    return NextResponse.json({ ok: true, changed });
  } catch (e) {
    console.error("[newsletter] webhook failed", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
