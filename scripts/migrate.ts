import { readFile } from "node:fs/promises";
import { loadEnvConfig } from "@next/env";
import { database } from "../lib/db";
async function main() {
  loadEnvConfig(process.cwd());
  const pool = database();
  try {
    await pool.query(
      await readFile("db/migrations/001_oura_storage.sql", "utf8"),
    );
    console.log("Health database schema is ready.");
  } catch {
    console.error(
      "Migration failed. Check DATABASE_URL and database permissions. No credentials were logged.",
    );
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
void main();
