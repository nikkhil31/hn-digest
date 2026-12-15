import type { Metadata } from "next";
import { FEED_TYPES } from "@/lib/site";
import { Header } from "@/components/Header";
import { SubscribeForm } from "@/components/SubscribeForm";
import { ScheduleText } from "@/components/ScheduleText";

export const metadata: Metadata = {
  title: "Get HN Digest by email",
  description: "The top 10 Hacker News stories with AI digests, by email, daily or every Sunday. No tracking pixels, one-click unsubscribe.",
  alternates: { canonical: "/subscribe", types: FEED_TYPES },
};

const RESULTS: Record<string, string> = {
  sent: "Request received. If there is anything to confirm, we have emailed you.",
  invalid: "That did not look like a usable email address. Please try again.",
  check: "The bot check did not run. Signing up needs JavaScript; turn it on and try again.",
  limit: "There have been too many signups. Please try again later.",
  error: "Could not subscribe you right now. Please try again later.",
};

export default async function Subscribe({ searchParams }: { searchParams: Promise<{ switch?: string; result?: string }> }) {
  const sp = await searchParams;
  const switching = sp.switch === "weekly" || sp.switch === "daily";
  const preset = sp.switch === "weekly" ? "weekly" : "daily";
  const result = sp.result && Object.hasOwn(RESULTS, sp.result) ? RESULTS[sp.result] : null;
  return (
    <>
      <Header active="subscribe" />
      <main id="main" className="wrap" style={{ maxWidth: 640, paddingTop: 32, paddingBottom: 48 }}>
        <h1 className="disp" style={{ fontSize: 32, letterSpacing: "-.02em" }}>{switching ? `Switch to the ${preset} digest` : "HN Digest by email"}</h1>
        <p>The top 10 Hacker News stories, each with an AI digest of the article and where the comments split. <ScheduleText /></p>
        {result && <p className="notice" role="status">{result}</p>}
        {switching && <p className="notice">Enter the address you signed up with. We will email you a link that makes the switch.</p>}
        <div className="panel" style={{ margin: "20px 0" }}>
          <SubscribeForm source="subscribe-page" defaultFrequency={preset} submitLabel={switching ? "Email me the link" : "Subscribe"} />
        </div>
        <p className="muted">We store your email, your choice, and when and where you signed up. No tracking pixels, no link tracking. Mail is sent through Resend. Every issue has a one-click unsubscribe. See <a className="u" href="/about#privacy">privacy</a>.</p>
      </main>
    </>
  );
}
