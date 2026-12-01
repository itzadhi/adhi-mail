import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const wasmPath = path.resolve(process.cwd(), "workers/rust/adhi_mail_api.wasm");
const wasmBytes = fs.readFileSync(wasmPath);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const exports = instance.exports as any;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function writeStr(str: string): [number, number] {
  const bytes = encoder.encode(str);
  if (bytes.length === 0) return [0, 0];
  const ptr = exports.rust_alloc(bytes.length);
  new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
  return [ptr, bytes.length];
}

function readPacked(packed: bigint): string {
  const ptr = Number((packed >> 32n) & 0xffffffffn);
  const len = Number(packed & 0xffffffffn);
  if (!ptr || !len) return "";
  const text = decoder.decode(new Uint8Array(exports.memory.buffer, ptr, len));
  exports.rust_free(ptr, len);
  return text;
}

describe("Rust WebAssembly API Core", () => {
  it("returns health payload from rust-wasm", () => {
    const res = JSON.parse(readPacked(exports.rust_api_health()));
    assert.equal(res.status, "ok");
    assert.equal(res.runtime, "rust-wasm");
  });

  it("dispatches REST API routes in Rust", () => {
    const [mPtr, mLen] = writeStr("GET");
    const [pPtr, pLen] = writeStr("/api/v1/mailboxes/adhi@itzadhi.in/messages");
    const res = JSON.parse(readPacked(exports.rust_route_dispatch(mPtr, mLen, pPtr, pLen)));
    exports.rust_free(mPtr, mLen);
    exports.rust_free(pPtr, pLen);
    assert.equal(res.target, "messages");
    assert.equal(res.runtime, "rust-wasm");
  });

  it("enforces RBAC hierarchy and explicit deny in Rust", () => {
    const [rPtr, rLen] = writeStr("member");
    const [sPtr, sLen] = writeStr("active");
    const [aPtr, aLen] = writeStr("mailboxes:read");
    const [mPtr, mLen] = writeStr("deny");
    const verdict = JSON.parse(
      readPacked(exports.rust_authorize(rPtr, rLen, sPtr, sLen, 0, aPtr, aLen, mPtr, mLen, 0, 0, 0, 0))
    );
    exports.rust_free(rPtr, rLen);
    exports.rust_free(sPtr, sLen);
    exports.rust_free(aPtr, aLen);
    exports.rust_free(mPtr, mLen);
    assert.equal(verdict.allowed, false);
    assert.match(verdict.reason, /Explicit deny/);
  });

  it("computes FIPS 180-4 SHA-256 hex digest in Rust", () => {
    const [ptr, len] = writeStr("adhi-mail");
    const hex = readPacked(exports.rust_sha256_hex(ptr, len));
    exports.rust_free(ptr, len);
    assert.equal(hex.length, 64);
    assert.match(hex, /^[0-9a-f]{64}$/);
  });

  it("extracts 6-digit OTP and GitHub provider in Rust", () => {
    const [sPtr, sLen] = writeStr("[org/repo] CI build failed");
    const [fPtr, fLen] = writeStr("notifications@github.com");
    const [bPtr, bLen] = writeStr("Your verification code is 482910.");
    const parsed = JSON.parse(readPacked(exports.rust_parse_dev(sPtr, sLen, fPtr, fLen, bPtr, bLen)));
    exports.rust_free(sPtr, sLen);
    exports.rust_free(fPtr, fLen);
    exports.rust_free(bPtr, bLen);
    assert.equal(parsed.provider, "github");
    assert.equal(parsed.status, "failed");
    assert.equal(parsed.otpCode, "482910");
  });

  it("ignores random 6-digit numbers and CSS hex colors in Rust", () => {
    const [sPtr, sLen] = writeStr("Weekly product updates");
    const [fPtr, fLen] = writeStr("news@example.com");
    const [bPtr, bLen] = writeStr('<div style="color:#123456">Order #482910 confirmed on 2026-12-01.</div>');
    const parsed = JSON.parse(readPacked(exports.rust_parse_dev(sPtr, sLen, fPtr, fLen, bPtr, bLen)));
    exports.rust_free(sPtr, sLen);
    exports.rust_free(fPtr, fLen);
    exports.rust_free(bPtr, bLen);
    assert.equal(parsed.otpCode, null);
  });
});
