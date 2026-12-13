import type { Metadata } from "next";
import Link from "next/link";
import { Inter, Inter_Tight, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { SubscribeForm } from "@/components/SubscribeForm";
import { REPO_URL, SITE_DESCRIPTION, SITE_NAME, siteUrl, jsonLd } from "@/lib/site";

// Self-hosted at build time by next/font, so visitors' browsers never call Google Fonts.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter", display: "swap" });
const interTight = Inter_Tight({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-inter-tight", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-source-serif", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-jetbrains-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  robots: { index: true, follow: true, "max-image-preview": "large" },
  alternates: { types: { "application/atom+xml": "/feed.xml" } },
  openGraph: { type: "website", siteName: SITE_NAME, title: SITE_NAME, description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: SITE_NAME, description: SITE_DESCRIPTION },
};

const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
const websiteLd = { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url: siteUrl(), description: SITE_DESCRIPTION };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${interTight.variable} ${mono.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        {/* Applies a saved theme before first paint so there is no flash of the wrong one. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <a href="#main" className="sr-skip" style={{ position: "absolute", left: -9999 }}>Skip to content</a>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(websiteLd) }} />
        {children}
        <div className="wrap">
          <footer className="site">
            <div style={{ flexBasis: "100%", maxWidth: 560 }}>
              <p style={{ margin: "0 0 8px", color: "var(--ink)", fontWeight: 600 }}>Get HN Digest by email</p>
              <SubscribeForm source="footer" compact />
            </div>
            <p style={{ margin: 0, marginRight: "auto", maxWidth: 720 }}>
              Digests are machine-written from the article and the comments, and can be wrong. Check the source. An unofficial project, not affiliated with or endorsed by Y Combinator or Hacker News.
            </p>
            <Link className="u" href="/about" style={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}>How digests are made</Link>
            <a className="u" href={REPO_URL} rel="noopener" style={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}>Source on GitHub</a>
          </footer>
        </div>
      </body>
    </html>
  );
}
