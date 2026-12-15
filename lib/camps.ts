import type { Camp } from "@/lib/db/schema";

/** Below this many comments read, a split is noise: 2 of 3 comments is not "66/34". */
export const MIN_SPLIT_COMMENTS = 15;

/** Describe how lopsided a split is, from camp shares alone (so it also works for digests made before counts existed). */
export function splitLabel(shares: number[]): "Mostly agree" | "Leaning" | "Split" {
  const s = [...shares].sort((a, b) => b - a);
  const top = s[0] ?? 0, second = s[1] ?? 0;
  if (top >= 65) return "Mostly agree";
  if (top - second >= 20) return "Leaning";
  return "Split";
}

export type CampDisplay =
  | { mode: "percent"; label: ReturnType<typeof splitLabel> }
  | { mode: "counts"; read: number }
  | { mode: "hidden" };

/**
 * How the camps are shown, given what the digest read. Percentages only with enough comments; with fewer, plain
 * counts when we have them, otherwise nothing but a "too few comments" note.
 */
export function campDisplay(camps: Camp[], commentsRead: number | null | undefined): CampDisplay {
  const read = commentsRead ?? 0;
  const counted = camps.length > 0 && camps.every((c) => typeof c.count === "number");
  const listed = counted ? camps.reduce((s, c) => s + (c.count ?? 0), 0) : 0;
  // with counts, the comments actually placed in camps must reach the threshold too, not just the comments read
  const enough = counted ? read >= MIN_SPLIT_COMMENTS && listed >= MIN_SPLIT_COMMENTS : read >= MIN_SPLIT_COMMENTS;
  if (enough && camps.some((c) => c.share > 0)) return { mode: "percent", label: splitLabel(camps.map((c) => c.share)) };
  if (counted) return { mode: "counts", read };
  return { mode: "hidden" };
}

/** Largest-remainder rounding: integer shares that always sum to exactly 100. */
export function sharesFromCounts(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total <= 0) return counts.map(() => 0);
  const raw = counts.map((c) => (c / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (const { i } of order) { if (left-- <= 0) break; out[i]++; }
  return out;
}
