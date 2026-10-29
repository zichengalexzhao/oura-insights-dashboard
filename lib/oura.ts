import { createHash } from "node:crypto";
import type { Tokens } from "./session";

const BASE = "https://api.ouraring.com";
const headers = { "User-Agent": "health-dashboard/0.1" };
export class OuraError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function exchange(
  params: Record<string, string>,
): Promise<Omit<Tokens, "owner_id">> {
  const response = await fetch(`${BASE}/oauth/token`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      ...params,
      client_id: process.env.OURA_CLIENT_ID!,
      client_secret: process.env.OURA_CLIENT_SECRET!,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new OuraError(
      "Oura authorization expired. Please reconnect your ring.",
      401,
    );
  const data = await response.json();
  if (
    typeof data.access_token !== "string" ||
    typeof data.refresh_token !== "string" ||
    typeof data.expires_in !== "number"
  )
    throw new OuraError("Oura returned an invalid token response.", 502);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + data.expires_in * 1000,
  };
}
const refreshing = new Map<
  string,
  { promise: Promise<Tokens>; until: number }
>();
export async function freshTokens(tokens: Tokens): Promise<Tokens> {
  if (tokens.expires_at > Date.now() + 60000) return tokens;
  const id = createHash("sha256").update(tokens.refresh_token).digest("hex");
  for (const [k, v] of refreshing)
    if (v.until < Date.now()) refreshing.delete(k);
  const prior = refreshing.get(id);
  if (prior) return prior.promise;
  const promise = exchange({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
  }).then((next) => ({
    ...next,
    owner_id: tokens.owner_id,
    owner_email: tokens.owner_email,
  }));
  // Reuse the result briefly for concurrent requests carrying the previous cookie.
  refreshing.set(id, { promise, until: Date.now() + 60000 });
  try {
    return await promise;
  } catch (error) {
    refreshing.delete(id);
    throw error;
  }
}
export async function ouraGet(
  path: string,
  token: string,
  params?: URLSearchParams,
) {
  const response = await fetch(
    `${BASE}/v2/usercollection/${path}${params ? `?${params}` : ""}`,
    {
      headers: { ...headers, Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok) {
    if (response.status === 401)
      throw new OuraError(
        "Your Oura connection expired. Please reconnect your ring.",
        401,
      );
    if (response.status === 429)
      throw new OuraError(
        "Oura is receiving too many requests. Try again shortly.",
        429,
      );
    throw new OuraError(
      `Oura could not provide ${path.replaceAll("_", " ")} (status ${response.status}).`,
      response.status,
    );
  }
  return response.json();
}
export async function collection(
  path: string,
  token: string,
  start: string,
  end: string,
) {
  const result: { day?: string; [key: string]: unknown }[] = [];
  let next: string | undefined;
  const seen = new Set<string>();
  do {
    const params = new URLSearchParams({ start_date: start, end_date: end });
    if (next) params.set("next_token", next);
    const page = await ouraGet(path, token, params);
    if (!Array.isArray(page.data))
      throw new OuraError("Oura returned an unexpected data response.", 502);
    result.push(...page.data);
    next =
      typeof page.next_token === "string" && page.next_token
        ? page.next_token
        : undefined;
    if (next && seen.has(next))
      throw new OuraError("Oura returned a repeated pagination token.", 502);
    if (next) seen.add(next);
    if (seen.size > 100)
      throw new OuraError("Oura returned too many data pages.", 502);
  } while (next);
  return result;
}
