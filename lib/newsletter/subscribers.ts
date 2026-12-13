import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { subscribers, type Frequency } from "@/lib/db/schema";
import { siteUrl } from "@/lib/site";
import { FROM, newsletterSecret, segmentId } from "./config";
import { claimMail, welcomeCapReached } from "./guards";
import { renderConfirm, renderWelcome } from "./render";
import { firstIssueText } from "./schedule";
import { topStories } from "./stories";
import * as resend from "./resend";
import { makeToken } from "./token";

export type Sub = typeof subscribers.$inferSelect;

export async function findSubscriber(email: string): Promise<Sub | null> {
  const [r] = await db().select().from(subscribers).where(eq(subscribers.email, email)).limit(1);
  return r ?? null;
}

function seg(f: Frequency): string {
  const id = segmentId(f);
  if (!id) throw new Error(`RESEND_SEGMENT_${f.toUpperCase()} not set`);
  return id;
}

export function linksFor(email: string, freq: Frequency) {
  const secret = newsletterSecret();
  if (!secret) throw new Error("NEWSLETTER_SECRET not set");
  const site = siteUrl(), other: Frequency = freq === "daily" ? "weekly" : "daily";
  const unsub = makeToken(email, "unsub", secret);
  return {
    site,
    oneClickUrl: `${site}/api/newsletter/unsubscribe?t=${unsub}`,
    switchUrl: `${site}/subscribe/switch?t=${makeToken(email, "switch", secret, other)}`,
    unsubUrl: `${site}/unsubscribe?t=${unsub}`,
  };
}

export class SignupLimitError extends Error {}
const SAMPLE_WAIT_MS = 1500;
const CONFIRM_LINK_MS = 7 * 86_400_000;

/** The form is public, so changing an existing address only mails that address a link; nothing changes until it is used. */
async function sendConfirm(email: string, freq: Frequency, kind: "switch" | "resub"): Promise<void> {
  const claim = await claimMail("confirm", email);
  if (typeof claim === "string") {
    if (claim === "global") console.warn("[newsletter] daily confirm mail cap reached");
    return; // same answer as ever, so the form reveals nothing
  }
  const secret = newsletterSecret();
  if (!secret) throw new Error("NEWSLETTER_SECRET not set");
  const url = kind === "switch"
    ? linksFor(email, freq === "daily" ? "weekly" : "daily").switchUrl
    : `${siteUrl()}/subscribe/confirm?t=${makeToken(email, "resub", secret, freq, CONFIRM_LINK_MS)}`;
  try {
    const { subject, ...mail } = await renderConfirm(kind, freq, url);
    await resend.sendMail({ from: FROM, to: email, subject, ...mail });
  } catch (e) {
    // only known addresses get here, so an error answer would give them away
    console.error("[newsletter] confirm mail failed", e);
    await claim.release();
  }
}

/**
 * A new address is added straight away. An existing reader changing frequency, or one who unsubscribed,
 * gets a confirm link instead, because anyone can type any address into the form.
 */
export async function subscribe(email: string, freq: Frequency, source: string | null, timeZone = "UTC"): Promise<{ welcomed: boolean; confirm?: boolean }> {
  // checked before looking the address up, so that "full" says nothing about who is subscribed
  if (await welcomeCapReached()) throw new SignupLimitError("daily welcome mail cap reached");
  const existing = await findSubscriber(email);
  if (existing?.status === "bounced") return { welcomed: false }; // looks like success to the caller; mail to it keeps failing
  let contactId = existing?.resendContactId ?? null;
  if (existing?.status === "unsubscribed") {
    await sendConfirm(email, freq, "resub");
    return { welcomed: false, confirm: true };
  }
  if (existing && contactId) {
    if (existing.frequency === freq) return { welcomed: false };
    await sendConfirm(email, freq, "switch");
    return { welcomed: false, confirm: true };
  }
  const claim = await claimMail("welcome", email);
  if (typeof claim === "string") throw new SignupLimitError("daily welcome mail cap reached");
  try {
    contactId = await resend.addContact(email, seg(freq));
  } catch (e) {
    await claim.release();
    throw e;
  }
  const now = new Date();
  await db().insert(subscribers).values({ email, frequency: freq, status: "active", resendContactId: contactId, source, updatedAt: now })
    .onConflictDoUpdate({ target: subscribers.email, set: { frequency: freq, status: "active", resendContactId: contactId, updatedAt: now } });
  const l = linksFor(email, freq);
  try {
    // a taste of the digest is extra: without it the welcome mail still goes out
    const sample = await Promise.race([
      topStories(new Date(Date.now() - 86_400_000), 3),
      new Promise<never[]>((resolve) => setTimeout(resolve, SAMPLE_WAIT_MS, [])),
    ]).catch(() => []);
    const mail = await renderWelcome(freq, firstIssueText(freq, timeZone), l, sample);
    const headers = { "List-Unsubscribe": `<${l.oneClickUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
    await resend.sendMail({ from: FROM, to: email, subject: "You're subscribed to HN Digest", headers, ...mail });
    return { welcomed: true };
  } catch (e) {
    console.error("[newsletter] welcome mail failed", e);
    await claim.release();
    return { welcomed: false };
  }
}

export async function switchFrequency(email: string, freq: Frequency): Promise<boolean> {
  const s = await findSubscriber(email);
  if (!s || s.status !== "active" || !s.resendContactId) return false;
  if (s.frequency !== freq) {
    await resend.removeFromSegment(s.resendContactId, seg(s.frequency)).catch(() => {});
    await resend.addToSegment(s.resendContactId, seg(freq));
    await db().update(subscribers).set({ frequency: freq, updatedAt: new Date() }).where(eq(subscribers.email, email));
  }
  return true;
}

export async function unsubscribe(email: string): Promise<boolean> {
  const s = await findSubscriber(email);
  if (!s) return false;
  if (s.resendContactId) await resend.setUnsubscribed(s.resendContactId, true);
  await db().update(subscribers).set({ status: "unsubscribed", updatedAt: new Date() }).where(eq(subscribers.email, email));
  return true;
}

/** Undo an unsubscribe, on the old frequency unless the confirm link asked for another. */
export async function resubscribe(email: string, freq?: Frequency): Promise<boolean> {
  const s = await findSubscriber(email);
  if (!s || s.status === "bounced" || !s.resendContactId) return false;
  const next = freq ?? s.frequency;
  if (next !== s.frequency) {
    await resend.removeFromSegment(s.resendContactId, seg(s.frequency)).catch(() => {});
    await resend.addToSegment(s.resendContactId, seg(next));
  }
  await resend.setUnsubscribed(s.resendContactId, false);
  await db().update(subscribers).set({ status: "active", frequency: next, updatedAt: new Date() }).where(eq(subscribers.email, email));
  return true;
}

/** Resend webhook: bounces and spam complaints stop mail for good; unsubscribes made in Resend's own page are mirrored. */
export async function applyWebhook(evt: { type?: string; data?: { email?: string; to?: string[]; unsubscribed?: boolean } }): Promise<boolean> {
  const d = evt.data ?? {};
  const email = (d.email ?? d.to?.[0] ?? "").toLowerCase();
  if (!email) return false;
  let status: Sub["status"] | null = null;
  if (evt.type === "email.bounced" || evt.type === "email.complained") status = "bounced";
  else if (evt.type === "contact.updated" || evt.type === "contact.deleted") status = evt.type === "contact.deleted" || d.unsubscribed ? "unsubscribed" : null;
  if (!status) return false;
  if (evt.type === "email.bounced" || evt.type === "email.complained") {
    const s = await findSubscriber(email);
    if (s?.resendContactId) await resend.setUnsubscribed(s.resendContactId, true).catch(() => {});
  }
  const rows = await db().update(subscribers).set({ status, updatedAt: new Date() }).where(eq(subscribers.email, email)).returning({ id: subscribers.id });
  return rows.length > 0;
}
