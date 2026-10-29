import { randomBytes, createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  appUrl,
  configured,
  FLOW_COOKIE,
  seal,
  cookieOptions,
} from "@/lib/session";
export const runtime = "nodejs";
export async function GET() {
  if (!configured())
    return NextResponse.redirect(new URL("/?connection=setup", appUrl()));
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const url = new URL("https://cloud.ouraring.com/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: process.env.OURA_CLIENT_ID!,
    redirect_uri: `${appUrl()}/api/oura/callback`,
    response_type: "code",
    // Oura's documented default requests every scope enabled for the application.
    // The owner explicitly opted into all available data categories.
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  const response = NextResponse.redirect(url);
  response.cookies.set(
    FLOW_COOKIE,
    await seal({ state, verifier }, "flow", 600),
    cookieOptions(600),
  );
  return response;
}
