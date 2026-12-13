import type { Metadata } from "next";
import { FeedPage } from "@/components/FeedPage";
export const revalidate = 300;
export const metadata: Metadata = { title: "Best", description: "The best Hacker News stories right now, each with an AI digest of the article and the comments.", alternates: { canonical: "/best" }, openGraph: { url: "/best", title: "Best · HN Digest", description: "The best Hacker News stories right now, each with an AI digest of the article and the comments." } };
export default function Page() {
  return <FeedPage feed="best" />;
}
