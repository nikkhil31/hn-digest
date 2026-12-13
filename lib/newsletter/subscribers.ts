import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { subscribers, type Frequency } from "@/lib/db/schema";
import { siteUrl } from "@/lib/site";
import { FROM, firstIssueText, newsletterSecret, segmentId } from "./config";
import { renderWelcome } from "./render";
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
  return {
    site,
    switchUrl: `${site}/subscribe/switch?t=${makeToken(email, "switch", secret, other)}`,
    unsubUrl: `${site}/unsubscribe?t=${makeToken(email, "unsub", secret)}`,
  };
}

/** Add a reader straight away. Re-signing up is safe: it fixes the frequency and re-activates the address. */
export async function subscribe(email: string, freq: Frequency, source: string | null): Promise<{ welcomed: boolean }> {
  const existing = await findSubscriber(email);
  if (existing?.status === "bounced") return { welcomed: false }; // looks like success to the caller; mail to it keeps failing
  let contactId = existing?.resendContactId ?? null;
  if (existing && existing.status === "active" && existing.frequency === freq && contactId) return { welcomed: false };
  if (contactId && existing && existing.status === "active") {
    await resend.removeFromSegment(contactId, seg(existing.frequency)).catch(() => {});
    await resend.addToSegment(contactId, seg(freq));
  } else {
    contactId = await resend.addContact(email, seg(freq));
    // an unsubscribed reader keeps their old segment in Resend; coming back on the other frequency must leave it
    if (existing && existing.frequency !== freq) await resend.removeFromSegment(contactId, seg(existing.frequency)).catch(() => {});
  }
  const now = new Date();
  await db().insert(subscribers).values({ email, frequency: freq, status: "active", resendContactId: contactId, source, updatedAt: now })
    .onConflictDoUpdate({ target: subscribers.email, set: { frequency: freq, status: "active", resendContactId: contactId, updatedAt: now } });
  const l = linksFor(email, freq);
  const mail = renderWelcome(freq, firstIssueText(freq), l);
  try {
    await resend.sendMail({ from: FROM, to: email, subject: "You're subscribed to HN Digest", ...mail });
    return { welcomed: true };
  } catch (e) {
    console.error("[newsletter] welcome mail failed", e);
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

/** Undo an unsubscribe: back to the same frequency. */
export async function resubscribe(email: string): Promise<boolean> {
  const s = await findSubscriber(email);
  if (!s || s.status === "bounced" || !s.resendContactId) return false;
  await resend.setUnsubscribed(s.resendContactId, false);
  await db().update(subscribers).set({ status: "active", updatedAt: new Date() }).where(eq(subscribers.email, email));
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
