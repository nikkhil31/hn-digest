import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { setDbForTests } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { storyPage } from "@/lib/db/queries";
import { GET } from "@/app/api/story/[id]/comments/route";

beforeAll(async () => {
  const pg = new PGlite();
  const db = drizzle(pg, { schema });
  for (const f of readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(`drizzle/${f}`, "utf8").split("--> statement-breakpoint")) await pg.exec(stmt);
  }
  setDbForTests(db);
  const createdAt = new Date("2026-12-13T00:00:00Z");
  await db.insert(schema.stories).values([1, 2].map((hnId) => ({ hnId, title: `S${hnId}`, createdAt })));
  await db.insert(schema.comments).values([
    { hnId: 11, storyId: 1, text: "cited text", createdAt },
    { hnId: 12, storyId: 1, parentId: 11, depth: 1, text: "uncited text", createdAt },
    { hnId: 21, storyId: 2, text: "other story", createdAt },
  ]);
  // the second row points at another story's comment: it must not leak into story 1
  await db.insert(schema.commentCamps).values([{ commentId: 11, storyId: 1, campIndex: 0 }, { commentId: 21, storyId: 1, campIndex: 1 }]);
});

const get = (id: string) => GET(new Request("http://x"), { params: Promise.resolve({ id }) });

describe("story page data", () => {
  it("carries the text of cited comments only (issue #48)", async () => {
    const d = (await storyPage(1))!;
    expect(d.comments).toHaveLength(2);
    expect(d.citedComments.map((c) => c.hnId)).toEqual([11]);
    expect(JSON.stringify(d)).not.toContain("uncited text");
  });
});

describe("GET /api/story/[id]/comments", () => {
  it("returns the whole thread, cached and out of search", async () => {
    const r = await get("1");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("s-maxage=1800");
    expect(r.headers.get("x-robots-tag")).toBe("noindex");
    const { comments } = await r.json();
    expect(comments.map((c: { id: number }) => c.id)).toEqual([11, 12]);
    expect(comments[0]).toMatchObject({ camp: 0, cited: true });
  });
  it("rejects bad ids and reports stories without comments", async () => {
    for (const id of ["abc", "0", "-1", "1.5", "99999999999"]) expect((await get(id)).status).toBe(400);
    expect((await get("999")).status).toBe(404);
  });
});
