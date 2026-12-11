export type SelComment = { hnId: number; parentId: number | null; depth: number; text: string; author: string | null; dead?: boolean };

export const MAX_COMMENTS = 150;
export const MAX_DEPTH = 4; // depth 0 = top-level; read depths 0..4
export const MAX_CHARS = 800;

export function stripHtml(html: string): string {
  return html
    .replace(/<p>/gi, "\n").replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x2F;/g, "/").replace(/&#x27;/g, "'").replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}

/** Breadth-first pick: depth 0 first, then depth 1, ... up to MAX_DEPTH and MAX_COMMENTS. Input order within a depth is kept. */
export function selectComments(all: SelComment[], max = MAX_COMMENTS, maxDepth = MAX_DEPTH) {
  const picked = all
    .filter((c) => !c.dead && c.depth <= maxDepth && c.text.trim() !== "")
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.depth - b.c.depth || a.i - b.i)
    .slice(0, max)
    .map(({ c }) => ({ ...c, text: stripHtml(c.text).slice(0, MAX_CHARS) }));
  return picked.filter((c) => c.text !== "");
}
