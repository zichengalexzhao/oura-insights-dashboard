import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET as connect } from "../app/api/oura/connect/route";
import { GET as callback } from "../app/api/oura/callback/route";
import { POST as disconnect } from "../app/api/oura/disconnect/route";
import type { Tokens } from "../lib/session";
import { storage } from "../lib/store";
import { FLOW_COOKIE, SESSION_COOKIE, seal, unseal } from "../lib/session";

test("OAuth rejects mismatched state and wrong owner before creating a session", async () => {
  const original = { ...process.env };
  const originalFetch = global.fetch;
  let calls = 0;
  Object.assign(process.env, {
    APP_URL: "http://127.0.0.1:3000",
    SESSION_SECRET: "a-secure-test-secret-at-least-32-characters",
    DATABASE_URL: "postgresql://test:test@example.com/test",
    TOKEN_ENCRYPTION_KEY: "test-token-encryption-key-at-least-32-characters",
    OURA_CLIENT_ID: "client",
    OURA_CLIENT_SECRET: "secret",
    OURA_OWNER_EMAIL: "alex@example.com",
  });
  delete process.env.OURA_OWNER_ID;
  global.fetch = async (input) => {
    calls++;
    return String(input).includes("/oauth/token")
      ? Response.json({
          access_token: "private-access",
          refresh_token: "private-refresh",
          expires_in: 3600,
        })
      : Response.json({
          id: "different-owner",
          email: "someone-else@example.com",
        });
  };
  try {
    const flow = await seal(
      { state: "expected-state", verifier: "test-verifier" },
      "flow",
      600,
    );
    const headers = { cookie: `${FLOW_COOKIE}=${flow}` };
    const invalid = await callback(
      new NextRequest(
        "http://127.0.0.1:3000/api/oura/callback?state=wrong&code=code",
        { headers },
      ),
    );
    assert.equal(calls, 0);
    assert.equal(
      invalid.headers.get("location"),
      "http://127.0.0.1:3000/?connection=error",
    );
    assert.equal(invalid.cookies.get(SESSION_COOKIE), undefined);
    const wrongOwner = await callback(
      new NextRequest(
        "http://127.0.0.1:3000/api/oura/callback?state=expected-state&code=code",
        { headers },
      ),
    );
    assert.equal(calls, 2);
    assert.equal(wrongOwner.cookies.get(SESSION_COOKIE), undefined);
    assert.equal(wrongOwner.cookies.get(FLOW_COOKIE)?.value, "");
  } finally {
    global.fetch = originalFetch;
    process.env = original;
  }
});

test("OAuth accepts only configured owner and stores only identity in HttpOnly cookie", async () => {
  const original = { ...process.env };
  const originalFetch = global.fetch;
  Object.assign(process.env, {
    APP_URL: "http://127.0.0.1:3000",
    SESSION_SECRET: "a-secure-test-secret-at-least-32-characters",
    DATABASE_URL: "postgresql://test:test@example.com/test",
    TOKEN_ENCRYPTION_KEY: "test-token-encryption-key-at-least-32-characters",
    OURA_CLIENT_ID: "client",
    OURA_CLIENT_SECRET: "secret",
    OURA_OWNER_EMAIL: "alex@example.com",
  });
  delete process.env.OURA_OWNER_ID;
  const connection = mock.method(storage, "connect", async (tokens: Tokens) => {
    assert.equal(tokens.access_token, "private-access");
    assert.equal(tokens.owner_id, "owner");
    return { session_id: "server-side-session-id", owner_id: "owner" };
  });
  global.fetch = async (input) =>
    String(input).includes("/oauth/token")
      ? Response.json({
          access_token: "private-access",
          refresh_token: "private-refresh",
          expires_in: 3600,
        })
      : Response.json({ id: "owner", email: "Alex@example.com" });
  try {
    const flow = await seal(
      { state: "expected-state", verifier: "test-verifier" },
      "flow",
      600,
    );
    const response = await callback(
      new NextRequest(
        "http://127.0.0.1:3000/api/oura/callback?state=expected-state&code=code",
        { headers: { cookie: `${FLOW_COOKIE}=${flow}` } },
      ),
    );
    assert.equal(
      response.headers.get("location"),
      "http://127.0.0.1:3000/?connection=success",
    );
    const cookie = response.cookies.get(SESSION_COOKIE)!;
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.value.includes("private-access"), false);
    assert.equal(connection.mock.callCount(), 1);
    const identity = await unseal<Record<string, unknown>>(
      cookie.value,
      "session",
    );
    assert.equal(identity?.access_token, undefined);
    assert.equal(identity?.session_id, "server-side-session-id");
    assert.equal(
      (await unseal<{ owner_id: string }>(cookie.value, "session"))?.owner_id,
      "owner",
    );
  } finally {
    global.fetch = originalFetch;
    connection.mock.restore();
    process.env = original;
  }
});
test("disconnect refuses cross-origin requests", async () => {
  const original = process.env.APP_URL;
  process.env.APP_URL = "http://127.0.0.1:3000";
  try {
    const response = await disconnect(
      new NextRequest("http://127.0.0.1:3000/api/oura/disconnect", {
        method: "POST",
        headers: { origin: "https://attacker.example" },
      }),
    );
    assert.equal(response.status, 403);
    assert.equal(response.cookies.get(SESSION_COOKIE), undefined);
  } finally {
    process.env.APP_URL = original;
  }
});

test("Oura authorization requests the dashboard permissions with state and PKCE", async () => {
  const original = { ...process.env };
  Object.assign(process.env, {
    APP_URL: "http://127.0.0.1:3000",
    DATABASE_URL: "postgresql://test:test@example.com/test",
    TOKEN_ENCRYPTION_KEY: "test-token-encryption-key-at-least-32-characters",
    SESSION_SECRET: "a-secure-test-secret-at-least-32-characters",
    OURA_CLIENT_ID: "test-client",
    OURA_CLIENT_SECRET: "test-secret",
    OURA_OWNER_EMAIL: "alex@example.com",
  });
  try {
    const response = await connect();
    const url = new URL(response.headers.get("location")!);
    assert.equal(url.origin, "https://cloud.ouraring.com");
    assert.deepEqual(
      new Set(url.searchParams.get("scope")!.split(" ")),
      new Set(["daily", "personal", "email", "stress"]),
    );
    assert.equal(
      url.searchParams.get("redirect_uri"),
      "http://127.0.0.1:3000/api/oura/callback",
    );
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.ok(url.searchParams.get("state"));
    const flow = await unseal<{ state: string; verifier: string }>(
      response.cookies.get(FLOW_COOKIE)!.value,
      "flow",
    );
    assert.equal(flow?.state, url.searchParams.get("state"));
    assert.ok(flow?.verifier);
  } finally {
    process.env = original;
  }
});
