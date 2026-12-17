import type { Metadata } from "next";
import { FeedPage } from "@/components/FeedPage";
import { HOME_TITLE, SITE_NAME, FEED_TYPES } from "@/lib/site";

const DESCRIPTION = "The Hacker News front page, summarized by AI: what each article says and where the comments split.";
export const metadata: Metadata = {
  title: { absolute: HOME_TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/", types: FEED_TYPES },
  openGraph: { type: "website", siteName: SITE_NAME, url: "/", title: HOME_TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: HOME_TITLE, description: DESCRIPTION },
};
export const revalidate = 1800;
export default function Page() {
  return <FeedPage feed="top" />;
}
