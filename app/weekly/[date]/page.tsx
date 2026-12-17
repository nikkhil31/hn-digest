import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { KeyPoints } from "@/components/KeyPoints";
import { SubscribeForm } from "@/components/SubscribeForm";
import { weekRange } from "@/lib/newsletter/render";
import { sentWeeklyIssues, storiesByIds, weeklyIssue } from "@/lib/newsletter/stories";
import { storyPath, FEED_TYPES } from "@/lib/site";

export const revalidate = 86400;
export const dynamicParams = true;
export async function generateStaticParams() { return []; }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
async function load(date: string) {
  if (!DATE.test(date)) return null;
  const issue = await weeklyIssue(date);
  if (!issue) return null;
  return { issue, items: await storiesByIds(issue.storyIds) };
}

export async function generateMetadata({ params }: { params: Promise<{ date: string }> }): Promise<Metadata> {
  const date = (await params).date;
  const d = await load(date);
  if (!d) return { title: "Issue not found", robots: { index: false, follow: false } };
  const title = `HN Digest weekly, ${weekRange(date)}: ${d.items[0]?.title ?? "top stories"}`;
  return { title: { absolute: title.slice(0, 70) }, description: d.items[0]?.oneLiner, alternates: { canonical: `/weekly/${date}`, types: FEED_TYPES } };
}

export default async function WeeklyPage({ params }: { params: Promise<{ date: string }> }) {
  const date = (await params).date;
  const d = await load(date);
  if (!d) notFound();
  // neighbours are extra: a failure here must not take the issue page down
  const dates = (await sentWeeklyIssues().catch(() => [])).map((i) => i.date).sort();
  const at = dates.indexOf(date);
  const prev = at > 0 ? dates[at - 1] : null, next = at >= 0 && at < dates.length - 1 ? dates[at + 1] : null;
  return (
    <>
      <Header active="weekly" />
      <main id="main" className="wrap" style={{ maxWidth: 760, paddingTop: 32, paddingBottom: 48 }}>
        <h1 className="disp" style={{ fontSize: 30, letterSpacing: "-.02em" }}>HN Digest weekly, {weekRange(date)}</h1>
        <p className="muted">The top 10 Hacker News stories of the week, by points. <Link className="u" href="/weekly">All weekly issues</Link></p>
        <ol style={{ padding: 0, listStyle: "none" }}>
          {d.items.map((s) => (
            <li key={s.id} style={{ padding: "16px 0", borderTop: "1px solid var(--line)" }}>
              <Link className="tl disp" href={storyPath(s.id)} style={{ fontSize: 20, fontWeight: 600 }}>{s.title}</Link>
              <p className="meta mono" style={{ margin: "4px 0" }}>{s.points} points · {s.commentCount} comments{s.domain ? ` · ${s.domain}` : ""}</p>
              <p className="ai-text" style={{ margin: "6px 0 0" }}>{s.oneLiner}</p>
              {s.keyPoints.length > 0 && <div style={{ marginTop: 10 }}><KeyPoints points={s.keyPoints} /></div>}
              {s.split && <p className="muted" style={{ margin: "6px 0 0" }}>Biggest camp ({Math.round(s.split.share)}%): {s.split.title}. {s.split.summary}</p>}
            </li>
          ))}
        </ol>
        <nav className="pager" aria-label="Weekly issues">
          {prev ? <Link href={`/weekly/${prev}`}>← {weekRange(prev)}</Link> : <span />}
          <Link href="/weekly">All issues</Link>
          {next ? <Link href={`/weekly/${next}`}>{weekRange(next)} →</Link> : <span />}
        </nav>
        <div className="panel"><p style={{ marginTop: 0 }}><b>Get this in your inbox.</b></p><SubscribeForm source={`weekly-${date}`} defaultFrequency="weekly" /></div>
      </main>
    </>
  );
}
