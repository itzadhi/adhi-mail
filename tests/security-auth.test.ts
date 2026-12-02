import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  validatePasswordStrength,
  createSessionToken,
  verifySessionToken,
} from "../workers/auth/tokens";

describe("Security Hardening & Password Auth", () => {
  it("rejects weak or short passwords", () => {
    assert.equal(validatePasswordStrength("short1A!").valid, false);
    assert.equal(validatePasswordStrength("alllowercaseletters").valid, false);
    assert.equal(validatePasswordStrength("ALLUPPERCASE123").valid, false);
    assert.equal(validatePasswordStrength("AdhiMail1234").valid, true);
    assert.equal(validatePasswordStrength("AdhiMail#2026").valid, true);
  });

  it("hashes and verifies PBKDF2-SHA256 passwords safely", async () => {
    const hash = await hashPassword("AdhiMail#2026!");
    assert.ok(hash.startsWith("pbkdf2$100000$"));
    assert.equal(await verifyPassword("AdhiMail#2026!", hash), true);
    assert.equal(await verifyPassword("WrongPassword#2026!", hash), false);
    assert.equal(await verifyPassword("AdhiMail#2026!", "corrupted$hash"), false);
  });

  it("preserves sid and iat claims in signed session tokens", async () => {
    const secret = "test-secret-key-for-sessions-123456";
    const iat = Date.now();
    const token = await createSessionToken(secret, {
      userId: "usr_123",
      email: "user@example.com",
      username: "user",
      role: "member",
      sid: "sess_abc",
      iat,
      expiresAt: iat + 60_000,
    });
    const decoded = await verifySessionToken(secret, token);
    assert.ok(decoded);
    assert.equal(decoded?.sid, "sess_abc");
    assert.equal(decoded?.iat, iat);
  });
});
