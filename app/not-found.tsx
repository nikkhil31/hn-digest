import Link from "next/link";
import { Header } from "@/components/Header";

export default function NotFound() {
  return (
    <>
      <Header />
      <main id="main" className="wrap" style={{ padding: "48px 32px" }}>
        <h1 className="disp">Story not found</h1>
        <p className="muted">That story is not in our list. It may not have been fetched yet, or it never made the front page.</p>
        <Link className="ghost" href="/">Back to the front page</Link>
      </main>
    </>
  );
}
