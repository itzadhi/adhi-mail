import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createSessionToken,
  verifySessionToken,
  hashApiKey,
  generateApiKey,
  generateInviteToken,
  constantTimeEqual,
} from "../workers/auth/tokens.ts";

describe("Cryptographic Tokens & Sessions", () => {
  const secret = "super-secret-test-key-32-chars-long!";

  it("creates and verifies valid session tokens", async () => {
    const payload = {
      userId: "usr_123",
      email: "test@itzadhi.in",
      username: "tester",
      role: "member",
      expiresAt: Date.now() + 60000,
    };

    const token = await createSessionToken(secret, payload);
    assert.ok(token.includes("."));

    const verified = await verifySessionToken(secret, token);
    assert.ok(verified);
    assert.equal(verified?.userId, "usr_123");
    assert.equal(verified?.email, "test@itzadhi.in");
  });

  it("rejects tampered session tokens", async () => {
    const payload = {
      userId: "usr_123",
      email: "test@itzadhi.in",
      username: "tester",
      role: "member",
      expiresAt: Date.now() + 60000,
    };

    const token = await createSessionToken(secret, payload);
    const tampered = token.slice(0, -3) + "xyz";
    const verified = await verifySessionToken(secret, tampered);
    assert.equal(verified, null);
  });

  it("rejects expired session tokens", async () => {
    const payload = {
      userId: "usr_123",
      email: "test@itzadhi.in",
      username: "tester",
      role: "member",
      expiresAt: Date.now() - 1000, // already expired
    };

    const token = await createSessionToken(secret, payload);
    const verified = await verifySessionToken(secret, token);
    assert.equal(verified, null);
  });

  it("hashes API keys deterministically", async () => {
    const key = "adhi_live_abc123";
    const hash1 = await hashApiKey(secret, key);
    const hash2 = await hashApiKey(secret, key);
    assert.equal(hash1, hash2);

    const hashOther = await hashApiKey(secret, "adhi_live_other");
    assert.notEqual(hash1, hashOther);
  });

  it("generates API keys with expected format and prefix", () => {
    const { key, prefix, id } = generateApiKey("adhi_live");
    assert.ok(key.startsWith("adhi_live_"));
    assert.equal(prefix, "adhi_live");
    assert.ok(id.length > 10);
  });

  it("constantTimeEqual returns true only for matching strings", () => {
    assert.equal(constantTimeEqual("secret_hash_value", "secret_hash_value"), true);
    assert.equal(constantTimeEqual("secret_hash_value", "secret_hash_other"), false);
    assert.equal(constantTimeEqual("short", "longer_string"), false);
  });
});
