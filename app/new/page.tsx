import type { Metadata } from "next";
import { FeedPage } from "@/components/FeedPage";
export const revalidate = 300;
export const metadata: Metadata = { title: "New", description: "The newest Hacker News stories, with AI digests once a thread has enough comments.", alternates: { canonical: "/new" }, openGraph: { url: "/new", title: "New · HN Digest", description: "The newest Hacker News stories, with AI digests once a thread has enough comments." } };
export default function Page() {
  return <FeedPage feed="new" />;
}
