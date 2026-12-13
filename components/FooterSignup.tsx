"use client";
import { usePathname } from "next/navigation";
import { SubscribeForm } from "./SubscribeForm";

/** The footer form, left off pages that already have their own form or are about leaving. */
export function FooterSignup() {
  const path = usePathname();
  if (path.startsWith("/subscribe") || path.startsWith("/unsubscribe") || path.startsWith("/s/") || path.startsWith("/weekly/")) return null;
  return (
    <div className="footer-signup">
      <p style={{ margin: "0 0 8px", color: "var(--ink)", fontWeight: 600 }}>Get HN Digest by email</p>
      <SubscribeForm source="footer" compact />
    </div>
  );
}
