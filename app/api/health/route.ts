import { NextResponse } from "next/server";
import { lastGoodRun, usageToday } from "@/lib/db/queries";

// Dynamic, but the CDN caches the answer for 60s so a flood of requests cannot drain the free database quota.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [run, usage] = await Promise.all([lastGoodRun(), usageToday()]);
    return NextResponse.json({
      lastSuccessfulRun: run?.finishedAt ?? null,
      storiesSeen: run?.storiesSeen ?? 0,
      digestsMade: run?.digestsMade ?? 0,
      aiCallsToday: usage.total,
      aiCallsByFeed: usage.byFeed,
    }, { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=60" } });
  } catch {
    return NextResponse.json({ error: "database unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
