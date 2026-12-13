import { after } from "next/server";
import { shouldKick, kickRefresh } from "@/lib/refresh/kick";
import type { Feed } from "@/lib/hn/firebase";
import { activityFor, type Activity, feedList, lastGoodRun } from "@/lib/db/queries";
import { Header } from "./Header";
import { minutesSince } from "@/lib/format";
import { StoryRow } from "./StoryRow";

const COPY: Record<Feed, { h: string; p: string }> = {
  top: { h: "Hacker News, summarized", p: "The Hacker News front page in HN order, each story with an AI summary of what the article says and where the thread splits." },
  new: { h: "New on Hacker News", p: "The newest 30 stories. Digests appear once a thread has at least 5 comments." },
  best: { h: "Best of Hacker News", p: "The best 30 stories right now, in HN order." },
};

export async function FeedPage({ feed }: { feed: Feed }) {
  let rows: Awaited<ReturnType<typeof feedList>> = [];
  let run: Awaited<ReturnType<typeof lastGoodRun>> | null = null;
  let activity = new Map<number, Activity>();
  let failed = false;
  try {
    [rows, run] = await Promise.all([feedList(feed), lastGoodRun()]);
    activity = await activityFor(rows.map((r) => r.story.hnId));
  } catch { failed = true; }
  const digested = rows.filter((r) => !!r.digest?.oneLiner).length;
  const lastRun = run?.finishedAt ?? null;
  if (!failed && shouldKick(lastRun, new Date())) after(() => kickRefresh());
  return (
    <>
      <Header active={feed} lastRun={lastRun} />
      <main id="main" className="wrap">
        {lastRun && minutesSince(lastRun) > 120 && (
          <p className="banner" role="status">Showing older data. The last successful refresh was over 2 hours ago.</p>
        )}
        <div style={{ display: "flex", alignItems: "flex-end", gap: "16px 28px", flexWrap: "wrap", padding: "32px 0 18px" }}>
          <div style={{ marginRight: "auto" }}>
            <h1 className="disp" style={{ margin: 0, fontSize: 32, lineHeight: 1.15, letterSpacing: "-.02em" }}>{COPY[feed].h}</h1>
            <p className="muted" style={{ margin: "6px 0 0" }}>{COPY[feed].p}</p>
          </div>
          {rows.length > 0 && (
            <p className="mono" style={{ margin: 0, fontSize: 12.5 }}>
              <strong>{digested} of {rows.length} digested</strong>
            </p>
          )}
        </div>
        {failed || rows.length === 0 ? (
          <p className="panel muted" role="status">{failed ? "The story list is unavailable right now. Try again in a few minutes." : "No stories yet. The first refresh has not finished."}</p>
        ) : (
          <ol style={{ listStyle: "none", margin: 0, padding: 0, borderTop: "1px solid var(--line)" }}>
            {rows.map((r) => (
              <StoryRow key={r.story.hnId} story={r.story} digest={r.digest} rank={r.rank} activity={activity.get(r.story.hnId)} />
            ))}
          </ol>
        )}
        <p className="mono muted" style={{ fontSize: 12, padding: "24px 0 48px" }}>Order matches news.ycombinator.com at the time of the last refresh.</p>
      </main>
    </>
  );
}
