import { stripHtml } from "@/lib/ai/select";
export function age(from: Date, now = new Date()): string {
  const m = Math.max(0, Math.round((now.getTime() - from.getTime()) / 60000));
  if (m < 60) return `${Math.max(m, 1)} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}
export const CAMP_LETTERS = ["A", "B", "C", "D"] as const;
export const CAMP_CLASS = ["cA", "cB", "cC", "cD"] as const;
export function minutesSince(d: Date): number {
  return Math.round((Date.now() - d.getTime()) / 60000);
}

/** One-line plain-text preview of a comment's HTML, cut at a word boundary. */
export function snippet(html: string, max = 120): string {
  const t = stripHtml(html);
  if (t.length <= max) return t;
  return t.slice(0, max).replace(/\s+\S*$/, "") + "…";
}
