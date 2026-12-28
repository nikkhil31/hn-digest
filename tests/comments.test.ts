import { describe, it, expect } from "vitest";
import { campMap, campQuote, excerpt, EXCERPT_CHARS, ownWords, toTree } from "@/lib/comments";

const row = (hnId: number, text: string, parentId: number | null = null) => ({ hnId, parentId, author: `u${hnId}`, text, createdAt: new Date(1000) });

describe("toTree", () => {
  it("sanitises the text and marks cited comments with their first camp", () => {
    const [a, b] = toTree([row(1, 'hi<script>alert(1)</script><img src=x onerror=y>'), row(2, "plain", 1)], [{ commentId: 1, campIndex: 0 }, { commentId: 1, campIndex: 2 }]);
    expect(a).toEqual({ id: 1, parent: null, author: "u1", at: 1000, html: "hi", snip: expect.any(String), camp: 0, cited: true });
    expect(b).toMatchObject({ id: 2, parent: 1 });
    expect(b).not.toHaveProperty("cited");
  });
  it("campMap keeps the first camp", () => {
    expect(campMap([{ commentId: 5, campIndex: 1 }, { commentId: 5, campIndex: 3 }]).get(5)).toBe(1);
  });
});

describe("excerpt", () => {
  it("leaves short comments whole and cuts long ones", () => {
    expect(excerpt("short <i>one</i>")).toBeNull();
    const cut = excerpt("word ".repeat(200))!;
    expect(cut.length).toBeLessThanOrEqual(EXCERPT_CHARS + 1);
    expect(cut.endsWith("…")).toBe(true);
  });
});

describe("camp quotes", () => {
  it("never puts a quoted person's words in the commenter's mouth", () => {
    expect(ownWords("&gt; They said this<p>I disagree")).toBe("I disagree");
    expect(ownWords("<i>&gt; They said this</i><p>I disagree")).toBe("I disagree");
    expect(ownWords("&gt; only a quote")).toBeNull();
  });
  it("prefers a cited comment with something to say, and skips missing ones", () => {
    const by = new Map([[1, row(1, "Yes.")], [2, row(2, "This is a long enough sentence to be a useful quote.")]]);
    expect(campQuote([9, 1, 2], by)?.id).toBe(2);
    expect(campQuote([1], by)?.text).toBe("Yes.");
    expect(campQuote([9], by)).toBeNull();
  });
});
