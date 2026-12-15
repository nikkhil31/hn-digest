import type { Activity } from "@/lib/db/queries";

const TAGS: Record<string, { hint: string; icon: React.ReactNode }> = {
  Early: { hint: "Young thread, still filling in.", icon: <path d="M3 13c0-4 3-7 7-7M3 13h0M7 13c0-2 1-4 3-5" /> },
  Deep: { hint: "Long chains of replies.", icon: <path d="M3 5h9l-2.5-2.5M13 11H4l2.5 2.5" /> },
  "Wide and flat": { hint: "Many top-level replies, little back-and-forth.", icon: <path d="M2 4h12M2 8h12M2 12h12" /> },
  Steady: { hint: "Even pace, no big spikes.", icon: <path d="M1.5 8h3l2-3 3 6 2-3h3" /> },
};

function span(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 1) return "0m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 48) return r && h < 10 ? `${h}h ${r}m` : `${h}h`;
  return `${Math.round(h / 24)}d`;
}
const plural = (n: number, w: string) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;

/**
 * Comment volume over time. Bars and depth are computed from HN timestamps (neutral ink, not AI).
 * The shape label is chosen by the AI, so it alone wears the green AI treatment.
 */
export function ThreadShape({ activity, postedAt, tag: rawTag, full = false }: { activity: Activity; postedAt: Date; tag: string | null; full?: boolean }) {
  // "Contested" is a retired label (it was on every thread): digests made before the change still hold it
  const tag = rawTag === "Contested" ? null : rawTag;
  const { bins, maxDepth, total, first, last } = activity;
  const max = Math.max(...bins, 1);
  const peak = bins.indexOf(max);
  const H = full ? 56 : 36;
  const t0 = first - postedAt.getTime();
  const step = (last - first) / bins.length;
  const rel = (ms: number) => `+${span(Math.max(0, ms))}`;
  const allTie = bins.every((n) => n === bins[0]);
  const alt = `Thread shape: ${plural(total, "comment")} read, from ${rel(t0)} to ${rel(last - postedAt.getTime())} after posting, `
    + (allTie ? "" : `busiest ${rel(first - postedAt.getTime() + peak * step)} to ${rel(first - postedAt.getTime() + (peak + 1) * step)} with ${plural(max, "comment")}, `)
    + `${plural(maxDepth, "level")} deep${tag ? `, labelled ${tag}` : ""}.`;
  const meta = tag ? TAGS[tag] : undefined;
  return (
    <figure className={`tshape${full ? " full" : ""}`} style={{ margin: 0 }}>
      <figcaption className="mono muted tshape-cap">Thread shape</figcaption>
      <div className="tshape-bars" role="img" aria-label={alt} style={{ height: H }}>
        {bins.map((n, i) => {
          const a = rel(first - postedAt.getTime() + i * step), b = rel(first - postedAt.getTime() + (i + 1) * step);
          const pos = i < 6 ? "l" : "r";
          return (
            <span key={i} className="tb" data-pos={pos} data-tip={`${plural(n, "comment")}\n${a}–${b}`}
              style={{ "--i": n / max, "--d": `${i * 28}ms` } as React.CSSProperties}>
              <span className={`bar${n === 0 ? " zero" : ""}${i === peak && n > 0 ? " peak" : ""}`} style={{ height: n === 0 ? 2 : Math.max(4, Math.round((n / max) * H)) }} />
            </span>
          );
        })}
      </div>
      <div className="mono muted tshape-axis" aria-hidden="true"><span>{rel(t0)}</span><span>{rel(last - postedAt.getTime())}</span></div>
      <div className="tshape-meta">
        {tag && (
          <span className="shape-tag" title="Shape label chosen by the AI">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{meta?.icon ?? TAGS.Steady.icon}</svg>
            {tag}
          </span>
        )}
        <span className="mono muted tshape-depth">
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 3h6M5 8h6M8 13h6" /></svg>
          {maxDepth} {maxDepth === 1 ? "level" : "levels"} deep
        </span>
      </div>
      {full && (
        <p className="muted tshape-legend">
          {meta && <>{meta.hint} </>}Each bar is one slice of the thread&apos;s lifetime; taller and stronger means more comments. Bars are counted from HN timestamps. Only the label is AI-chosen.
        </p>
      )}
    </figure>
  );
}
