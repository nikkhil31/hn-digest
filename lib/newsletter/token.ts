import { createHmac, timingSafeEqual } from "node:crypto";
import type { Frequency } from "@/lib/db/schema";

export type TokenAction = "switch" | "unsub" | "resub";

function sign(payload: string, secret: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** Signed link token: no login needed, and it only works for one address and one action. */
export function makeToken(email: string, action: TokenAction, secret: string, freq?: Frequency, ttlMs?: number): string {
  const x = ttlMs === undefined ? undefined : Date.now() + ttlMs; // unsubscribe links never get one
  const payload = Buffer.from(JSON.stringify({ e: email, a: action, f: freq, x })).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function readToken(token: string, secret: string): { email: string; action: TokenAction; freq?: Frequency } | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const want = Buffer.from(sign(payload, secret)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const j = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof j.e !== "string" || !["switch", "unsub", "resub"].includes(j.a)) return null;
    if (typeof j.x === "number" && j.x < Date.now()) return null;
    return { email: j.e, action: j.a, freq: j.f === "daily" || j.f === "weekly" ? j.f : undefined };
  } catch { return null; }
}
