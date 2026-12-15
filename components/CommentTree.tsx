import type { comments as commentsTable } from "@/lib/db/schema";
import { cleanCommentHtml } from "@/lib/sanitize";
import { age, CAMP_CLASS, CAMP_LETTERS, snippet } from "@/lib/format";

type C = typeof commentsTable.$inferSelect;

export function CommentTree({ comments, campOf, citedIds }: { comments: C[]; campOf: Map<number, number>; citedIds: Set<number> }) {
  const kids = new Map<number | null, C[]>();
  const ids = new Set(comments.map((c) => c.hnId));
  for (const c of comments) {
    const key = c.parentId !== null && ids.has(c.parentId) ? c.parentId : null;
    (kids.get(key) ?? kids.set(key, []).get(key)!).push(c);
  }
  const byId = new Map(comments.map((c) => [c.hnId, c]));
  // comments on the path to a cited one stay open, so "jump to comment" lands on visible text
  const openPath = new Set<number>();
  for (const id of citedIds) {
    let p = byId.get(id)?.parentId ?? null;
    for (let i = 0; p !== null && i < 50 && byId.has(p) && !openPath.has(p); i++) { openPath.add(p); p = byId.get(p)!.parentId; }
  }
  const replies = new Map<number, number>();
  const countReplies = (id: number, depth = 0): number => {
    const known = replies.get(id);
    if (known !== undefined) return known;
    const n = depth > 40 ? 0 : (kids.get(id) ?? []).reduce((s, k) => s + 1 + countReplies(k.hnId, depth + 1), 0);
    replies.set(id, n);
    return n;
  };
  const render = (parent: number | null, depth: number): React.ReactNode => {
    const list = kids.get(parent);
    if (!list || depth > 40) return null;
    return (
      <ul className={depth === 0 ? "tree" : undefined}>
        {list.map((c) => {
          const camp = campOf.get(c.hnId);
          return (
            <li key={c.hnId} id={`c${c.hnId}`}>
              <details open={depth < 2 || openPath.has(c.hnId) || citedIds.has(c.hnId)} className="comment">
                <summary>
                  <span className="mono">{c.author ?? "[unknown]"}</span>
                  <span className="muted">{age(c.createdAt)}</span>
                  {camp !== undefined && camp < 4 && <span className={`chip ${CAMP_CLASS[camp]}`} title={`Camp ${CAMP_LETTERS[camp]}`}>{CAMP_LETTERS[camp]}</span>}
                  {citedIds.has(c.hnId) && <span className="ailabel">cited in digest</span>}
                  {countReplies(c.hnId) > 0 && <span className="muted replies">+{countReplies(c.hnId)} {countReplies(c.hnId) === 1 ? "reply" : "replies"}</span>}
                  <span className="snip">{snippet(c.text)}</span>
                </summary>
                <div className={`body${citedIds.has(c.hnId) ? " cited" : ""}`} dangerouslySetInnerHTML={{ __html: cleanCommentHtml(c.text) }} />
                <a className="muted onhn" href={`https://news.ycombinator.com/item?id=${c.hnId}`}>on HN ↗</a>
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
