import { createHash } from "node:crypto";
import { and, count, eq, gte, lt } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { signupAttempts } from "@/lib/db/schema";
import { CONFIRM_MAILS_PER_ADDRESS, SIGNUP_LIMIT_PER_HOUR, SIGNUP_MAIL_DAILY_CAP } from "./config";

/** Cloudflare Turnstile check. With no secret it passes in local dev and self-hosting, and fails on Vercel production. */
export async function turnstileOk(token: unknown, ip: string | null, fetcher: typeof fetch = fetch): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return process.env.VERCEL_ENV !== "production";
  if (typeof token !== "string" || !token) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const r = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(8000) });
    return ((await r.json()) as { success?: boolean }).success === true;
  } catch { return false; }
}

/** The honeypot is a hidden field real readers never fill in. */
export function honeypotTripped(v: unknown): boolean {
  return typeof v === "string" && v.trim() !== "";
}

/** IPs are stored only as a salted hash, and only for a day. */
export function hashIp(ip: string): string {
  return createHash("sha256").update(`${process.env.NEWSLETTER_SECRET ?? ""}:${ip}`).digest("hex").slice(0, 32);
}

/** Record this attempt and say whether the IP is still under its hourly limit. */
export async function underRateLimit(ip: string, now = new Date()): Promise<boolean> {
  const h = hashIp(ip);
  const [{ n }] = await db().select({ n: count() }).from(signupAttempts)
    .where(and(eq(signupAttempts.ipHash, h), gte(signupAttempts.at, new Date(now.getTime() - 3_600_000))));
  await db().delete(signupAttempts).where(lt(signupAttempts.at, new Date(now.getTime() - 86_400_000)));
  if (n >= SIGNUP_LIMIT_PER_HOUR) return false;
  await db().insert(signupAttempts).values({ ipHash: h, at: now });
  return true;
}

/**
 * Claim one signup-form mail. "address": this address has had enough today. "global": the day's cap is used up.
 * Reuses signup_attempts with salted hashes of keys that no IP can collide with; underRateLimit prunes old rows.
 */
export async function claimMail(email: string, now = new Date()): Promise<"ok" | "address" | "global"> {
  const since = new Date(now.getTime() - 86_400_000);
  const used = async (h: string) => (await db().select({ n: count() }).from(signupAttempts)
    .where(and(eq(signupAttempts.ipHash, h), gte(signupAttempts.at, since))))[0].n;
  const mine = hashIp(`mail:${email}`), all = hashIp("mail:all");
  if ((await used(mine)) >= CONFIRM_MAILS_PER_ADDRESS) return "address";
  if ((await used(all)) >= SIGNUP_MAIL_DAILY_CAP) return "global";
  await db().insert(signupAttempts).values([{ ipHash: mine, at: now }, { ipHash: all, at: now }]);
  return "ok";
}

export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
