import Link from "next/link";
import { Header } from "@/components/Header";

export default function NotFound() {
  return (
    <>
      <Header />
      <main id="main" className="wrap" style={{ paddingTop: 48, paddingBottom: 48 }}>
        <h1 className="disp">Story not found</h1>
        <p className="muted">That story is not in our list. It may not have been fetched yet, or it never made the front page.</p>
        <p className="end-links">
          <Link href="/">Top stories</Link>
          <Link href="/new">New</Link>
          <Link href="/best">Best</Link>
          <Link href="/weekly">Weekly archive</Link>
        </p>
      </main>
    </>
  );
}
