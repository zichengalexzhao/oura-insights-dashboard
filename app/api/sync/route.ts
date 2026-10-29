import { NextRequest, NextResponse } from "next/server";
import { appUrl, readSession } from "@/lib/session";
import { monthRange } from "@/lib/data";
import { syncMonth } from "@/lib/sync";
import { OuraError } from "@/lib/oura";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (request.headers.get("origin") !== appUrl())
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403, headers },
    );
  let month: string;
  try {
    month = (await request.json()).month;
    monthRange(month);
  } catch {
    return NextResponse.json(
      { error: "Invalid month. Use YYYY-MM." },
      { status: 400, headers },
    );
  }
  try {
    const owner = await readSession();
    if (!owner)
      return NextResponse.json(
        { error: "Connect your Oura account first." },
        { status: 401, headers },
      );
    const result = await syncMonth(owner, month);
    return NextResponse.json(result, {
      status:
        result.status === "failed"
          ? 502
          : result.status === "reconnect"
            ? 401
            : 200,
      headers,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof OuraError
            ? error.message
            : "Sync could not finish. Saved data is unchanged; try again shortly.",
      },
      { status: error instanceof OuraError ? error.status : 503, headers },
    );
  }
}
