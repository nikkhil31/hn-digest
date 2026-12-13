import { createHash } from "node:crypto";
import { and, count, eq, gte, inArray, lt } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { signupAttempts } from "@/lib/db/schema";
import { CONFIRM_MAILS_PER_ADDRESS, CONFIRM_MAILS_PER_DAY, SIGNUP_LIMIT_PER_HOUR, WELCOME_MAILS_PER_DAY } from "./config";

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

type MailKind = "welcome" | "confirm";
export type MailClaim = { release: () => Promise<void> };
const DAY_CAP: Record<MailKind, number> = { welcome: WELCOME_MAILS_PER_DAY, confirm: CONFIRM_MAILS_PER_DAY };

async function mailsToday(h: string, now: Date): Promise<number> {
  const [{ n }] = await db().select({ n: count() }).from(signupAttempts)
    .where(and(eq(signupAttempts.ipHash, h), gte(signupAttempts.at, new Date(now.getTime() - 86_400_000))));
  return n;
}

export async function welcomeCapReached(now = new Date()): Promise<boolean> {
  return (await mailsToday(hashIp("mail:welcome"), now)) >= WELCOME_MAILS_PER_DAY;
}

/**
 * Claim one signup-form mail; release it if the mail never goes out. "address": this address has had
 * enough today. "global": the day's cap for this kind is used up. The row is written before counting,
 * so parallel requests cannot slip past a cap. Reuses signup_attempts with salted hashes of keys no IP
 * can collide with; underRateLimit prunes old rows.
 */
export async function claimMail(kind: MailKind, email: string, now = new Date()): Promise<MailClaim | "address" | "global"> {
  const all = hashIp(`mail:${kind}`), mine = kind === "confirm" ? hashIp(`mail:${email}`) : null;
  const rows = await db().insert(signupAttempts).values([all, ...(mine ? [mine] : [])].map((ipHash) => ({ ipHash, at: now }))).returning({ id: signupAttempts.id });
  const release = async () => { await db().delete(signupAttempts).where(inArray(signupAttempts.id, rows.map((r) => r.id))); };
  const full = mine && (await mailsToday(mine, now)) > CONFIRM_MAILS_PER_ADDRESS ? "address"
    : (await mailsToday(all, now)) > DAY_CAP[kind] ? "global" : null;
  if (!full) return { release };
  await release();
  return full;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
