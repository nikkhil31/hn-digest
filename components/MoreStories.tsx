import Link from "next/link";
import type { StoryLink } from "@/lib/db/queries";
import { storyPath } from "@/lib/site";

type Props = { prev: StoryLink | null; next: StoryLink | null; sameDay: StoryLink[]; day: Date };

/** Links from a story page to other stories: its neighbours on the front page and more from the same day. */
export function MoreStories({ prev, next, sameDay, day }: Props) {
  if (!prev && !next && sameDay.length === 0) return null;
  const dayLabel = day.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <nav aria-label="More stories" style={{ marginTop: 32 }}>
      {(prev || next) && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          {prev && <Neighbour story={prev} label="← Previous on the front page" />}
          {next && <Neighbour story={next} label="Next on the front page →" align="end" />}
        </div>
      )}
      {sameDay.length > 0 && (
        <section aria-labelledby="more-h" style={{ marginTop: prev || next ? 28 : 0 }}>
          <h2 id="more-h" className="disp" style={{ fontSize: 22, margin: "0 0 8px" }}>More from {dayLabel}</h2>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, borderTop: "1px solid var(--line)" }}>
            {sameDay.map((s) => (
              <li key={s.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}>
                <Link className="tl" href={storyPath(s.id)} style={{ fontWeight: 600 }}>{s.title}</Link>
                {s.oneLiner && <p className="ai-text" style={{ margin: "4px 0 0", fontSize: 15 }}>{s.oneLiner}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </nav>
  );
}

function Neighbour({ story, label, align }: { story: StoryLink; label: string; align?: "end" }) {
  return (
    <Link className="panel tl" href={storyPath(story.id)} style={{ display: "block", padding: "14px 16px", textAlign: align === "end" ? "right" : undefined }}>
      <span className="mono muted" style={{ display: "block", fontSize: 12 }}>{label}{story.rank ? ` · #${story.rank}` : ""}</span>
      <span style={{ display: "block", marginTop: 4, fontWeight: 600 }}>{story.title}</span>
    </Link>
  );
}
