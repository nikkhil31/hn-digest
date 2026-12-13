"use client";
import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { Button } from "@base-ui/react/button";
import { Field } from "@base-ui/react/field";
import { Fieldset } from "@base-ui/react/fieldset";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";

type Frequency = "daily" | "weekly";
type Props = { source: string; compact?: boolean; defaultFrequency?: Frequency; submitLabel?: string };
type Turnstile = { render(el: HTMLElement, o: Record<string, unknown>): string; reset(id: string): void; remove(id: string): void };
declare global { interface Window { turnstile?: Turnstile } }

const OPTIONS: { value: Frequency; label: string }[] = [{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly (Sundays)" }];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Email signup. Turnstile runs when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set. The hidden `website` field is a honeypot. */
export function SubscribeForm({ source, compact, defaultFrequency = "daily", submitLabel = "Subscribe" }: Props) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<Frequency>(defaultFrequency);
  const [scriptReady, setScriptReady] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  // Rendered by hand: forms that appear after a client-side navigation would otherwise get no widget.
  useEffect(() => {
    const t = window.turnstile, el = box.current;
    if (!scriptReady || !siteKey || !t || !el) return;
    const id = t.render(el, { sitekey: siteKey, appearance: "interaction-only", "before-interactive-callback": () => setInteractive(true) });
    widget.current = id;
    return () => { widget.current = null; t.remove(id); };
  }, [scriptReady, siteKey]);

  useEffect(() => { if (done) doneRef.current?.focus(); }, [done]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "").trim();
    setFormError(null);
    if (!EMAIL.test(email)) {
      setEmailError(email ? "That email address looks incomplete." : "Enter your email address.");
      emailRef.current?.focus();
      return;
    }
    setEmailError(null);
    // after a failed try the widget needs a moment to produce a new token
    if (siteKey && !fd.get("cf-turnstile-response")) return setFormError("Still checking that you are not a bot. Try again in a moment.");
    setBusy(true);
    try {
      const res = await fetch("/api/newsletter/subscribe", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email, frequency, website: fd.get("website"), turnstile: fd.get("cf-turnstile-response"), source,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) return setDone(j.message ?? "Check your inbox.");
      setFormError(j.error ?? "Something went wrong. Please try again.");
    } catch {
      setFormError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
    if (widget.current) window.turnstile?.reset(widget.current); // a token works once
  }

  if (done !== null) return <p className="notice" role="status" tabIndex={-1} ref={doneRef}>{done}</p>;
  return (
    <form className="sub-form" method="post" action="/api/newsletter/subscribe" onSubmit={onSubmit} noValidate aria-label="Email newsletter">
      {siteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="lazyOnload" onReady={() => setScriptReady(true)} />}
      <input type="hidden" name="source" value={source} />
      <Field.Root className="field" name="email" invalid={!!emailError}>
        <Field.Label className="label">Email</Field.Label>
        <Field.Control ref={emailRef} className="input" type="email" required autoComplete="email" placeholder="you@example.com" maxLength={254} onValueChange={() => setEmailError(null)} />
        <Field.Error className="error" match={!!emailError}>{emailError}</Field.Error>
      </Field.Root>
      <Fieldset.Root className="radios" render={<RadioGroup name="frequency" value={frequency} onValueChange={(v) => setFrequency(v as Frequency)} />}>
        <Fieldset.Legend className="label">How often</Fieldset.Legend>
        {OPTIONS.map((o) => (
          <label key={o.value} className="radio-card">
            <Radio.Root value={o.value} className="radio" />
            {o.label}
          </label>
        ))}
      </Fieldset.Root>
      <div className="hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {siteKey && <div ref={box} className={interactive ? "turnstile shown" : "turnstile"} />}
      <Button className="btn" type="submit" disabled={busy} focusableWhenDisabled>{busy ? "Sending…" : submitLabel}</Button>
      {formError && <p className="error" role="alert">{formError}</p>}
      {!compact && <p className="sub-msg muted">Top 10 stories with digests. No tracking pixels. Leave in one click.</p>}
    </form>
  );
}
