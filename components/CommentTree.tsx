import type { TreeComment } from "@/lib/comments";
import { age, CAMP_CLASS, CAMP_LETTERS } from "@/lib/format";

/** The whole thread. Rendered in the browser from /api/story/[id]/comments, never into the story page's HTML. */
export function CommentTree({ comments }: { comments: TreeComment[] }) {
  const kids = new Map<number | null, TreeComment[]>();
  const byId = new Map(comments.map((c) => [c.id, c]));
  for (const c of comments) {
    const key = c.parent !== null && byId.has(c.parent) ? c.parent : null;
    (kids.get(key) ?? kids.set(key, []).get(key)!).push(c);
  }
  // comments on the path to a cited one stay open, so "jump to comment" lands on visible text
  const openPath = new Set<number>();
  for (const c of comments) {
    if (!c.cited) continue;
    let p = c.parent;
    for (let i = 0; p !== null && i < 50 && byId.has(p) && !openPath.has(p); i++) { openPath.add(p); p = byId.get(p)!.parent; }
  }
  const replies = new Map<number, number>();
  const countReplies = (id: number, depth = 0): number => {
    const known = replies.get(id);
    if (known !== undefined) return known;
    const n = depth > 40 ? 0 : (kids.get(id) ?? []).reduce((s, k) => s + 1 + countReplies(k.id, depth + 1), 0);
    replies.set(id, n);
    return n;
  };
  const render = (parent: number | null, depth: number): React.ReactNode => {
    const list = kids.get(parent);
    if (!list || depth > 40) return null;
    return (
      <ul className={depth === 0 ? "tree" : undefined}>
        {list.map((c) => (
          <li key={c.id} id={`c${c.id}`}>
            <details open={depth < 2 || openPath.has(c.id) || !!c.cited} className="comment">
              <summary>
                <CommentMeta author={c.author} at={new Date(c.at)} camp={c.camp} cited={c.cited} />
                {countReplies(c.id) > 0 && <span className="muted replies">+{countReplies(c.id)} {countReplies(c.id) === 1 ? "reply" : "replies"}</span>}
                <span className="snip">{c.snip}</span>
              </summary>
              <div className={`body${c.cited ? " cited" : ""}`} dangerouslySetInnerHTML={{ __html: c.html }} />
              <a className="muted onhn" href={hnItem(c.id)}>on HN ↗</a>
              {render(c.id, depth + 1)}
            </details>
          </li>
        ))}
      </ul>
    );
  };
  return <>{render(null, 0)}</>;
}

export const hnItem = (id: number) => `https://news.ycombinator.com/item?id=${id}`;

export function CommentMeta({ author, at, camp, cited }: { author: string | null; at: Date; camp?: number; cited?: boolean }) {
  return (
    <>
      <span className="mono">{author ?? "[unknown]"}</span>
      <span className="muted">{age(at)}</span>
      {camp !== undefined && camp < 4 && <span className={`chip ${CAMP_CLASS[camp]}`} title={`Camp ${CAMP_LETTERS[camp]}`}>{CAMP_LETTERS[camp]}</span>}
      {cited && <span className="ailabel">cited in digest</span>}
    </>
  );
}
