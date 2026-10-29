import { test } from "node:test";
import assert from "node:assert/strict";
import { seal, unseal } from "../lib/session";
test("session encryption rejects tampering and cookies from another purpose", async () => {
  const original = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET =
    "test-secret-that-has-at-least-thirty-two-characters";
  try {
    const encrypted = await seal({ access_token: "private" }, "session", 60);
    assert.equal(encrypted.includes("private"), false);
    assert.equal(
      (await unseal<{ access_token: string }>(encrypted, "session"))
        ?.access_token,
      "private",
    );
    assert.equal(await unseal(encrypted, "flow"), null);
    const pieces = encrypted.split(".");
    pieces[3] = (pieces[3][0] === "a" ? "b" : "a") + pieces[3].slice(1);
    assert.equal(await unseal(pieces.join("."), "session"), null);
  } finally {
    process.env.SESSION_SECRET = original;
  }
});
