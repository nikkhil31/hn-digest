import { describe, it, expect } from "vitest";
import { shareTargets } from "@/lib/share";

const url = "https://hndigest.app/s/123";

describe("shareTargets", () => {
  it("builds all targets with the canonical url and no tracking params", () => {
    const t = shareTargets({ url, title: "A & B? #1", text: "One line" });
    expect(t.map((x) => x.id)).toEqual(["x", "linkedin", "whatsapp", "reddit", "email"]);
    for (const x of t) expect(decodeURIComponent(x.href)).toContain(url);
    for (const x of t) expect(x.href).not.toMatch(/utm_/);
  });
  it("encodes the title so it cannot break out of the query", () => {
    const x = shareTargets({ url, title: "A & B? #1" }).find((s) => s.id === "x")!;
    expect(x.href).toContain("text=A%20%26%20B%3F%20%231");
    expect(new URL(x.href).searchParams.get("text")).toBe("A & B? #1");
  });
  it("puts the one-liner in the email body only when given", () => {
    const withText = shareTargets({ url, title: "T", text: "Line" }).find((s) => s.id === "email")!;
    expect(new URL(withText.href.replace("mailto:", "http://x/")).searchParams.get("body")).toBe(`Line\n\n${url}`);
    const without = shareTargets({ url, title: "T" }).find((s) => s.id === "email")!;
    expect(new URL(without.href.replace("mailto:", "http://x/")).searchParams.get("body")).toBe(url);
  });
});
