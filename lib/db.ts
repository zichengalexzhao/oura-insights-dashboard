import { Pool, neonConfig, type PoolClient } from "@neondatabase/serverless";
import ws from "ws";
neonConfig.webSocketConstructor = ws;
export function database() {
  if (!process.env.DATABASE_URL) throw new Error("Database is not configured.");
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 2,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 5000,
  });
}
export async function withDatabase<T>(
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const pool = database();
  try {
    const client = await pool.connect();
    try {
      return await work(client);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}
export async function transaction<T>(
  client: PoolClient,
  work: () => Promise<T>,
): Promise<T> {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL statement_timeout = '20s'");
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '90s'");
    const result = await work();
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
