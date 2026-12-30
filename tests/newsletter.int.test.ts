import { describe, it, expect, beforeEach, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { setDbForTests } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

vi.mock("@/lib/newsletter/resend", async (original) => ({
  ...(await original<typeof import("@/lib/newsletter/resend")>()),
  addContact: vi.fn(async () => "contact-1"),
  addToSegment: vi.fn(async () => ({})),
  removeFromSegment: vi.fn(async () => ({})),
  setUnsubscribed: vi.fn(async () => ({})),
  deleteContact: vi.fn(async () => ({})),
  sendMail: vi.fn(async () => ({ id: "mail-1" })),
  sendBroadcast: vi.fn(async () => ({ id: "bc-1" })),
}));

import * as resend from "@/lib/newsletter/resend";
import { claimMail, underRateLimit } from "@/lib/newsletter/guards";
import { claimIssue, sendIssue } from "@/lib/newsletter/issue";
import { applyWebhook, resubscribe, SignupLimitError, subscribe, switchFrequency, unsubscribe, findSubscriber } from "@/lib/newsletter/subscribers";
import { GET as oneClickGet, POST as oneClickPost } from "@/app/api/newsletter/unsubscribe/route";
import { GET as newsletterGet } from "@/app/api/newsletter/route";
import { topStories, weeklyIssue, weeklyIssues } from "@/lib/newsletter/stories";

let db: ReturnType<typeof drizzle<typeof schema>>;

beforeEach(async () => {
  vi.clearAllMocks();
  process.env.NEWSLETTER_SECRET = "n".repeat(40);
  process.env.RESEND_SEGMENT_DAILY = "seg-daily";
  process.env.RESEND_SEGMENT_WEEKLY = "seg-weekly";
  process.env.RESEND_API_KEY = "re_test";
  const pg = new PGlite();
  db = drizzle(pg, { schema });
  for (const f of readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(`drizzle/${f}`, "utf8").split("--> statement-breakpoint")) await pg.exec(stmt);
  }
  setDbForTests(db);
});

const NOW = new Date("2026-12-20T12:00:00Z"); // a Sunday
async function story(id: number, hoursAgo: number, points: number, digested = true) {
  await db.insert(schema.stories).values({ hnId: id, title: `S${id}`, createdAt: new Date(NOW.getTime() - hoursAgo * 3600_000), points });
  if (digested) await db.insert(schema.digests).values({ storyId: id, status: "ready", oneLiner: `one ${id}` });
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// Resend's real answer for a segment nobody is in
const emptySegment = () => new resend.ResendError(422, 'Resend POST /broadcasts 422: {"statusCode":422,"message":"The audience you are sending has no contacts. Before sending the Broadcast, add contacts to the audience","name":"validation_error"}');

describe("signup", () => {
  it("adds a reader to the right segment, stores them and sends a welcome mail", async () => {
    const r = await subscribe("a@b.com", "weekly", "footer");
    expect(r.welcomed).toBe(true);
    expect(resend.addContact).toHaveBeenCalledWith("a@b.com", "seg-weekly");
    expect(await findSubscriber("a@b.com")).toMatchObject({ frequency: "weekly", status: "active", resendContactId: "contact-1", source: "footer" });
    expect(resend.sendMail).toHaveBeenCalledOnce();
    expect(vi.mocked(resend.sendMail).mock.calls[0][0].headers?.["List-Unsubscribe"]).toContain("/api/newsletter/unsubscribe?t=");
  });
  it("one-click unsubscribe works by POST only", async () => {
    await subscribe("a@b.com", "daily", null);
    const url = vi.mocked(resend.sendMail).mock.calls[0][0].headers!["List-Unsubscribe"].slice(1, -1);
    expect((await oneClickGet(new Request(url))).status).toBe(303);
    expect((await findSubscriber("a@b.com"))!.status).toBe("active");
    expect((await oneClickPost(new Request(url, { method: "POST" }))).status).toBe(200);
    expect((await findSubscriber("a@b.com"))!.status).toBe("unsubscribed");
    expect((await oneClickPost(new Request(`${url}x`, { method: "POST" }))).status).toBe(400);
  });
  it("signing up twice with the same choice does nothing more", async () => {
    await subscribe("a@b.com", "daily", null);
    vi.clearAllMocks();
    expect((await subscribe("a@b.com", "daily", null)).welcomed).toBe(false);
    expect(resend.addContact).not.toHaveBeenCalled();
    expect(resend.sendMail).not.toHaveBeenCalled();
  });
  it("asking for the other frequency only mails a confirm link", async () => {
    await subscribe("a@b.com", "daily", null);
    vi.clearAllMocks();
    expect(await subscribe("a@b.com", "weekly", null)).toEqual({ welcomed: false, confirm: true });
    expect(resend.addToSegment).not.toHaveBeenCalled();
    expect((await findSubscriber("a@b.com"))!.frequency).toBe("daily");
    expect(vi.mocked(resend.sendMail).mock.calls[0][0].text).toContain("/subscribe/switch?t=");
  });
  it("a failed welcome mail does not undo the signup", async () => {
    vi.mocked(resend.sendMail).mockRejectedValueOnce(new Error("boom"));
    expect((await subscribe("a@b.com", "daily", null)).welcomed).toBe(false);
    expect((await findSubscriber("a@b.com"))!.status).toBe("active");
  });
  it("an unsubscribed address stays off until the confirm link is used", async () => {
    await subscribe("a@b.com", "daily", null);
    await unsubscribe("a@b.com");
    vi.clearAllMocks();
    expect(await subscribe("a@b.com", "weekly", null)).toEqual({ welcomed: false, confirm: true });
    expect(resend.addContact).not.toHaveBeenCalled();
    expect((await findSubscriber("a@b.com"))!.status).toBe("unsubscribed");
    expect(vi.mocked(resend.sendMail).mock.calls[0][0].text).toContain("/subscribe/confirm?t=");

    expect(await resubscribe("a@b.com", "weekly")).toBe(true);
    expect(resend.removeFromSegment).toHaveBeenCalledWith("contact-1", "seg-daily");
    expect(resend.addToSegment).toHaveBeenCalledWith("contact-1", "seg-weekly");
    expect(await findSubscriber("a@b.com")).toMatchObject({ status: "active", frequency: "weekly" });
  });
  it("stops mailing one address after 3 confirm mails a day", async () => {
    await subscribe("a@b.com", "daily", null);
    vi.clearAllMocks();
    for (let i = 0; i < 5; i++) await subscribe("a@b.com", "weekly", null);
    expect(resend.sendMail).toHaveBeenCalledTimes(3);
  });
  it("bounced addresses are not re-added", async () => {
    await subscribe("a@b.com", "daily", null);
    await applyWebhook({ type: "email.bounced", data: { to: ["A@b.com"] } });
    vi.clearAllMocks();
    await subscribe("a@b.com", "daily", null);
    expect(resend.addContact).not.toHaveBeenCalled();
    expect((await findSubscriber("a@b.com"))!.status).toBe("bounced");
  });
});

describe("manage", () => {
  it("switch, unsubscribe and undo", async () => {
    await subscribe("a@b.com", "daily", null);
    expect(await switchFrequency("a@b.com", "weekly")).toBe(true);
    expect((await findSubscriber("a@b.com"))!.frequency).toBe("weekly");
    expect(await unsubscribe("a@b.com")).toBe(true);
    expect(resend.setUnsubscribed).toHaveBeenLastCalledWith("contact-1", true);
    expect((await findSubscriber("a@b.com"))!.status).toBe("unsubscribed");
    expect(await switchFrequency("a@b.com", "daily")).toBe(false);
    expect(await resubscribe("a@b.com")).toBe(true);
    expect((await findSubscriber("a@b.com"))!.status).toBe("active");
    expect(await unsubscribe("nobody@b.com")).toBe(false);
  });
  it("webhook: complaints and Resend-side unsubscribes are mirrored", async () => {
    await subscribe("a@b.com", "daily", null);
    await subscribe("c@d.com", "daily", null);
    expect(await applyWebhook({ type: "contact.updated", data: { email: "c@d.com", unsubscribed: true } })).toBe(true);
    expect((await findSubscriber("c@d.com"))!.status).toBe("unsubscribed");
    expect(await applyWebhook({ type: "email.complained", data: { to: ["a@b.com"] } })).toBe(true);
    expect((await findSubscriber("a@b.com"))!.status).toBe("bounced");
    expect(await applyWebhook({ type: "email.delivered", data: { to: ["a@b.com"] } })).toBe(false);
  });
});

describe("rate limit", () => {
  it("allows 5 an hour per IP, and other IPs are separate", async () => {
    for (let i = 0; i < 5; i++) expect(await underRateLimit("1.1.1.1", NOW)).toBe(true);
    expect(await underRateLimit("1.1.1.1", NOW)).toBe(false);
    expect(await underRateLimit("2.2.2.2", NOW)).toBe(true);
    expect(await underRateLimit("1.1.1.1", new Date(NOW.getTime() + 61 * 60_000))).toBe(true);
  });
});

describe("daily signup mail caps", () => {
  it("a full welcome cap answers the same for new and known addresses", async () => {
    await subscribe("a@b.com", "daily", null);
    for (let i = 0; i < 49; i++) expect(typeof await claimMail("welcome", `r${i}@b.com`)).toBe("object");
    vi.clearAllMocks();
    await expect(subscribe("new@b.com", "daily", null)).rejects.toBeInstanceOf(SignupLimitError);
    await expect(subscribe("a@b.com", "daily", null)).rejects.toBeInstanceOf(SignupLimitError);
    expect(resend.addContact).not.toHaveBeenCalled();
  });
  it("a full confirm cap is silent and does not block new readers", async () => {
    await subscribe("a@b.com", "daily", null);
    for (let i = 0; i < 20; i++) await claimMail("confirm", `r${i}@b.com`);
    vi.clearAllMocks();
    expect(await subscribe("a@b.com", "weekly", null)).toEqual({ welcomed: false, confirm: true });
    expect(resend.sendMail).not.toHaveBeenCalled();
    expect((await subscribe("new@b.com", "daily", null)).welcomed).toBe(true);
  });
  it("a failed send gives the claim back", async () => {
    await subscribe("a@b.com", "daily", null);
    vi.clearAllMocks();
    vi.mocked(resend.sendMail).mockRejectedValue(new Error("down"));
    for (let i = 0; i < 5; i++) await subscribe("a@b.com", "weekly", null);
    expect(resend.sendMail).toHaveBeenCalledTimes(5);
    vi.mocked(resend.sendMail).mockResolvedValue({ id: "mail-1" });
  });
});

describe("issues", () => {
  it("claims each (kind, date) once", async () => {
    expect(await claimIssue("daily", "2026-12-20")).not.toBeNull();
    expect(await claimIssue("daily", "2026-12-20")).toBeNull();
    expect(await claimIssue("weekly", "2026-12-20")).not.toBeNull();
  });
  it("picks the top 10 digested stories in the window by points", async () => {
    for (let i = 1; i <= 12; i++) await story(i, 2, i);
    await story(50, 2, 999, false);  // no digest
    await story(51, 30, 999);        // older than a day
    const top = await topStories(new Date(NOW.getTime() - 86_400_000));
    expect(top.map((s) => s.id)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    expect((await topStories(new Date(NOW.getTime() - 7 * 86_400_000))).map((s) => s.id)[0]).toBe(51);
  });
  it("sends a daily issue once; a second trigger does nothing", async () => {
    for (let i = 1; i <= 6; i++) await story(i, 2, i);
    const a = await sendIssue("daily", NOW);
    expect(a).toEqual({ status: "sent", stories: 6 });
    expect(resend.sendBroadcast).toHaveBeenCalledOnce();
    const call = vi.mocked(resend.sendBroadcast).mock.calls[0][0];
    expect(call.segmentId).toBe("seg-daily");
    expect(call.subject).toBe("HN Digest, 20 Dec: S6");
    expect((await sendIssue("daily", NOW)).status).toBe("duplicate");
    expect(resend.sendBroadcast).toHaveBeenCalledOnce();
  });
  it("skips a quiet daily issue (fewer than 5 digests)", async () => {
    for (let i = 1; i <= 4; i++) await story(i, 2, i);
    expect((await sendIssue("daily", NOW)).status).toBe("skipped");
    expect(resend.sendBroadcast).not.toHaveBeenCalled();
    const [row] = await db.select().from(schema.newsletterIssues);
    expect(row.status).toBe("skipped");
  });
  it("a failed send frees the claim so a retry can go out", async () => {
    for (let i = 1; i <= 6; i++) await story(i, 2, i);
    vi.mocked(resend.sendBroadcast).mockRejectedValueOnce(new Error("resend down"));
    expect((await sendIssue("daily", NOW)).status).toBe("failed");
    expect((await sendIssue("daily", NOW)).status).toBe("sent");
  });
  it("before Resend is set up, a trigger does nothing and claims nothing", async () => {
    for (let i = 1; i <= 6; i++) await story(i, 2, i);
    delete process.env.RESEND_API_KEY;
    expect(await sendIssue("daily", NOW)).toEqual({ status: "skipped", reason: "newsletter not set up" });
    expect(await db.select().from(schema.newsletterIssues)).toHaveLength(0);
  });
  it("keeps the claim when the broadcast went out but recording it failed", async () => {
    for (let i = 1; i <= 6; i++) await story(i, 2, i);
    const update = db.update.bind(db);
    let first = true;
    const spy = vi.spyOn(db, "update").mockImplementation(((t: never) => {
      if (first) { first = false; throw new Error("db blip"); }
      return update(t);
    }) as never);
    expect((await sendIssue("daily", NOW)).status).toBe("sent");
    spy.mockRestore();
    expect((await db.select().from(schema.newsletterIssues))[0].note).toMatch(/recording the broadcast failed/);
    expect((await sendIssue("daily", NOW)).status).toBe("duplicate");
    expect(resend.sendBroadcast).toHaveBeenCalledOnce();
  });
  it("a weekly issue with no readers is still published on the site, once", async () => {
    await story(1, 100, 10); await story(2, 5, 20);
    vi.mocked(resend.sendBroadcast).mockRejectedValueOnce(emptySegment());
    expect(await sendIssue("weekly", NOW)).toEqual({ status: "published", reason: "no weekly readers", stories: 2 });
    expect(await weeklyIssue("2026-12-20")).toMatchObject({ status: "published", storyIds: [2, 1], resendBroadcastId: null });
    expect((await weeklyIssues()).map((i) => i.date)).toEqual(["2026-12-20"]);
    expect((await sendIssue("weekly", NOW)).status).toBe("duplicate");
    expect(resend.sendBroadcast).toHaveBeenCalledOnce();
  });
  it("other weekly send errors, and an empty daily segment, still fail and free the claim", async () => {
    for (let i = 1; i <= 6; i++) await story(i, 2, i);
    vi.mocked(resend.sendBroadcast).mockRejectedValueOnce(new resend.ResendError(422, "Resend POST /broadcasts 422: invalid from"));
    expect((await sendIssue("weekly", NOW)).status).toBe("failed");
    vi.mocked(resend.sendBroadcast).mockRejectedValueOnce(emptySegment());
    expect((await sendIssue("daily", NOW)).status).toBe("failed");
    expect(await db.select().from(schema.newsletterIssues)).toHaveLength(0);
    expect(await weeklyIssues()).toHaveLength(0);
  });
  it("the weekly trigger refreshes the archive pages when an issue is published without readers", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      await story(1, 5, 10);
      vi.mocked(resend.sendBroadcast).mockRejectedValueOnce(emptySegment());
      const res = await newsletterGet(new Request("https://hndigest.app/api/newsletter?kind=weekly", { headers: { authorization: `Bearer ${process.env.NEWSLETTER_SECRET}` } }));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ status: "published" });
      expect(revalidatePath).toHaveBeenCalledWith("/weekly", "layout");
    } finally { vi.useRealTimers(); }
  });
  it("weekly issues are stored for the archive page", async () => {
    await story(1, 100, 10); await story(2, 5, 20);
    expect((await sendIssue("weekly", NOW)).status).toBe("sent");
    const issue = await weeklyIssue("2026-12-20");
    expect(issue?.storyIds).toEqual([2, 1]);
    expect(await weeklyIssue("2026-12-13")).toBeNull();
    expect((await db.select().from(schema.newsletterIssues).where(eq(schema.newsletterIssues.kind, "weekly")))[0].resendBroadcastId).toBe("bc-1");
  });
});
