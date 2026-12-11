import { NextResponse } from "next/server";
import { lastGoodRun, usageToday } from "@/lib/db/queries";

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
    });
  } catch {
    return NextResponse.json({ error: "database unavailable" }, { status: 503 });
  }
}
