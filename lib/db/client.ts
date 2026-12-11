import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

let _db: ReturnType<typeof make> | null = null;
function make() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return drizzle(neon(url), { schema });
}
export function db() {
  return (_db ??= make());
}
export type DB = ReturnType<typeof db>;

/** Tests swap in an in-process Postgres. */
export function setDbForTests(d: unknown) {
  _db = d as ReturnType<typeof make>;
}
