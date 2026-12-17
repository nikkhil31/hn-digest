import { describe, it, expect } from "vitest";
import { LIST_PATHS, pathsToRevalidate } from "@/lib/refresh/revalidate";

describe("pathsToRevalidate", () => {
  it("adds each changed story page and its share card once", () => {
    expect(pathsToRevalidate([5, 5, 7])).toEqual([...LIST_PATHS, "/s/5", "/s/5/opengraph-image", "/s/7", "/s/7/opengraph-image"]);
  });
  it("touches no story page when nothing changed", () => {
    expect(pathsToRevalidate([])).toEqual(LIST_PATHS);
  });
});
