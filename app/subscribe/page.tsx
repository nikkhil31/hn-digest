import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { SubscribeForm } from "@/components/SubscribeForm";

export const metadata: Metadata = {
  title: "Get HN Digest by email",
  description: "The top 10 Hacker News stories with AI digests, by email, daily or every Sunday. No tracking pixels, one-click unsubscribe.",
  alternates: { canonical: "/subscribe" },
};

export default async function Subscribe({ searchParams }: { searchParams: Promise<{ switch?: string }> }) {
  const sp = await searchParams;
  const preset = sp.switch === "weekly" ? "weekly" : sp.switch === "daily" ? "daily" : "daily";
  return (
    <>
      <Header />
      <main id="main" className="wrap" style={{ maxWidth: 640, padding: "32px 32px 48px" }}>
        <h1 className="disp" style={{ fontSize: 32, letterSpacing: "-.02em" }}>HN Digest by email</h1>
        <p>The top 10 Hacker News stories, each with an AI digest of the article and where the comments split. Daily at 12:00 UTC, or weekly on Sundays at 12:00 UTC.</p>
        {sp.switch && <p className="panel" role="note">Switching? Enter the address you signed up with and pick the frequency. It replaces your current choice.</p>}
        <div className="panel" style={{ margin: "20px 0" }}>
          <SubscribeForm source="subscribe-page" defaultFrequency={preset} />
        </div>
        <p className="muted">We store your email, your choice, and when and where you signed up. No tracking pixels, no link tracking. Mail is sent through Resend. Every issue has a one-click unsubscribe. See <a className="u" href="/about#privacy">privacy</a>.</p>
      </main>
    </>
  );
}
