import { timingSafeEqual } from "node:crypto";

/** Shortest REFRESH_SECRET we accept: 32 characters (e.g. `openssl rand -hex 32` gives 64). */
export const MIN_SECRET_LENGTH = 32;

export function secretTooShort(secret: string | undefined): boolean {
  return !secret || secret.length < MIN_SECRET_LENGTH;
}

export function isAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
