import { NextRequest, NextResponse } from "next/server";
import {
  appUrl,
  SESSION_COOKIE,
  FLOW_COOKIE,
  cookieOptions,
} from "@/lib/session";
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== appUrl())
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", cookieOptions(0));
  response.cookies.set(FLOW_COOKIE, "", cookieOptions(0));
  return response;
}
