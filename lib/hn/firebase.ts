import { fetchJson } from "../http";

const BASE = "https://hacker-news.firebaseio.com/v0";
export type Feed = "top" | "new" | "best";
export const FEED_SIZE = 30;

export type HnItem = {
  id: number; type?: string; by?: string; time?: number; title?: string; url?: string;
  score?: number; descendants?: number; text?: string; dead?: boolean; deleted?: boolean;
};

export async function fetchFeedIds(feed: Feed, limit = FEED_SIZE): Promise<number[]> {
  const ids = await fetchJson<number[]>(`${BASE}/${feed}stories.json`);
  return ids.slice(0, limit);
}

export async function fetchItem(id: number): Promise<HnItem | null> {
  return fetchJson<HnItem | null>(`${BASE}/item/${id}.json`);
}

export function domainOf(url: string | undefined | null): string | null {
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}
