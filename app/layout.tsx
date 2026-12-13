import type { Metadata } from "next";
import Link from "next/link";
import { Inter, Inter_Tight, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font, so visitors' browsers never call Google Fonts.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter", display: "swap" });
const interTight = Inter_Tight({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-inter-tight", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-source-serif", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-jetbrains-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "HN Digest", template: "%s · HN Digest" },
  description: "Hacker News stories with an AI digest of the article and where the comments split.",
};

const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${interTight.variable} ${mono.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        {/* Applies a saved theme before first paint so there is no flash of the wrong one. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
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
