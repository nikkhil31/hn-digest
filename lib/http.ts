/** Sent on every outbound request so site owners and HN can see who is calling. */
export const USER_AGENT = "HNDigestBot/1.0 (+https://github.com/nikkhil31/hn-digest)";

export async function fetchJson<T>(url: string, opts: { retries?: number; timeoutMs?: number } = {}): Promise<T> {
  const { retries = 2, timeoutMs = 8000 } = opts;
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store", headers: { "user-agent": USER_AGENT } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
      if (i < retries) await new Promise((r) => setTimeout(r, 300 * 2 ** i));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
