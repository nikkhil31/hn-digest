import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { newsletterSecret } from "@/lib/newsletter/config";
import { readToken } from "@/lib/newsletter/token";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false, follow: false } };

export default async function Unsubscribe({ searchParams }: { searchParams: Promise<{ t?: string; done?: string; undo?: string; back?: string; error?: string }> }) {
  const sp = await searchParams;
  const secret = newsletterSecret();
  const tok = sp.t && secret ? readToken(sp.t, secret) : null;
  return (
    <>
      <Header />
      <main id="main" className="wrap" style={{ maxWidth: 560, paddingTop: 32, paddingBottom: 48 }}>
        <h1 className="disp" style={{ fontSize: 28 }}>Unsubscribe</h1>
        {sp.done ? (
          <>
            <p role="status">You&rsquo;re unsubscribed. No more emails.</p>
            {sp.undo && (
              <form method="post" action="/api/newsletter/manage">
                <input type="hidden" name="t" value={sp.undo} />
                <button className="btn" type="submit">Undo</button>
              </form>
            )}
          </>
        ) : sp.back ? <p role="status">Welcome back. You&rsquo;re subscribed again.</p>
          : sp.error ? <p role="alert">That link did not work. It may be old. Mail from Resend also has its own unsubscribe link in the footer.</p>
          : tok && tok.action === "unsub" ? (
            <form method="post" action="/api/newsletter/manage">
              <input type="hidden" name="t" value={sp.t} />
              <p>Stop all HN Digest emails to this address?</p>
              <button className="btn" type="submit">Unsubscribe</button>
            </form>
          ) : <p role="alert">That link is not valid.</p>}
        {(!sp.t || sp.done) && <p className="end-links"><Link href="/">Top stories</Link><Link href="/weekly">Weekly archive</Link><Link href="/subscribe">Subscribe</Link></p>}
      </main>
    </>
  );
}
