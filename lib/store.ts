import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "@neondatabase/serverless";
import { withDatabase, transaction } from "./db";
import { encryptTokens, decryptTokens } from "./vault";
import type { Tokens } from "./session";
import { exchange, OuraError } from "./oura";
export type Owner = {
  owner_id: string;
  owner_email?: string;
  generation: string;
};
export type Identity = { session_id: string; owner_id: string };
export type Collections = Record<
  string,
  { day?: string; [key: string]: unknown }[]
>;
export const sessionHash = (id: string) =>
  createHash("sha256").update(id).digest("hex");
export function ownerAllowed(owner: {
  owner_id: string;
  owner_email?: string | null;
}) {
  return (
    Boolean(process.env.OURA_OWNER_ID || process.env.OURA_OWNER_EMAIL) &&
    (!process.env.OURA_OWNER_ID ||
      owner.owner_id === process.env.OURA_OWNER_ID) &&
    (!process.env.OURA_OWNER_EMAIL ||
      owner.owner_email?.toLowerCase() ===
        process.env.OURA_OWNER_EMAIL.toLowerCase())
  );
}
export const storage = {
  async connect(tokens: Tokens): Promise<Identity> {
    if (!ownerAllowed(tokens)) throw new Error("Owner mismatch.");
    const session_id = randomBytes(32).toString("base64url");
    await withDatabase((client) =>
      transaction(client, async () => {
        const generation = randomUUID();
        await client.query(
          `INSERT INTO health_connections(owner_id,owner_email,encrypted_tokens,generation) VALUES($1,$2,$3,$4)
    ON CONFLICT(owner_id) DO UPDATE SET owner_email=EXCLUDED.owner_email,encrypted_tokens=EXCLUDED.encrypted_tokens,generation=EXCLUDED.generation,reconnect_required=false,updated_at=now()`,
          [
            tokens.owner_id,
            tokens.owner_email || null,
            encryptTokens(tokens),
            generation,
          ],
        );
        await client.query(
          "DELETE FROM health_sessions WHERE owner_id=$1 OR expires_at<now()",
          [tokens.owner_id],
        );
        await client.query(
          "INSERT INTO health_sessions(session_hash,owner_id,generation,expires_at) VALUES($1,$2,$3,now()+interval '30 days')",
          [sessionHash(session_id), tokens.owner_id, generation],
        );
      }),
    );
    return { session_id, owner_id: tokens.owner_id };
  },
  async session(identity: Identity): Promise<Owner | null> {
    return withDatabase(async (client) => {
      const { rows } = await client.query(
        `SELECT c.owner_id,c.owner_email,c.generation FROM health_sessions s JOIN health_connections c ON c.owner_id=s.owner_id AND c.generation=s.generation
    WHERE s.session_hash=$1 AND s.owner_id=$2 AND s.expires_at>now() AND c.encrypted_tokens IS NOT NULL`,
        [sessionHash(identity.session_id), identity.owner_id],
      );
      return rows[0] && ownerAllowed(rows[0]) ? (rows[0] as Owner) : null;
    });
  },
  async disconnect(owner: Owner) {
    await withDatabase((client) =>
      transaction(client, async () => {
        const result = await client.query(
          "UPDATE health_connections SET encrypted_tokens=NULL,generation=$3,reconnect_required=false,updated_at=now() WHERE owner_id=$1 AND generation=$2 RETURNING owner_id",
          [owner.owner_id, owner.generation, randomUUID()],
        );
        if (result.rowCount)
          await client.query("DELETE FROM health_sessions WHERE owner_id=$1", [
            owner.owner_id,
          ]);
      }),
    );
  },
  async tokens(owner: Owner): Promise<Tokens> {
    return withDatabase(async (client) => {
      // A row lock coordinates rotating refresh tokens across serverless instances.
      const result = await transaction(client, async () => {
        const { rows } = await client.query(
          "SELECT * FROM health_connections WHERE owner_id=$1 AND generation=$2 FOR UPDATE",
          [owner.owner_id, owner.generation],
        );
        const row = rows[0];
        if (
          !row?.encrypted_tokens ||
          row.reconnect_required ||
          !ownerAllowed(row)
        )
          return null;
        let tokens = decryptTokens<Tokens>(row.encrypted_tokens);
        if (tokens.expires_at <= Date.now() + 60000) {
          try {
            tokens = {
              ...(await exchange({
                grant_type: "refresh_token",
                refresh_token: tokens.refresh_token,
              })),
              owner_id: owner.owner_id,
              owner_email: owner.owner_email,
            };
          } catch (error) {
            if (error instanceof OuraError && error.status === 401) {
              await client.query(
                "UPDATE health_connections SET reconnect_required=true,updated_at=now() WHERE owner_id=$1",
                [owner.owner_id],
              );
              return null;
            }
            throw error;
          }
          // Commit rotation before any data requests; a later fetch failure must not roll this back.
          await client.query(
            "UPDATE health_connections SET encrypted_tokens=$2,updated_at=now() WHERE owner_id=$1",
            [owner.owner_id, encryptTokens(tokens)],
          );
        }
        return tokens;
      });
      if (!result)
        throw new OuraError(
          "Your Oura connection needs to be renewed. Please reconnect.",
          401,
        );
      return result;
    });
  },
  async month(owner: Owner, month: string) {
    return withDatabase(async (client) => {
      const { rows } = await client.query(
        `SELECT m.collections,m.warnings,m.last_attempt_at,m.last_synced_at,c.reconnect_required FROM health_connections c LEFT JOIN health_months m ON m.owner_id=c.owner_id AND m.month=$3
    WHERE c.owner_id=$1 AND c.generation=$2 AND c.encrypted_tokens IS NOT NULL`,
        [owner.owner_id, owner.generation, month],
      );
      if (!rows[0])
        throw new OuraError("Please reconnect your Oura account.", 401);
      return {
        collections: (rows[0].collections || {}) as Collections,
        warnings: (rows[0].warnings || []) as string[],
        lastAttemptAt: rows[0].last_attempt_at as Date | null,
        lastSyncedAt: rows[0].last_synced_at as Date | null,
        reconnect: rows[0].reconnect_required as boolean,
      };
    });
  },
  async activeOwners(): Promise<Owner[]> {
    return withDatabase(async (client) => {
      const { rows } = await client.query(
        "SELECT owner_id,owner_email,generation FROM health_connections WHERE encrypted_tokens IS NOT NULL AND NOT reconnect_required",
      );
      return rows.filter(ownerAllowed) as Owner[];
    });
  },
};
export async function lockMonth<T>(
  client: PoolClient,
  owner: Owner,
  month: string,
  work: () => Promise<T>,
) {
  return transaction(client, async () => {
    // This non-blocking advisory lock is released automatically on commit/crash.
    const { rows } = await client.query(
      "SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked",
      [`${owner.owner_id}:${month}`],
    );
    if (!rows[0].locked) return null;
    // Disconnect/reconnect cannot race an in-progress write for the old generation.
    const active = await client.query(
      "SELECT owner_id FROM health_connections WHERE owner_id=$1 AND generation=$2 AND encrypted_tokens IS NOT NULL FOR SHARE",
      [owner.owner_id, owner.generation],
    );
    if (!active.rowCount)
      throw new OuraError("Please reconnect your Oura account.", 401);
    return work();
  });
}
