import { fetchJson } from "../http";

export type AlgoliaNode = {
  id: number; author?: string | null; text?: string | null; created_at_i?: number;
  parent_id?: number | null; type?: string; children?: AlgoliaNode[];
};
export type FlatComment = {
  hnId: number; parentId: number | null; author: string | null; text: string; createdAt: Date; depth: number; dead: boolean;
};

/** Flatten an Algolia item tree to rows with depth (top-level comments are depth 0). Deleted/empty nodes are dropped, with their subtrees promoted no further (a dead parent hides its replies). */
export function flattenComments(root: AlgoliaNode): FlatComment[] {
  const out: FlatComment[] = [];
  const walk = (nodes: AlgoliaNode[], parentId: number, depth: number) => {
    for (const n of nodes) {
      if (n.type && n.type !== "comment") continue;
      if (n.author == null || n.text == null || n.text === "") continue; // deleted or dead
      out.push({
        hnId: n.id, parentId, author: n.author, text: n.text,
        createdAt: new Date((n.created_at_i ?? 0) * 1000), depth, dead: false,
      });
      if (n.children?.length) walk(n.children, n.id, depth + 1);
    }
  };
  walk(root.children ?? [], root.id, 0);
  return out;
}

export async function fetchComments(storyId: number): Promise<FlatComment[]> {
  const tree = await fetchJson<AlgoliaNode>(`https://hn.algolia.com/api/v1/items/${storyId}`, { timeoutMs: 12000 });
  return flattenComments(tree);
}
