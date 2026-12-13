import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { newsletterSecret } from "@/lib/newsletter/config";
import { readToken } from "@/lib/newsletter/token";

export const metadata: Metadata = { title: "Confirm your subscription", robots: { index: false, follow: false } };

export default async function Confirm({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const sp = await searchParams;
  const secret = newsletterSecret();
  const tok = sp.t && secret ? readToken(sp.t, secret) : null;
  return (
    <>
      <Header />
      <main id="main" className="wrap" style={{ maxWidth: 560, paddingTop: 32, paddingBottom: 48 }}>
        <h1 className="disp" style={{ fontSize: 28 }}>Start HN Digest again</h1>
        {tok && tok.action === "resub" && tok.freq ? (
          <form method="post" action="/api/newsletter/manage">
            <input type="hidden" name="t" value={sp.t} />
            <p>Send the <b>{tok.freq}</b> digest to this address?</p>
            <button className="btn" type="submit">Yes, subscribe me again</button>
          </form>
        ) : <p role="alert">That link is not valid. <Link className="u" href="/subscribe">Subscribe again</Link>.</p>}
      </main>
    </>
  );
}
