import type { comments as commentsTable } from "@/lib/db/schema";
import { cleanCommentHtml } from "@/lib/sanitize";
import { age, CAMP_CLASS, CAMP_LETTERS } from "@/lib/format";

type C = typeof commentsTable.$inferSelect;

export function CommentTree({ comments, campOf, citedIds }: { comments: C[]; campOf: Map<number, number>; citedIds: Set<number> }) {
  const kids = new Map<number | null, C[]>();
  const ids = new Set(comments.map((c) => c.hnId));
  for (const c of comments) {
    const key = c.parentId !== null && ids.has(c.parentId) ? c.parentId : null;
    (kids.get(key) ?? kids.set(key, []).get(key)!).push(c);
  }
  const render = (parent: number | null, depth: number): React.ReactNode => {
    const list = kids.get(parent);
    if (!list || depth > 40) return null;
    return (
      <ul className={depth === 0 ? "tree" : undefined}>
        {list.map((c) => {
          const camp = campOf.get(c.hnId);
          return (
            <li key={c.hnId} id={`c${c.hnId}`}>
              <details open={depth < 2} className="comment">
                <summary>
                  <span className="mono">{c.author ?? "[unknown]"}</span>
                  <a className="muted" href={`https://news.ycombinator.com/item?id=${c.hnId}`} title="Open this comment on Hacker News">{age(c.createdAt)}</a>
                  {camp !== undefined && camp < 4 && <span className={`chip ${CAMP_CLASS[camp]}`} title={`Camp ${CAMP_LETTERS[camp]}`}>{CAMP_LETTERS[camp]}</span>}
                  {citedIds.has(c.hnId) && <span className="ailabel">cited in digest</span>}
                </summary>
                <div className={`body${citedIds.has(c.hnId) ? " cited" : ""}`} dangerouslySetInnerHTML={{ __html: cleanCommentHtml(c.text) }} />
                {render(c.hnId, depth + 1)}
              </details>
            </li>
          );
        })}
      </ul>
    );
  };
  return <>{render(null, 0)}</>;
}
