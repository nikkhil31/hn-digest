import Link from "next/link";
import { REPO_URL } from "@/lib/site";
import { FooterSignup } from "./FooterSignup";

export function SiteFooter() {
  return (
    <div className="wrap">
      <footer className="site">
        <FooterSignup />
        <nav className="footer-nav" aria-label="Footer">
          <div>
            <h2>Read</h2>
            <Link href="/">Top stories</Link>
            <Link href="/new">New</Link>
            <Link href="/best">Best</Link>
            <Link href="/weekly">Weekly archive</Link>
          </div>
          <div>
            <h2>Follow</h2>
            <Link href="/subscribe">Get it by email</Link>
            <a href="/feed.xml">RSS feed</a>
          </div>
          <div>
            <h2>About</h2>
            <Link href="/about">How digests are made</Link>
            <Link href="/about#privacy">Privacy</Link>
            <a href={REPO_URL} rel="noopener">Source on GitHub</a>
          </div>
        </nav>
        <p className="footer-note">
          Digests are machine-written from the article and the comments, and can be wrong. Check the source. An unofficial project, not affiliated with or endorsed by Y Combinator or Hacker News.
        </p>
      </footer>
    </div>
  );
}
