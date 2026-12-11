import { FeedPage } from "@/components/FeedPage";
export const revalidate = 300;
export default function Page() {
  return <FeedPage feed="best" />;
}
