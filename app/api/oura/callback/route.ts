import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  appUrl,
  configured,
  FLOW_COOKIE,
  SESSION_COOKIE,
  unseal,
  seal,
  cookieOptions,
} from "@/lib/session";
import { storage } from "@/lib/store";
import { exchange, ouraGet } from "@/lib/oura";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(
    new URL("/?connection=error", appUrl()),
  );
  response.cookies.set(FLOW_COOKIE, "", cookieOptions(0));
  try {
    if (!configured()) return response;
    const flow = await unseal<{ state: string; verifier: string }>(
      request.cookies.get(FLOW_COOKIE)?.value,
      "flow",
    );
    const state = request.nextUrl.searchParams.get("state");
    const code = request.nextUrl.searchParams.get("code");
    if (
      !flow ||
      !state ||
      !code ||
      state.length !== flow.state.length ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(flow.state))
    )
      return response;
    const token = await exchange({
      grant_type: "authorization_code",
      code,
      code_verifier: flow.verifier,
      redirect_uri: `${appUrl()}/api/oura/callback`,
    });
    const owner = await ouraGet("personal_info", token.access_token);
    if (
      typeof owner.id !== "string" ||
      (process.env.OURA_OWNER_ID && owner.id !== process.env.OURA_OWNER_ID) ||
      (process.env.OURA_OWNER_EMAIL &&
        (typeof owner.email !== "string" ||
          owner.email.toLowerCase() !==
            process.env.OURA_OWNER_EMAIL.toLowerCase()))
    )
      return response;
    const identity = await storage.connect({
      ...token,
      owner_id: owner.id,
      owner_email: owner.email,
    });
    const success = NextResponse.redirect(
      new URL("/?connection=success", appUrl()),
    );
    success.cookies.set(FLOW_COOKIE, "", cookieOptions(0));
    success.cookies.set(
      SESSION_COOKIE,
      await seal(identity, "session", 60 * 60 * 24 * 30),
      cookieOptions(60 * 60 * 24 * 30),
    );
    return success;
  } catch {
    return response;
  }
}
