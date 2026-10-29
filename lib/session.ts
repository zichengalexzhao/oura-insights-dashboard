import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt, type JWTPayload } from "jose";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "health_oura_session";
export const FLOW_COOKIE = "health_oura_flow";
export type Tokens = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  owner_id: string;
  owner_email?: string;
};
export function appUrl() {
  const url = new URL(process.env.APP_URL || "http://127.0.0.1:3000");
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("APP_URL must be an origin.");
  if (
    url.protocol !== "https:" &&
    !(
      process.env.NODE_ENV !== "production" &&
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname)
    )
  )
    throw new Error("APP_URL must use HTTPS outside local development.");
  return url.origin;
}
function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("SESSION_SECRET needs at least 32 characters.");
  return createHash("sha256").update(secret).digest();
}
export function configured() {
  try {
    appUrl();
    key();
    return Boolean(
      process.env.OURA_CLIENT_ID &&
      process.env.OURA_CLIENT_SECRET &&
      (process.env.OURA_OWNER_ID || process.env.OURA_OWNER_EMAIL),
    );
  } catch {
    return false;
  }
}
export async function seal(
  payload: JWTPayload,
  purpose: string,
  lifetime: number,
) {
  return new EncryptJWT({ ...payload, purpose })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(`${lifetime}s`)
    .setIssuer("health-dashboard")
    .encrypt(key());
}
export async function unseal<T>(
  value: string | undefined,
  purpose: string,
): Promise<T | null> {
  if (!value) return null;
  try {
    const { payload } = await jwtDecrypt(value, key(), {
      issuer: "health-dashboard",
      keyManagementAlgorithms: ["dir"],
      contentEncryptionAlgorithms: ["A256GCM"],
    });
    return payload.purpose === purpose ? (payload as T) : null;
  } catch {
    return null;
  }
}
export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: appUrl().startsWith("https:"),
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
export async function readSession() {
  const session = await unseal<Tokens>(
    (await cookies()).get(SESSION_COOKIE)?.value,
    "session",
  );
  return session &&
    (!process.env.OURA_OWNER_ID ||
      session.owner_id === process.env.OURA_OWNER_ID) &&
    (!process.env.OURA_OWNER_EMAIL ||
      session.owner_email?.toLowerCase() ===
        process.env.OURA_OWNER_EMAIL.toLowerCase()) &&
    configured()
    ? session
    : null;
}
export async function writeSession(tokens: Tokens) {
  (await cookies()).set(
    SESSION_COOKIE,
    await seal(tokens, "session", 60 * 60 * 24 * 30),
    cookieOptions(60 * 60 * 24 * 30),
  );
}
