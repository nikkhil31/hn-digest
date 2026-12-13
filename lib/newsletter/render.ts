import type { Frequency } from "@/lib/db/schema";
import type { IssueStory } from "./stories";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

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

const C = { bg: "#f6f5f1", card: "#ffffff", ink: "#16181a", muted: "#5d6368", line: "#e3e1da", accent: "#1f6f4a", ai: "#eef6f1" };

export function renderIssue(kind: Frequency, date: string, items: IssueStory[], links: Links): { html: string; text: string } {
  const other = kind === "daily" ? "weekly" : "daily";
  const intro = kind === "daily" ? "The top Hacker News stories from the last 24 hours." : `The top Hacker News stories of the week, ${weekRange(date)}.`;
  const blocks = items.map((s, i) => {
    const page = `${links.site}/s/${s.id}`, hn = `https://news.ycombinator.com/item?id=${s.id}`;
    const pts = `${s.points} points · ${s.commentCount} comments${s.domain ? ` · ${esc(s.domain)}` : ""}`;
    return `<tr><td style="padding:18px 20px;border-top:1px solid ${C.line}">
<div style="font-size:12px;color:${C.muted}">${i + 1}. ${pts}</div>
<h2 style="margin:4px 0 8px;font-size:18px;line-height:1.3"><a href="${page}" style="color:${C.ink};text-decoration:none">${esc(s.title)}</a></h2>
<div style="background:${C.ai};border-radius:8px;padding:10px 12px;font-family:Georgia,serif;font-size:15px;line-height:1.5;color:${C.ink}">${esc(s.oneLiner)}</div>
${s.keyPoints.length ? `<ul style="margin:10px 0 0;padding-left:18px;font-size:14px;line-height:1.5">${s.keyPoints.map((k) => `<li>${esc(k)}</li>`).join("")}</ul>` : ""}
${s.split ? `<p style="margin:10px 0 0;font-size:14px;line-height:1.5;color:${C.muted}"><b style="color:${C.ink}">Biggest camp in the comments (${Math.round(s.split.share)}%):</b> ${esc(s.split.title)}. ${esc(s.split.summary)}</p>` : ""}
<p style="margin:10px 0 0;font-size:14px"><a href="${page}" style="color:${C.accent}">Full digest</a> &nbsp;·&nbsp; <a href="${hn}" style="color:${C.accent}">Discuss on HN</a></p>
</td></tr>`;
  }).join("\n");
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:${C.bg};font-family:Inter,Arial,sans-serif;color:${C.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${C.card};border-radius:12px;overflow:hidden">
<tr><td style="padding:20px"><div style="font-weight:700;font-size:20px">HN Digest</div><p style="margin:6px 0 0;color:${C.muted};font-size:14px">${esc(intro)} Digests are written by AI and can be wrong; check the source.</p></td></tr>
${blocks}
<tr><td style="padding:18px 20px;border-top:1px solid ${C.line};font-size:12px;line-height:1.6;color:${C.muted}">
You get this ${kind} email because you signed up at ${esc(links.site.replace(/^https?:\/\//, ""))}. No tracking pixels, no link tracking.<br>
<a href="${links.switchUrl}" style="color:${C.muted}">Switch to ${other}</a> &nbsp;·&nbsp; <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:${C.muted}">Unsubscribe</a>
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    "HN Digest", intro, "",
    ...items.flatMap((s, i) => [
      `${i + 1}. ${s.title}`,
      `${s.points} points, ${s.commentCount} comments${s.domain ? `, ${s.domain}` : ""}`,
      s.oneLiner,
      ...s.keyPoints.map((k) => `- ${k}`),
      ...(s.split ? [`Biggest camp in the comments (${Math.round(s.split.share)}%): ${s.split.title}. ${s.split.summary}`] : []),
      `Full digest: ${links.site}/s/${s.id}`,
      `Discuss on HN: https://news.ycombinator.com/item?id=${s.id}`, "",
    ]),
    "--", `You get this ${kind} email because you signed up at ${links.site}.`,
    `Switch to ${other}: ${links.switchUrl}`, "Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}",
  ].join("\n");
  return { html, text };
}

export function renderWelcome(freq: Frequency, whenText: string, links: { site: string; switchUrl: string; unsubUrl: string }) {
  const other = freq === "daily" ? "weekly" : "daily";
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:${C.bg};font-family:Inter,Arial,sans-serif;color:${C.ink}"><div style="max-width:560px;margin:24px auto;background:${C.card};border-radius:12px;padding:24px">
<div style="font-weight:700;font-size:20px">HN Digest</div>
<p style="font-size:15px;line-height:1.6">You're subscribed to the <b>${freq}</b> digest: the top 10 Hacker News stories, each with an AI summary of the article and where the comments split.</p>
<p style="font-size:15px;line-height:1.6">Your first issue arrives ${esc(whenText)}.</p>
<p style="font-size:14px;line-height:1.6;color:${C.muted}"><a href="${links.switchUrl}" style="color:${C.accent}">Switch to ${other}</a> &nbsp;·&nbsp; <a href="${links.unsubUrl}" style="color:${C.accent}">Unsubscribe</a> in one click. We store only your email, your choice, and when and where you signed up. No tracking pixels.</p>
</div></body></html>`;
  const text = `You're subscribed to the ${freq} HN Digest: the top 10 Hacker News stories, each with an AI summary.\n\nYour first issue arrives ${whenText}.\n\nSwitch to ${other}: ${links.switchUrl}\nUnsubscribe: ${links.unsubUrl}\n\nWe store only your email, your choice, and when and where you signed up. No tracking pixels.`;
  return { html, text };
}

export function renderConfirm(kind: "switch" | "resub", freq: Frequency, url: string): { subject: string; html: string; text: string } {
  const subject = kind === "switch" ? `Confirm: switch HN Digest to ${freq}` : "Confirm: restart HN Digest";
  const lead = kind === "switch"
    ? `Someone, probably you, asked to move this address to the ${freq} digest.`
    : `Someone, probably you, asked to start the ${freq} digest again for this address.`;
  const action = kind === "switch" ? `Switch to ${freq}` : "Yes, subscribe me again";
  const ignore = "If it was not you, ignore this mail. Nothing changes.";
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:${C.bg};font-family:Inter,Arial,sans-serif;color:${C.ink}"><div style="max-width:560px;margin:24px auto;background:${C.card};border-radius:12px;padding:24px">
<div style="font-weight:700;font-size:20px">HN Digest</div>
<p style="font-size:15px;line-height:1.6">${lead}</p>
<p style="font-size:15px;line-height:1.6"><a href="${url}" style="color:${C.accent};font-weight:600">${action}</a></p>
<p style="font-size:14px;line-height:1.6;color:${C.muted}">${ignore}</p>
</div></body></html>`;
  return { subject, html, text: `${lead}\n\n${action}: ${url}\n\n${ignore}` };
}
