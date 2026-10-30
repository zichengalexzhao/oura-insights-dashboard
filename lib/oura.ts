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
      response.status === 400 || response.status === 401
        ? "Oura authorization expired. Please reconnect your ring."
        : "Oura authorization is temporarily unavailable. Try again shortly.",
      response.status === 400 || response.status === 401 ? 401 : 502,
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
export async function ouraGet(
  path: string,
  token: string,
  params?: URLSearchParams,
  signal?: AbortSignal,
) {
  const response = await fetch(
    `${BASE}/v2/usercollection/${path}${params ? `?${params}` : ""}`,
    {
      headers: { ...headers, Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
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
  signal?: AbortSignal,
) {
  if (path === "personal_info")
    return [await ouraGet(path, token, undefined, signal)];
  const datetime = path === "heartrate" || path === "ring_battery_level";
  if (datetime) {
    // Oura limits time-series requests to 30 days. Two bounded windows also cover
    // 31-day months plus the UTC margin needed for the LA calendar boundary.
    const first = Date.parse(`${start}T00:00:00Z`);
    const last = Date.parse(`${end}T00:00:00Z`) + 86400000;
    const rows: { day?: string; [key: string]: unknown }[] = [];
    for (let from = first; from < last; from += 16 * 86400000) {
      const until = Math.min(from + 16 * 86400000, last);
      const page = await paginatedCollection(
        path,
        token,
        new URLSearchParams({
          start_datetime: new Date(from).toISOString(),
          end_datetime: new Date(until).toISOString(),
        }),
        signal,
      );
      // Some collections include the end boundary; count it only in the next window.
      rows.push(
        ...page.filter(
          (row) =>
            typeof row.timestamp === "string" &&
            Date.parse(row.timestamp) >= from &&
            Date.parse(row.timestamp) < until,
        ),
      );
    }
    return rows;
  }
  return paginatedCollection(
    path,
    token,
    path === "ring_configuration"
      ? new URLSearchParams()
      : new URLSearchParams({ start_date: start, end_date: end }),
    signal,
  );
}
async function paginatedCollection(
  path: string,
  token: string,
  range: URLSearchParams,
  signal?: AbortSignal,
) {
  const result: { day?: string; [key: string]: unknown }[] = [];
  let next: string | undefined;
  const seen = new Set<string>();
  do {
    const params = new URLSearchParams(range);
    if (next) params.set("next_token", next);
    const page = await ouraGet(path, token, params, signal);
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
