import { describe, it, expect } from "vitest";
import { firstIssueText, nextIssueAt, safeTimeZone, scheduleText } from "@/lib/newsletter/schedule";

const sat = new Date("2026-12-19T09:00:00Z"); // a Saturday, before the send
const plain = (s: string) => s.replace(/\s/g, " "); // Intl puts narrow no-break spaces before AM/PM

describe("send times", () => {
  it("finds the next daily and weekly issue", () => {
    expect(nextIssueAt("daily", sat).toISOString()).toBe("2026-12-19T12:00:00.000Z");
    expect(nextIssueAt("daily", new Date("2026-12-19T12:00:00Z")).toISOString()).toBe("2026-12-20T12:00:00.000Z");
    expect(nextIssueAt("weekly", sat).toISOString()).toBe("2026-12-20T12:00:00.000Z");
  });
  it("speaks in the reader's zone", () => {
    expect(plain(firstIssueText("daily", "Asia/Kolkata", sat))).toBe("today at around 5:30 PM");
    expect(plain(firstIssueText("weekly", "America/New_York", sat))).toBe("tomorrow at around 7:00 AM");
    expect(plain(firstIssueText("weekly", "UTC", new Date("2026-12-21T09:00:00Z")))).toBe("on Sunday, Dec 27 at around 12:00 PM UTC");
  });
  it("names the weekday the reader will see", () => {
    expect(plain(scheduleText("Pacific/Auckland", sat))).toBe("Daily at around 1:00 AM, or weekly on Mondays at around 1:00 AM.");
  });
  it("ignores a zone it does not know", () => {
    expect(safeTimeZone("Mars/Olympus")).toBe("UTC");
    expect(safeTimeZone(undefined)).toBe("UTC");
    expect(safeTimeZone("Europe/Paris")).toBe("Europe/Paris");
  });
});
