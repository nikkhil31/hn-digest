import { cleanCommentHtml } from "@/lib/sanitize";
import { snippet } from "@/lib/format";

/** What the browser needs to draw one comment. `html` is already sanitised. */
export type TreeComment = { id: number; parent: number | null; author: string | null; at: number; html: string; snip: string; camp?: number; cited?: true };
type Row = { hnId: number; parentId: number | null; author: string | null; text: string; createdAt: Date };
type Tag = { commentId: number; campIndex: number };

/** First camp of each cited comment. */
export function campMap(tags: Tag[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const t of tags) if (!m.has(t.commentId)) m.set(t.commentId, t.campIndex);
  return m;
}

export function toTree(rows: Row[], tags: Tag[]): TreeComment[] {
  const campOf = campMap(tags);
  return rows.map((c) => {
    const camp = campOf.get(c.hnId);
    return {
      id: c.hnId, parent: c.parentId, author: c.author, at: c.createdAt.getTime(),
      html: cleanCommentHtml(c.text), snip: snippet(c.text),
      ...(camp !== undefined && { camp, cited: true as const }),
    };
  });
}

/** Longest cited comment shown in full on the story page; the rest are cut, so the page stays mostly our own text. */
export const EXCERPT_CHARS = 320;

/** The cut text of a long comment, or null when the comment is short enough to show whole. */
export function excerpt(html: string): string | null {
  const cut = snippet(html, EXCERPT_CHARS);
  return cut === snippet(html, Infinity) ? null : cut;
}

/** A comment's own words for a pull quote. Paragraphs starting with ">" quote someone else, so they are left out. */
export function ownWords(html: string, max = 180): string | null {
  const own = html.split(/<p>/i).filter((p) => !/^\s*(<i>\s*)?(&gt;|>)/i.test(p)).join("<p>");
  return snippet(own, max) || null;
}

/** One quote for a camp: the first cited comment with a full sentence or so to say, else any with text. */
export function campQuote(ids: number[], byId: Map<number, Pick<Row, "author" | "text">>): { id: number; author: string | null; text: string } | null {
  const found = ids.flatMap((id) => {
    const c = byId.get(id);
    const text = c && ownWords(c.text);
    return c && text ? [{ id, author: c.author, text }] : [];
  });
  return found.find((q) => q.text.length >= 40) ?? found[0] ?? null;
}
