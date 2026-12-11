import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  await migrate(drizzle(neon(url)), { migrationsFolder: "./drizzle" });
  console.log("migrated");
}
main().catch((e) => { console.error(e); process.exit(1); });
