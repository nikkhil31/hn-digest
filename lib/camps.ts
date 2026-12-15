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

/** With counts, at least this many comments must be placed in camps to size them; 3 comments make a fake-looking 67/33. */
export const MIN_PLACED = 10;

export type CampDisplay =
  /** `basis` is how many comments the shares rest on (null for digests made before counts existed). */
  | { mode: "percent"; label: ReturnType<typeof splitLabel>; basis: number | null; read: number }
  | { mode: "counts"; read: number; placed: number; reason: "few-read" | "few-placed" }
  | { mode: "hidden" };

/**
 * How the camps are shown. Tiny threads (under MIN_SPLIT_COMMENTS read) never get percentages. Bigger ones do when
 * enough comments were placed in camps to rest the shares on; otherwise plain counts with the reason.
 */
export function campDisplay(camps: Camp[], commentsRead: number | null | undefined): CampDisplay {
  const read = commentsRead ?? 0;
  const counted = camps.length > 0 && camps.every((c) => typeof c.count === "number");
  const placed = counted ? camps.reduce((s, c) => s + (c.count ?? 0), 0) : 0;
  const sized = camps.some((c) => c.share > 0);
  if (read < MIN_SPLIT_COMMENTS) return counted ? { mode: "counts", read, placed, reason: "few-read" } : { mode: "hidden" };
  if (!counted) return sized ? { mode: "percent", label: splitLabel(camps.map((c) => c.share)), basis: null, read } : { mode: "hidden" };
  if (placed >= MIN_PLACED && sized) return { mode: "percent", label: splitLabel(camps.map((c) => c.share)), basis: placed, read };
  return { mode: "counts", read, placed, reason: "few-placed" };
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
