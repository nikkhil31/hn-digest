import type { comments as commentsTable } from "@/lib/db/schema";
import { cleanCommentHtml } from "@/lib/sanitize";
import { excerpt } from "@/lib/comments";
import { CommentMeta, hnItem } from "./CommentTree";

type C = typeof commentsTable.$inferSelect;

/** The comments the digest cites, the only ones in the page itself. Long ones are cut; `data-full` opens the thread there. */
export function CitedComments({ comments, campOf }: { comments: C[]; campOf: Map<number, number> }) {
  return (
    <ul className="tree">
      {comments.map((c) => {
        const cut = excerpt(c.text);
        return (
          <li key={c.hnId} id={`c${c.hnId}`} className="comment">
            <p className="comment-meta"><CommentMeta author={c.author} at={c.createdAt} camp={campOf.get(c.hnId)} /></p>
            {cut
              ? <div className="body">{cut}</div>
              : <div className="body" dangerouslySetInnerHTML={{ __html: cleanCommentHtml(c.text) }} />}
            {/* a real link, so it still works without JavaScript */}
            {cut
              ? <a className="onhn full" href={hnItem(c.hnId)} data-full={c.hnId}>Read full comment<span className="sr-only"> by {c.author ?? "unknown"}</span></a>
              : <a className="muted onhn" href={hnItem(c.hnId)}>on HN ↗</a>}
          </li>
        );
      })}
    </ul>
  );
}
