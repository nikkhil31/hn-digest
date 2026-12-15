import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { REPO_URL, FEED_TYPES } from "@/lib/site";

export const metadata: Metadata = {
  title: "How digests are made",
  description: "How HN Digest builds its AI digests: what the model reads, which model is used, and where it can be wrong.",
  alternates: { canonical: "/about", types: FEED_TYPES },
  openGraph: { type: "website", siteName: "HN Digest", url: "/about", title: "How digests are made · HN Digest", description: "How HN Digest builds its AI digests: what the model reads, which model is used, and where it can be wrong." },
  twitter: { card: "summary_large_image", title: "How digests are made · HN Digest" },
};

export default function About() {
  return (
    <>
      <Header />
      <main id="main" className="wrap" style={{ maxWidth: 760, paddingTop: 32, paddingBottom: 48 }}>
        <h1 className="disp" style={{ fontSize: 32, letterSpacing: "-.02em" }}>How digests are made</h1>
        <p>HN Digest lists the Hacker News Top, New and Best stories in HN order. For each story we read the article and the comment thread and ask an AI model to write a short digest.</p>
        <div className="ai-card" style={{ margin: "20px 0" }}>
          <p className="ai-kicker">AI digest</p>
          <p className="ai-text" style={{ margin: "4px 0 0" }}>Anything the model wrote sits in a green card like this one, set in a serif, so you can tell it apart from the story and the comments.</p>
        </div>
        <h2 className="disp">What the model reads</h2>
        <p>The article text, extracted from the page, and up to 150 comments, taken from the top of the thread downwards to four replies deep, each cut to 800 characters. The full comment thread is still shown on the story page, as written.</p>
        <h2 className="disp">The model</h2>
        <p>Digests are written by Google Gemini Flash-Lite, through a free API quota. We cap the number of digests per day, so busy days may show &ldquo;Digest queued&rdquo; for a while. Top stories are digested first. On this free tier, Google may use what the model reads and writes to improve its products. The model only reads public Hacker News stories, comments and the linked articles.</p>
        <h2 className="disp">Camps</h2>
        <p>Camps are groups of comments that hold a similar position. The model lists which comments belong to each camp and we count them, so the percentage is a real share of the comments it read, not a guess. Threads with fewer than 15 comments show no percentages. Every camp links to comments it cites, and we drop citations that do not exist.</p>
        <h2 className="disp">Limits</h2>
        <p>AI can be wrong, miss nuance, or misread sarcasm. Paywalled, PDF and unreadable articles are marked, and the digest then covers the discussion only. Always check the source. Lists refresh every 30 minutes.</p>
        <h2 className="disp" id="privacy">Email newsletter and privacy</h2>
        <p>If you subscribe to the email digest, we store your email address, whether you chose daily or weekly, the page you signed up on, and the time. Mail is sent through Resend. We use no tracking pixels and no link tracking, so we cannot tell whether you opened an issue. Signup is protected by Cloudflare Turnstile, and we keep salted hashes of your IP address and email address for up to a day to limit abuse. Every issue has a one-click unsubscribe. To have your address removed from our database and Resend, email the sender address of any issue.</p>
        <p className="muted">HN Digest (hndigest.app) is an unofficial, independent project. It is not affiliated with, endorsed by, or sponsored by Y Combinator or Hacker News. Story titles and comments belong to their authors, and every story links back to its Hacker News page. No accounts and no cookies. We use Vercel Web Analytics for anonymous, aggregate visit stats (pages viewed, referrer, country, browser and device type); it sets no cookies, stores no personal data, and does not track you across sites. The code is open source on <a className="u" href={REPO_URL}>GitHub</a>.</p>
      </main>
    </>
  );
}
