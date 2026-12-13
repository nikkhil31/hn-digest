import Link from "next/link";
import type { DigestRow, StoryRow as Story } from "@/lib/db/queries";
import { age, CAMP_CLASS, CAMP_LETTERS } from "@/lib/format";

type Activity = { bins: number[]; maxDepth: number; total: number } | undefined;

export function StoryRow({ story, digest, rank, activity }: { story: Story; digest: DigestRow | null; rank: number; activity: Activity }) {
  const href = `/s/${story.hnId}`;
  const camps = digest?.status === "ready" || digest?.status === "article_unreadable" ? digest.camps ?? [] : [];
  const ready = !!digest?.oneLiner;
  const max = activity ? Math.max(...activity.bins, 1) : 1;
  return (
    <li className="row">
      <div className="mono" style={{ textAlign: "right", fontSize: 18, fontWeight: 500, lineHeight: "25px" }}>{rank}</div>
      <div style={{ minWidth: 0 }}>
        <h2 className="disp"><Link className="tl" href={href}>{story.title}</Link></h2>
        <p className="meta mono">
          {story.domain && <span>{story.domain}</span>}
          <span>{story.points} points</span>
          <Link className="u" href={href}>{story.commentCount} comments</Link>
          {story.author && <span>by {story.author}</span>}
          <span>{age(story.createdAt)}</span>
        </p>
        {ready ? (
          <div className="ai-card" style={{ marginTop: 12, maxWidth: "78ch" }}>
            <p className="ai-kicker">AI digest{camps.length > 0 ? ` · ${camps.length} camps` : ""}</p>
            <p className="ai-text" style={{ margin: "4px 0 0" }}>{digest!.oneLiner}</p>
            {camps.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px 14px", marginTop: 10 }}>
                <div aria-hidden="true" style={{ display: "flex", gap: 2, width: 220, height: 6 }}>
                  {camps.map((c, i) => <span key={i} className={CAMP_CLASS[i]} style={{ width: `${c.share}%`, borderRadius: 2 }} />)}
                </div>
                <p className="muted" style={{ margin: 0, display: "flex", flexWrap: "wrap", gap: "4px 14px", fontSize: 13 }}>
                  {camps.map((c, i) => (
                    <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <span className={`chip ${CAMP_CLASS[i]}`}>{CAMP_LETTERS[i]}</span>{c.title} {c.share}%
                    </span>
                  ))}
                </p>
              </div>
            )}
          </div>
        ) : story.commentCount === 0 ? (
          <p className="muted" style={{ margin: "10px 0 0" }}>No comments yet</p>
        ) : digest?.status === "failed" ? (
          <p className="muted" style={{ margin: "10px 0 0" }}><span className="ailabel neutral" style={{ marginRight: 8 }}>Digest unavailable</span>Will retry on the next refresh.</p>
        ) : (
          <div aria-busy="true" style={{ marginTop: 10, maxWidth: "74ch", display: "flex", flexDirection: "column", gap: 8 }}>
            <p className="muted" style={{ margin: 0 }}><span className="ailabel neutral" style={{ marginRight: 8 }}>{digest || story.commentCount >= 5 ? "Digest queued" : "Not enough discussion yet"}</span></p>
            <div className="sk" style={{ width: "88%" }} />
          </div>
        )}
      </div>
      <div className="shape">
        {activity && digest?.shapeTag ? (
          <>
            <p className="mono muted" style={{ margin: "0 0 6px", fontSize: 11.5 }}>Thread shape</p>
            <div aria-hidden="true" style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 32 }}>
              {activity.bins.map((n, i) => <span key={i} className="bar" style={{ height: Math.max(2, Math.round((n / max) * 32)) }} />)}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
              <span className="tag">{digest.shapeTag}</span>
              <span className="mono muted" style={{ fontSize: 12 }}>depth {activity.maxDepth}</span>
            </div>
          </>
        ) : null}
      </div>
    </li>
  );
}
