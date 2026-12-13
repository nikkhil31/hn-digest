import type { KeyPoint } from "@/lib/db/schema";
import { leadText } from "@/lib/keypoints";

/** Key points as a scannable list: bold lead, then one sentence. Older digests stored plain strings. */
export function KeyPoints({ points }: { points: KeyPoint[] }) {
  if (!points.length) return null;
  return (
    <ul className="ai-points ai-text">
      {points.map((k, i) =>
        typeof k === "string"
          ? <li key={i}>{k}</li>
          : <li key={i}><strong>{leadText(k.lead)}</strong> {k.text}</li>,
      )}
    </ul>
  );
}
