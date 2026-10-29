import { NextRequest, NextResponse } from "next/server";
import { demoDays, monthRange, today } from "@/lib/data";
import { appUrl, configured, readSession } from "@/lib/session";
import { savedDashboard } from "@/lib/sync";
import { OuraError } from "@/lib/oura";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const month =
    request.nextUrl.searchParams.get("month") || today().slice(0, 7);
  try {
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
        {
          source: "demo",
          connected: false,
          configured: configured(),
          callbackUrl: `${appUrl()}/api/oura/callback`,
          days: demoDays(month),
          warnings: [],
        },
        { headers },
      );
    return NextResponse.json(await savedDashboard(owner, month), { headers });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof OuraError
            ? error.message
            : "Saved data could not be loaded. Please try again.",
      },
      { status: error instanceof OuraError ? error.status : 503, headers },
    );
  }
}
