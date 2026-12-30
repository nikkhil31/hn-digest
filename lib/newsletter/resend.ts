const API = "https://api.resend.com";

export class ResendError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Resend refuses a broadcast to a segment with no contacts. Nothing was sent. */
export const isEmptySegment = (e: unknown) => e instanceof ResendError && e.status === 422 && /has no contacts/i.test(e.message);

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new ResendError(500, "RESEND_API_KEY not set");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  if (!res.ok) throw new ResendError(res.status, `Resend ${method} ${path} ${res.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

/** Create the contact in a segment. Returns its id. An address Resend already holds is looked up instead. */
export async function addContact(email: string, segmentId: string): Promise<string> {
  try {
    const r = await call<{ id: string }>("POST", "/contacts", { email, unsubscribed: false, segments: [{ id: segmentId }] });
    return r.id;
  } catch (e) {
    if (!(e instanceof ResendError) || (e.status !== 409 && e.status !== 422)) throw e;
    const c = await call<{ id: string }>("GET", `/contacts/${encodeURIComponent(email)}`);
    await call("PATCH", `/contacts/${c.id}`, { unsubscribed: false });
    await addToSegment(c.id, segmentId);
    return c.id;
  }
}

export const addToSegment = (contactId: string, segmentId: string) => call("POST", `/contacts/${contactId}/segments/${segmentId}`);
export const removeFromSegment = (contactId: string, segmentId: string) => call("DELETE", `/contacts/${contactId}/segments/${segmentId}`);
export const deleteContact = (idOrEmail: string) => call("DELETE", `/contacts/${encodeURIComponent(idOrEmail)}`);
export const setUnsubscribed = (contactId: string, unsubscribed: boolean) => call("PATCH", `/contacts/${contactId}`, { unsubscribed });

export async function sendMail(m: { from: string; to: string; subject: string; html: string; text: string; headers?: Record<string, string> }) {
  return call<{ id: string }>("POST", "/emails", m);
}

/** Create and send one issue to a segment. Tracking is a domain setting in Resend and stays off there. */
export async function sendBroadcast(m: { segmentId: string; from: string; subject: string; html: string; text: string; name: string }) {
  return call<{ id: string }>("POST", "/broadcasts", {
    segment_id: m.segmentId, from: m.from, subject: m.subject, html: m.html, text: m.text, name: m.name, send: true,
  });
}
