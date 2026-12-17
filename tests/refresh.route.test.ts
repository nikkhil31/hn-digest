import { describe, it, expect, beforeEach, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { GET } from "@/app/api/refresh/route";
import { runRefresh } from "@/lib/refresh/run";
import { LIST_PATHS } from "@/lib/refresh/revalidate";

const afterTasks: Array<() => Promise<void>> = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<void>) => { afterTasks.push(fn); } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/refresh/run", () => ({ claimRun: async () => 1, releaseRun: async () => {}, runRefresh: vi.fn() }));

const SECRET = "s".repeat(32);
async function refresh() {
  await GET(new Request("http://x/api/refresh", { headers: { authorization: `Bearer ${SECRET}` } }));
  await afterTasks[0]();
  return vi.mocked(revalidatePath).mock.calls;
}

describe("/api/refresh revalidation", () => {
  beforeEach(() => {
    afterTasks.length = 0;
    vi.mocked(revalidatePath).mockClear();
    vi.stubEnv("REFRESH_SECRET", SECRET);
    vi.stubEnv("GEMINI_API_KEY", "k");
  });

  it("revalidates the changed story and its share card", async () => {
    vi.mocked(runRefresh).mockResolvedValue({ storiesSeen: 1, digestsMade: 1, aiCalls: 1, errors: [], ok: true, changedIds: [5] });
    expect(await refresh()).toEqual([...LIST_PATHS, "/s/5", "/s/5/opengraph-image"].map((p) => [p]));
  });

  it("still revalidates the list pages when the run throws", async () => {
    vi.mocked(runRefresh).mockRejectedValue(new Error("db down"));
    expect(await refresh()).toEqual(LIST_PATHS.map((p) => [p]));
  });
});
