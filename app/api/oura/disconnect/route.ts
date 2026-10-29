import { NextRequest, NextResponse } from "next/server";
import {
  appUrl,
  readSession,
  SESSION_COOKIE,
  FLOW_COOKIE,
  cookieOptions,
} from "@/lib/session";
import { storage } from "@/lib/store";
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== appUrl())
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  try {
    const owner = await readSession();
    if (owner) await storage.disconnect(owner);
  } catch {
    return NextResponse.json(
      { error: "Could not disconnect. Try again." },
      { status: 503 },
    );
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", cookieOptions(0));
  response.cookies.set(FLOW_COOKIE, "", cookieOptions(0));
  return response;
}
