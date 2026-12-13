import { createElement } from "react";
import { render } from "react-email";
import { ConfirmEmail } from "@/emails/confirm";
import { IssueEmail } from "@/emails/issue";
import { WelcomeEmail } from "@/emails/welcome";
import type { Frequency } from "@/lib/db/schema";
import { keyPointText, type IssueStory } from "./stories";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14 Dec" from YYYY-MM-DD. */
export function shortDate(d: string): string {
  const [, m, day] = d.split("-").map(Number);
  return `${day} ${MONTHS[m - 1]}`;
}

/** "14–20 Dec" (or "28 Dec–3 Jan") for the 7 days ending on `end`. */
export function weekRange(end: string): string {
  const e = new Date(`${end}T00:00:00Z`), s = new Date(e.getTime() - 6 * 86_400_000);
  const sd = s.getUTCDate(), ed = e.getUTCDate();
  return s.getUTCMonth() === e.getUTCMonth() ? `${sd}–${ed} ${MONTHS[e.getUTCMonth()]}` : `${sd} ${MONTHS[s.getUTCMonth()]}–${ed} ${MONTHS[e.getUTCMonth()]}`;
}

function trim(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).trimEnd()}…`;
}

export function subjectFor(kind: Frequency, date: string, top: string): string {
  const head = kind === "daily" ? `HN Digest, ${shortDate(date)}: ` : `HN Digest weekly, ${weekRange(date)}: `;
  return head + trim(top, 70);
}

export type Links = { site: string; switchUrl: string };
type Mail = { html: string; text: string };

export async function renderIssue(kind: Frequency, date: string, items: IssueStory[], links: Links): Promise<Mail> {
  const other = kind === "daily" ? "weekly" : "daily";
  const heading = kind === "daily" ? `Top stories, ${shortDate(date)}` : `The week, ${weekRange(date)}`;
  // the subject already names the top story, so the preheader shows what else is inside
  const preview = items.length > 1 ? `Also: ${items.slice(1, 3).map((s) => trim(s.title, 60)).join(" · ")}` : heading;
  const webUrl = kind === "daily" ? links.site : `${links.site}/weekly/${date}`;
  const html = await render(createElement(IssueEmail, { kind, heading, preview, items, site: links.site, webUrl, switchUrl: links.switchUrl }));
  const text = [
    "HN Digest", heading, "Digests are written by AI and can be wrong; check the source.", `Read on the web: ${webUrl}`, "",
    ...items.flatMap((s, i) => [
      `${i + 1}. ${s.title}`,
      `${s.points} points, ${s.commentCount} comments${s.domain ? `, ${s.domain}` : ""}`,
      s.oneLiner,
      ...s.keyPoints.map((k) => `- ${keyPointText(k)}`),
      ...(s.split ? [`Biggest camp in the comments (${Math.round(s.split.share)}%): ${s.split.title}. ${s.split.summary}`] : []),
      `Full digest: ${links.site}/s/${s.id}`,
      `Discuss on HN: https://news.ycombinator.com/item?id=${s.id}`, "",
    ]),
    "--", `You get this ${kind} email because you signed up at ${links.site}.`,
    `Switch to ${other}: ${links.switchUrl}`, "Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}",
  ].join("\n");
  return { html, text };
}

export async function renderWelcome(freq: Frequency, whenText: string, links: Links & { unsubUrl: string }, stories: IssueStory[] = []): Promise<Mail> {
  const other = freq === "daily" ? "weekly" : "daily";
  const html = await render(createElement(WelcomeEmail, { freq, whenText, stories, ...links }));
  const text = [
    `You're subscribed to the ${freq} HN Digest: the top 10 Hacker News stories, each with an AI summary.`, "",
    `Your first issue arrives ${whenText}.`, "",
    ...stories.flatMap((s) => [s.title, s.oneLiner, `${links.site}/s/${s.id}`, ""]),
    `Switch to ${other}: ${links.switchUrl}`, `Unsubscribe: ${links.unsubUrl}`, "",
    "We store only your email, your choice, and when and where you signed up. No tracking pixels.",
  ].join("\n");
  return { html, text };
}

export async function renderConfirm(kind: "switch" | "resub", freq: Frequency, url: string): Promise<Mail & { subject: string }> {
  const subject = kind === "switch" ? `Confirm: switch HN Digest to ${freq}` : "Confirm: restart HN Digest";
  const lead = kind === "switch"
    ? `Someone, probably you, asked to move this address to the ${freq} digest.`
    : `Someone, probably you, asked to start the ${freq} digest again for this address.`;
  const action = kind === "switch" ? `Switch to ${freq}` : "Yes, subscribe me again";
  const note = `${kind === "resub" ? "The link works for 7 days. " : ""}If it was not you, ignore this mail. Nothing changes.`;
  const html = await render(createElement(ConfirmEmail, { subject, lead, action, note, url, site: new URL(url).origin }));
  return { subject, html, text: `${lead}\n\n${action}: ${url}\n\n${note}` };
}
