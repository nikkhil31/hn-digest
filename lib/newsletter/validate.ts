import { resolveMx } from "node:dns/promises";
import { FREQUENCIES, type Frequency } from "@/lib/db/schema";

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

/** Lower-cased address, or null when it is not a plausible email. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  if (e.length > 254 || !EMAIL_RE.test(e)) return null;
  return e;
}

export function parseFrequency(raw: unknown): Frequency | null {
  return FREQUENCIES.find((f) => f === raw) ?? null;
}

/** True when the domain can receive mail. Fails open on DNS timeouts, so a flaky resolver never blocks real readers. */
export async function hasMx(email: string, resolve: (d: string) => Promise<unknown[]> = resolveMx): Promise<boolean> {
  const domain = email.split("@")[1];
  try {
    const r = await Promise.race([
      resolve(domain),
      new Promise<never>((_, rej) => setTimeout(() => rej(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), 3000)),
    ]);
    return r.length > 0;
  } catch (e) {
    const code = (e as { code?: string }).code;
    return !(code === "ENOTFOUND" || code === "ENODATA");
  }
}
