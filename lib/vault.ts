import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
function key() {
  const secret = process.env.TOKEN_ENCRYPTION_KEY;
  if (!secret || secret.length < 32)
    throw new Error("TOKEN_ENCRYPTION_KEY requires at least 32 characters.");
  return createHash("sha256").update(secret).digest();
}
export function vaultConfigured() {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}
export function encryptTokens(value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from("health-oura-tokens-v1"));
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    body.toString("base64url"),
  ].join(".");
}
export function decryptTokens<T>(value: string): T {
  const [version, iv, tag, body, ...rest] = value.split(".");
  if (version !== "v1" || !iv || !tag || !body || rest.length)
    throw new Error("Invalid encrypted tokens.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAAD(Buffer.from("health-oura-tokens-v1"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(
    Buffer.concat([
      decipher.update(Buffer.from(body, "base64url")),
      decipher.final(),
    ]).toString("utf8"),
  ) as T;
}
