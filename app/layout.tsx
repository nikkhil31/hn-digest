import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "HN Digest", template: "%s · HN Digest" },
  description: "Hacker News stories with an AI digest of the article and where the comments split.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
        />
      </head>
      <body>
        <a href="#main" className="sr-skip" style={{ position: "absolute", left: -9999 }}>Skip to content</a>
        {children}
        <div className="wrap">
          <footer className="site">
            <p style={{ margin: 0, marginRight: "auto", maxWidth: 720 }}>
              Digests are machine-written from the article and the comments, and can be wrong. Check the source. Not affiliated with Hacker News or Y Combinator.
            </p>
            <Link className="u" href="/about" style={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}>How digests are made</Link>
          </footer>
        </div>
      </body>
    </html>
  );
}
