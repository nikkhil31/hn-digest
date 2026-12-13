"use client";
import { useState } from "react";
import Script from "next/script";

type Props = { source: string; compact?: boolean; defaultFrequency?: "daily" | "weekly" };

/** Email signup. Turnstile runs when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set. The hidden `website` field is a honeypot. */
export function SubscribeForm({ source, compact, defaultFrequency = "daily" }: Props) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" | "error"; msg?: string }>({ kind: "idle" });
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const id = `sub-${source.replace(/\W/g, "")}`;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState({ kind: "busy" });
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/newsletter/subscribe", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: fd.get("email"), frequency: fd.get("frequency"), website: fd.get("website"),
          turnstile: fd.get("cf-turnstile-response"), source,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) setState({ kind: "done", msg: j.message });
      else setState({ kind: "error", msg: j.error ?? "Something went wrong. Please try again." });
    } catch {
      setState({ kind: "error", msg: "Could not reach the server. Please try again." });
    }
  }

  if (state.kind === "done") return <p className="sub-msg" role="status"><b>You&rsquo;re subscribed.</b> {state.msg}</p>;
  return (
    <form className="sub-form" onSubmit={onSubmit} aria-label="Email newsletter">
      {siteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="lazyOnload" />}
      <label className="sr-only" htmlFor={`${id}-email`} style={{ position: "absolute", left: -9999 }}>Email address</label>
      <input id={`${id}-email`} name="email" type="email" required autoComplete="email" placeholder="you@example.com" maxLength={254} />
      <label className="sr-only" htmlFor={`${id}-freq`} style={{ position: "absolute", left: -9999 }}>How often</label>
      <select id={`${id}-freq`} name="frequency" defaultValue={defaultFrequency}>
        <option value="daily">Daily</option>
        <option value="weekly">Weekly (Sundays)</option>
      </select>
      <div className="hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <button className="btn" type="submit" disabled={state.kind === "busy"}>{state.kind === "busy" ? "Subscribing…" : "Subscribe"}</button>
      {siteKey && <div className="cf-turnstile" data-sitekey={siteKey} data-appearance="interaction-only" style={{ flexBasis: "100%" }} />}
      {state.kind === "error" && <p className="sub-msg" role="alert" style={{ flexBasis: "100%" }}>{state.msg}</p>}
      {!compact && <p className="sub-msg muted" style={{ flexBasis: "100%" }}>Top 10 stories with digests. No tracking pixels. Leave in one click.</p>}
    </form>
  );
}
