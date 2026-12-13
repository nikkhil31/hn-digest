import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { newsletterSecret } from "@/lib/newsletter/config";
import { readToken } from "@/lib/newsletter/token";

export const metadata: Metadata = { title: "Switch frequency", robots: { index: false, follow: false } };

export default async function Switch({ searchParams }: { searchParams: Promise<{ t?: string; done?: string; error?: string }> }) {
  const sp = await searchParams;
  const secret = newsletterSecret();
  const tok = sp.t && secret ? readToken(sp.t, secret) : null;
  return (
    <>
      <Header />
      <main id="main" className="wrap" style={{ maxWidth: 560, paddingTop: 32, paddingBottom: 48 }}>
        <h1 className="disp" style={{ fontSize: 28 }}>Switch how often you get HN Digest</h1>
        {sp.done ? <p role="status">Done. You&rsquo;ll get the <b>{sp.done}</b> digest from now on.</p>
          : sp.error ? <p role="alert">That link did not work. It may be old, or the address is no longer subscribed. <a className="u" href="/subscribe">Subscribe again</a>.</p>
          : tok && tok.action === "switch" && tok.freq ? (
            <form method="post" action="/api/newsletter/manage">
              <input type="hidden" name="t" value={sp.t} />
              <p>Move this address to the <b>{tok.freq}</b> digest?</p>
              <button className="btn" type="submit">Switch to {tok.freq}</button>
            </form>
          ) : <p role="alert">That link is not valid. <a className="u" href="/subscribe">Subscribe again</a>.</p>}
        {(!sp.t || sp.done) && <p className="end-links"><Link href="/">Top stories</Link><Link href="/weekly">Weekly archive</Link><Link href="/subscribe">Subscribe</Link></p>}
      </main>
    </>
  );
}
