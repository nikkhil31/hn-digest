import type { KeyPoint } from "@/lib/db/schema";

/** Key points as a scannable list: bold lead, then one sentence. Older digests stored plain strings. */
export function KeyPoints({ points }: { points: KeyPoint[] }) {
  if (!points.length) return null;
  return (
    <ul className="ai-points ai-text">
      {points.map((k, i) =>
        typeof k === "string"
          ? <li key={i}>{k}</li>
          // a lead may end in "?", "!" or "…" (trimmed to fit); only add the full stop when it has none
          : <li key={i}><strong>{/[.?!…]$/.test(k.lead) ? k.lead : `${k.lead}.`}</strong> {k.text}</li>,
      )}
    </ul>
  );
}
