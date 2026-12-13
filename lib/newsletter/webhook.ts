import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verify a Resend (Svix) webhook: HMAC-SHA256 over "id.timestamp.body" with the base64 part of the `whsec_` secret.
 * Rejects timestamps more than 5 minutes off, which stops replays.
 */
export function verifyWebhook(body: string, h: { id: string | null; timestamp: string | null; signature: string | null }, secret: string, nowMs = Date.now()): boolean {
  if (!h.id || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const want = createHmac("sha256", key).update(`${h.id}.${h.timestamp}.${body}`).digest();
  return h.signature.split(" ").some((part) => {
    const [v, sig] = part.split(",");
    if (v !== "v1" || !sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === want.length && timingSafeEqual(got, want);
  });
}
