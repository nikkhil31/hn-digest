import { ImageResponse } from "next/og";
import { storyCard } from "@/lib/db/queries";
import { SITE_NAME } from "@/lib/site";

export const alt = "HN Digest story card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
// /api/refresh revalidates the card when its digest changes.
export const revalidate = 604800;
export const dynamicParams = true;
export async function generateStaticParams() { return []; }

// A database error must fail the request, not be cached for a week as the generic card.
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const d = Number.isInteger(id) && id > 0 ? await storyCard(id) : null;
  const title = d?.title ?? SITE_NAME;
  const line = d?.oneLiner ?? "";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 70, background: "#fafaf7", color: "#111" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 32, fontWeight: 700 }}>
          <div style={{ background: "#ff6600", color: "#fff", padding: "2px 12px", marginRight: 14, borderRadius: 8 }}>HN</div>{SITE_NAME}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 56, fontWeight: 700, lineHeight: 1.15 }}>{title.slice(0, 120)}</div>
          {line && <div style={{ fontSize: 32, marginTop: 28, color: "#1d6b3a", lineHeight: 1.3 }}>{line.slice(0, 220)}</div>}
        </div>
        <div style={{ fontSize: 24, color: "#555" }}>AI digest · from Hacker News</div>
      </div>
    ),
    size,
  );
}
