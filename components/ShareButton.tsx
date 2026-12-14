"use client";
import { useEffect, useId, useRef, useState } from "react";
import { shareTargets } from "@/lib/share";

/** Share control for a story page. Uses the native share sheet where there is one, otherwise a small menu.
 *  `url` is the canonical story URL, passed from the server so a copied link never carries the current query string. */
export function ShareButton({ url, title, text }: { url: string; title: string; text?: string | null }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const menuId = useId();
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  async function onClick() {
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title, text: text ?? undefined, url }); return; }
      catch (e) { if ((e as Error).name === "AbortError") return; /* fall through to the menu */ }
    }
    setOpen((o) => !o);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: the menu stays open so the other targets still work */ }
  }

  return (
    <div className="share" ref={root} onBlur={(e) => { if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}>
      <button ref={button} type="button" className="share-btn" onClick={onClick} aria-expanded={open} aria-controls={open ? menuId : undefined}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13"/></svg>
        Share
      </button>
      {open && (
        <ul className="share-menu" id={menuId}>
          <li><button type="button" onClick={copy}>{copied ? "Copied" : "Copy link"}</button></li>
          {shareTargets({ url, title, text }).map((t) => (
            <li key={t.id}><a href={t.href} target={t.id === "email" ? undefined : "_blank"} rel="noopener noreferrer" onClick={() => setOpen(false)}>{t.label}</a></li>
          ))}
        </ul>
      )}
      <span className="sr-only" role="status" aria-live="polite">{copied ? "Link copied" : ""}</span>
    </div>
  );
}
