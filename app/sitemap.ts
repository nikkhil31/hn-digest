import type { MetadataRoute } from "next";
import { digestedStories } from "@/lib/db/queries";
import { siteUrl, storyPath } from "@/lib/site";

export const revalidate = 1800;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const pages: MetadataRoute.Sitemap = ["", "/new", "/best", "/about"].map((p) => ({ url: `${base}${p}`, changeFrequency: p === "/about" ? "monthly" : "hourly" }));
  try {
    const rows = await digestedStories();
    return [...pages, ...rows.map((r) => ({ url: `${base}${storyPath(r.id)}`, lastModified: r.digestAt, changeFrequency: "daily" as const }))];
  } catch { return pages; }
}
