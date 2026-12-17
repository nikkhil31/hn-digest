import type { Metadata } from "next";
import { FEED_TYPES } from "@/lib/site";
import Link from "next/link";
import { Header } from "@/components/Header";
import { sentWeeklyIssues } from "@/lib/newsletter/stories";
import { weekRange } from "@/lib/newsletter/render";

export const revalidate = 86400;
export const metadata: Metadata = {
  title: "Weekly archive",
  description: "Every weekly HN Digest issue: the top 10 Hacker News stories of the week, with AI digests.",
  alternates: { canonical: "/weekly", types: FEED_TYPES },
};

export default async function WeeklyIndex() {
  const issues = await sentWeeklyIssues().catch(() => []);
  return (
    <>
      <Header active="weekly" />
      <main id="main" className="wrap" style={{ maxWidth: 760, paddingTop: 32, paddingBottom: 48 }}>
        <h1 className="disp" style={{ fontSize: 32, letterSpacing: "-.02em" }}>Weekly archive</h1>
        <p>The top 10 Hacker News stories of each week. <Link className="u" href="/subscribe">Get it by email</Link>.</p>
        {issues.length === 0 ? <p className="muted">No weekly issues yet.</p> : (
          <ul>{issues.map((i) => <li key={i.date}><Link className="u" href={`/weekly/${i.date}`}>Week of {weekRange(i.date)}, {i.date.slice(0, 4)}</Link></li>)}</ul>
        )}
      </main>
    </>
  );
}
