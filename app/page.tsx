import type { Metadata } from "next";
import { FeedPage } from "@/components/FeedPage";
export const metadata: Metadata = { alternates: { canonical: "/" }, openGraph: { type: "website", siteName: "HN Digest", url: "/" } };
export const revalidate = 300;
export default function Page() {
  return <FeedPage feed="top" />;
}
