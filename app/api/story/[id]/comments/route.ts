import { NextResponse } from "next/server";
import { storyThread } from "@/lib/db/queries";
import { toTree } from "@/lib/comments";

// The full thread, loaded when a reader asks for it (issue #48). Kept out of the story page because it is a copy of
// the HN thread, and out of ISR because the CDN header below costs no ISR writes (issue #42).
export const dynamic = "force-dynamic";

const reply = (body: unknown, status: number, cache: string) =>
  NextResponse.json(body, { status, headers: { "cache-control": cache, "x-robots-tag": "noindex" } });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const raw = (await params).id;
  const id = Number(raw);
  // Postgres integer range: anything above it is not a story and would be a database error
  if (!/^\d+$/.test(raw) || id <= 0 || id > 2147483647) return reply({ error: "bad story id" }, 400, "public, s-maxage=3600");
  try {
    const { comments, cited } = await storyThread(id);
    if (comments.length === 0) return reply({ error: "no comments" }, 404, "public, s-maxage=60");
    return reply({ comments: toTree(comments, cited) }, 200, "public, max-age=60, s-maxage=1800, stale-while-revalidate=86400");
  } catch {
    return reply({ error: "comments unavailable" }, 503, "no-store");
  }
}
