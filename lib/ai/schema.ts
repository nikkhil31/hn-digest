import { z } from "zod";

export const digestSchema = z.object({
  one_liner: z.string().min(1).max(220),
  article_tldr: z.string().max(900).nullable().optional(),
  key_points: z.array(z.string().max(300)).max(6).default([]),
  camps: z
    .array(z.object({
      title: z.string().min(1).max(80),
      share: z.number().min(0).max(100),
      summary: z.string().min(1).max(500),
      cited_comment_ids: z.array(z.number().int()).max(6).default([]),
    }))
    .max(4)
    .default([]),
  disagreements: z
    .array(z.object({ topic: z.string().max(120), a: z.string().max(300), b: z.string().max(300) }))
    .max(3)
    .default([]),
  shape_tag: z.enum(["Early", "Contested", "Wide and flat", "Steady"]).default("Steady"),
});
export type RawDigest = z.infer<typeof digestSchema>;

export type CleanDigest = {
  oneLiner: string;
  articleTldr: string | null;
  keyPoints: string[];
  camps: { title: string; share: number; summary: string; citedCommentIds: number[] }[];
  disagreements: { topic: string; a: string; b: string }[];
  shapeTag: string;
};

/** Validate citations against real comment ids, drop bad ones, renormalise shares to 100. */
export function cleanDigest(raw: RawDigest, validIds: Set<number>): CleanDigest {
  let camps = raw.camps
    .map((c) => ({
      title: c.title, share: c.share, summary: c.summary,
      citedCommentIds: c.cited_comment_ids.filter((id) => validIds.has(id)),
    }))
    .filter((c) => c.citedCommentIds.length > 0);
  if (camps.length < 2) camps = []; // a single "camp" is not a split; save without camps
  const total = camps.reduce((s, c) => s + c.share, 0);
  if (camps.length && total > 0) {
    camps = camps.map((c) => ({ ...c, share: Math.round((c.share / total) * 100) }));
    const diff = 100 - camps.reduce((s, c) => s + c.share, 0);
    camps[0].share += diff;
  }
  return {
    oneLiner: raw.one_liner,
    articleTldr: raw.article_tldr ?? null,
    keyPoints: raw.key_points,
    camps,
    disagreements: camps.length ? raw.disagreements : [],
    shapeTag: raw.shape_tag,
  };
}
