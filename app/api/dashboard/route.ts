import { NextRequest, NextResponse } from "next/server";
import { aggregate, demoDays, monthRange, today } from "@/lib/data";
import { configured, readSession, writeSession } from "@/lib/session";
import { collection, freshTokens, OuraError } from "@/lib/oura";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const month =
    request.nextUrl.searchParams.get("month") || today().slice(0, 7);
  let range;
  try {
    range = monthRange(month);
  } catch {
    return NextResponse.json(
      { error: "Invalid month. Use YYYY-MM." },
      { status: 400 },
    );
  }
  const privateHeaders = { "Cache-Control": "private, no-store" };
  const session = await readSession();
  if (!session)
    return NextResponse.json(
      {
        source: "demo",
        connected: false,
        configured: configured(),
        days: demoDays(month),
        warnings: [],
      },
      { headers: privateHeaders },
    );
  try {
    const tokens = await freshTokens(session);
    if (tokens !== session) await writeSession(tokens);
    const endpoints = [
      "daily_sleep",
      "daily_readiness",
      "daily_activity",
      "daily_stress",
      "sleep",
    ];
    const results = await Promise.allSettled(
      endpoints.map((endpoint) =>
        collection(endpoint, tokens.access_token, range.start, range.end),
      ),
    );
    const collections: Record<
      string,
      Awaited<ReturnType<typeof collection>>
    > = {};
    const warnings: string[] = [];
    let count = 0;
    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result.status === "fulfilled") {
        collections[endpoints[i]] = result.value;
        count++;
      } else {
        if (result.reason instanceof OuraError && result.reason.status === 401)
          throw result.reason;
        warnings.push(
          result.reason instanceof OuraError
            ? result.reason.message
            : `${endpoints[i].replaceAll("_", " ")} is temporarily unavailable. Try refreshing.`,
        );
      }
    }
    if (!count)
      return NextResponse.json(
        {
          error:
            "Oura data is temporarily unavailable. Try refreshing shortly.",
          warnings,
        },
        { status: 502, headers: privateHeaders },
      );
    return NextResponse.json(
      {
        source: "oura",
        connected: true,
        configured: true,
        days: aggregate(month, collections),
        warnings,
      },
      { headers: privateHeaders },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof OuraError
            ? error.message
            : "Unable to reach Oura. Try again shortly.",
        reconnect: error instanceof OuraError && error.status === 401,
      },
      {
        status: error instanceof OuraError && error.status === 401 ? 401 : 502,
        headers: privateHeaders,
      },
    );
  }
}
