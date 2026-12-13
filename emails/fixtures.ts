import type { IssueStory } from "@/lib/newsletter/stories";

/** Made-up stories for previews and tests. */
export const sampleStories: IssueStory[] = [
  "A small database that fits in one file", "Why our build got four times faster", "The quiet return of RSS readers", "Show HN: a terminal for old cameras",
  "What we learned running our own mail server", "A field guide to flaky tests", "The history of the loading spinner", "Postgres as a queue, two years on",
  "Reading code is the job", "An honest look at passkeys",
].map((title, i) => ({
  id: 1000 + i, title, domain: "example.com", points: 640 - i * 47, commentCount: 210 - i * 14,
  oneLiner: "The article argues the simple approach holds up far longer than expected, and the thread mostly agrees with caveats about scale.",
  keyPoints: [{ lead: "Setup is small:", text: "one binary and no background service to look after." }, { lead: "Limits are real:", text: "concurrent writers are where it starts to hurt." }, "Migration took an afternoon."],
  split: { title: "Simple wins", share: 58, summary: "Most commenters would start here and move only when forced." },
}));
