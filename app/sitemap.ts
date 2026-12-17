import type { MetadataRoute } from "next";
import { digestedStories } from "@/lib/db/queries";
import { sentWeeklyIssues } from "@/lib/newsletter/stories";
import { siteUrl, storyPath } from "@/lib/site";

export const revalidate = 21600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const pages: MetadataRoute.Sitemap = ["", "/new", "/best", "/about", "/subscribe", "/weekly"].map((p) => ({ url: `${base}${p}`, changeFrequency: p === "/about" ? "monthly" : "hourly" }));
  try {
    const [rows, weekly] = await Promise.all([digestedStories(), sentWeeklyIssues().catch(() => [])]);
    const issues = weekly.map((w) => ({ url: `${base}/weekly/${w.date}`, lastModified: w.sentAt ?? undefined, changeFrequency: "yearly" as const }));
    return [...pages, ...issues, ...rows.map((r) => ({ url: `${base}${storyPath(r.id)}`, lastModified: r.digestAt, changeFrequency: "daily" as const }))];
  } catch { return pages; }
}
