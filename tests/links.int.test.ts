import { describe, it, expect, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { setDbForTests } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { storyLinks } from "@/lib/db/queries";

let db: ReturnType<typeof drizzle<typeof schema>>;

beforeEach(async () => {
  const pg = new PGlite();
  db = drizzle(pg, { schema });
  for (const f of readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(`drizzle/${f}`, "utf8").split("--> statement-breakpoint")) await pg.exec(stmt);
  }
  setDbForTests(db);
});

const DAY = new Date("2026-12-13T00:00:00Z");
const at = (h: number) => new Date(DAY.getTime() + h * 3600_000);
async function story(id: number, createdAt: Date, points: number, digested: boolean) {
  await db.insert(schema.stories).values({ hnId: id, title: `S${id}`, createdAt, points });
  if (digested) await db.insert(schema.digests).values({ storyId: id, status: "ready", oneLiner: `one ${id}` });
}

describe("storyLinks", () => {
  it("links front-page neighbours and digested stories from the same UTC day", async () => {
    await story(1, at(10), 50, true);
    await story(2, at(11), 40, true);
    await story(3, at(12), 30, true);
    await story(4, at(13), 90, true);  // same day, highest points
    await story(5, at(14), 80, false); // same day, no digest: not listed
    await story(6, at(-2), 99, true);  // the day before: not listed
    await story(7, at(25), 99, true);  // the day after: not listed
    await db.insert(schema.feedRanks).values([1, 2, 3].map((storyId, i) => ({ feed: "top" as const, storyId, rank: i + 1 })));

    const l = await storyLinks({ hnId: 2, createdAt: at(11) });
    expect(l.rank).toBe(2);
    expect(l.prev).toMatchObject({ id: 1, rank: 1 });
    expect(l.next).toMatchObject({ id: 3, rank: 3 });
    // neither the story itself nor its neighbours repeat in the list
    expect(l.sameDay.map((s) => s.id)).toEqual([4]);
    expect(l.day.toISOString()).toBe("2026-12-13T00:00:00.000Z");
  });

  it("has no neighbours off the front page, and respects the limit", async () => {
    await story(1, at(1), 10, true);
    for (let id = 10; id < 20; id++) await story(id, at(2), id, true);
    const l = await storyLinks({ hnId: 1, createdAt: at(1) }, 3);
    expect(l.rank).toBeNull();
    expect(l.prev).toBeNull();
    expect(l.next).toBeNull();
    expect(l.sameDay.map((s) => s.id)).toEqual([19, 18, 17]);
  });

  it("first story on the front page has no previous", async () => {
    await story(1, at(1), 10, true);
    await story(2, at(2), 10, true);
    await db.insert(schema.feedRanks).values([{ feed: "top", storyId: 1, rank: 1 }, { feed: "top", storyId: 2, rank: 2 }]);
    const l = await storyLinks({ hnId: 1, createdAt: at(1) });
    expect(l.prev).toBeNull();
    expect(l.next).toMatchObject({ id: 2 });
    expect(l.sameDay).toEqual([]);
  });
});
