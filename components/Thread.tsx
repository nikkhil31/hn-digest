"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TreeComment } from "@/lib/comments";
import { CommentTree } from "./CommentTree";

type State = "idle" | "loading" | "error" | "done";

/** Open every fold around a comment, then move the page and the keyboard focus to it. */
function reveal(el: HTMLElement) {
  for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
  const own = el.querySelector("details");
  if (own) own.open = true;
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "start" });
}

/**
 * Comments section of a story page. `children` are the cited comments, rendered on the server. The full thread is a copy
 * of the one on HN, so it is fetched only when the reader asks, or when a #c123 link points into it (issue #48).
 */
export function Thread({ storyId, total, hnUrl, children }: { storyId: number; total: number; hnUrl: string; children?: React.ReactNode }) {
  const [state, setState] = useState<State>("idle");
  const [comments, setComments] = useState<TreeComment[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const target = useRef<number | null>(null);

  /** False only when the request failed. */
  const load = useCallback(async (to: number | null): Promise<boolean> => {
    target.current = to;
    if (busy.current) return true;
    busy.current = true;
    setState("loading");
    try {
      const r = await fetch(`/api/story/${storyId}/comments`);
      if (!r.ok) throw new Error(String(r.status));
      setComments(((await r.json()) as { comments: TreeComment[] }).comments);
      setState("done"); // stays busy: the thread is loaded once
      return true;
    } catch {
      busy.current = false;
      setState("error");
      return false;
    }
  }, [storyId]);

  useEffect(() => {
    const go = () => {
      const id = Number(/^#c(\d+)$/.exec(location.hash)?.[1]);
      if (!id) return;
      const el = document.getElementById(`c${id}`);
      if (el) reveal(el); else void load(id);
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [load]);

  // The button that was pressed is gone once the thread is in, so put the reader at their comment or at the top.
  useEffect(() => {
    if (state !== "done") return;
    const el = target.current === null ? null : document.getElementById(`c${target.current}`);
    if (el) { reveal(el); return; }
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }, [state]);

  function onClick(e: React.MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest<HTMLAnchorElement>("a[data-full]");
    if (!link) return;
    e.preventDefault();
    // the main button can be off screen, so the link shows its own progress and falls back to the comment on HN
    link.setAttribute("aria-busy", "true");
    void load(Number(link.dataset.full)).then((ok) => {
      if (ok) return;
      link.removeAttribute("aria-busy");
      location.assign(link.href);
    });
  }

  const loading = state === "loading";
  const all = total === 1 ? "Show the comment" : `Show all ${total.toLocaleString("en-US")} comments`;
  return (
    <section aria-labelledby="comments-h" aria-busy={loading}>
      <h2 id="comments-h" ref={heading} tabIndex={-1} className="disp thread-h">Comments</h2>
      {state === "done" ? <CommentTree comments={comments} /> : (
        <>
          {children && <><p className="muted thread-note">Cited in the digest</p><div onClick={onClick}>{children}</div></>}
          {state === "error" && <p className="error thread-error" role="alert">The comments did not load. Try again, or <a href={hnUrl}>read the thread on HN</a>.</p>}
          <button type="button" className="thread-btn" onClick={() => load(null)} aria-disabled={loading}>
            {loading ? "Loading comments…" : state === "error" ? "Try again" : all}
          </button>
          <noscript><p className="muted">The full thread needs JavaScript here. <a href={hnUrl}>Read it on HN</a>.</p></noscript>
        </>
      )}
      <span className="sr-only" role="status">{loading ? "Loading comments" : state === "done" ? "All comments loaded" : ""}</span>
    </section>
  );
}
