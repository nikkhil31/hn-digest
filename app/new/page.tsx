import type { Metadata } from "next";
import { FEED_TYPES } from "@/lib/site";
import { FeedPage } from "@/components/FeedPage";
export const revalidate = 1800;
export const metadata: Metadata = { title: "New Hacker News stories", description: "The newest Hacker News stories, with AI digests once a thread has enough comments.", alternates: { canonical: "/new", types: FEED_TYPES }, openGraph: { type: "website", siteName: "HN Digest", url: "/new", title: "New Hacker News stories · HN Digest", description: "The newest Hacker News stories, with AI digests once a thread has enough comments." }, twitter: { card: "summary_large_image", title: "New Hacker News stories · HN Digest", description: "The newest Hacker News stories, with AI digests once a thread has enough comments." } };
export default function Page() {
  return <FeedPage feed="new" />;
}
