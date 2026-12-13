import Link from "next/link";
import type { Feed } from "@/lib/hn/firebase";
import { ThemeToggle } from "./ThemeToggle";
import { minutesSince } from "@/lib/format";

const TABS: { feed: Feed; href: string; label: string }[] = [
  { feed: "top", href: "/", label: "Top" },
  { feed: "new", href: "/new", label: "New" },
  { feed: "best", href: "/best", label: "Best" },
];

export function Header({ active, lastRun }: { active?: Feed | "weekly" | "subscribe"; lastRun?: Date | null }) {
  const mins = lastRun ? minutesSince(lastRun) : null;
  const stale = mins === null || mins > 120;
  return (
    <header className="top">
      <div className="wrap">
        <Link className="logo disp" href="/" aria-label="HN Digest, front page"><i aria-hidden="true">HN</i>HN Digest</Link>
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <Link key={t.feed} className="tab" href={t.href} aria-current={active === t.feed ? "page" : undefined}>{t.label}</Link>
          ))}
          <Link className="tab" href="/weekly" aria-current={active === "weekly" ? "page" : undefined}>Weekly</Link>
        </nav>
        {lastRun !== undefined && (
          <p className="fresh mono">
            <span className={`dot${stale ? " stale" : ""}`} aria-hidden="true" />
            {mins === null ? "Not refreshed yet" : mins < 60 ? `Updated ${Math.max(mins, 1)} min ago` : `Last updated ${Math.round(mins / 60)}h ago`}
          </p>
        )}
        <Link className="header-cta" href="/subscribe" aria-current={active === "subscribe" ? "page" : undefined}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
          <span>Get it by email</span>
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}
