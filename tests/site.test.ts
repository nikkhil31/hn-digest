import { describe, it, expect } from "vitest";
import { storyTitle, TITLE_MAX } from "@/lib/site";

describe("storyTitle", () => {
  it.each([
    ["short title kept whole", "Apple's password reset is offline", "Apple's password reset is offline: summary and HN discussion"],
    ["extra spaces collapsed", "  Rust   1.90  ", "Rust 1.90: summary and HN discussion"],
    ["long title cut at a word", "Show HN: I built a tool that summarizes Hacker News threads with AI", "Show HN: I built a tool that…: summary and HN discussion"],
    ["trailing punctuation dropped before the cut", "Ask HN: What, if anything, should replace cron jobs in 2026, really?", "Ask HN: What, if anything, should…: summary and HN discussion"],
    ["one long word is cut mid-word", "Supercalifragilisticexpialidocious-and-then-some-more-words", "Supercalifragilisticexpialidocious-an…: summary and HN discussion"],
  ])("%s", (_name, input, want) => {
    expect(storyTitle(input)).toBe(want);
  });

  it("never goes past TITLE_MAX", () => {
    for (let n = 1; n < 200; n += 7) expect(storyTitle("word ".repeat(n)).length).toBeLessThanOrEqual(TITLE_MAX);
  });
});
