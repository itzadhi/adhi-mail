// Cryptographic token & session management for Adhi Mail
// Uses Web Crypto API (HMAC-SHA256, SHA-256)

export interface SessionPayload {
  userId: string;
  email: string;
  username: string;
  role: string;
  expiresAt: number;
  sid?: string;
  iat?: number;
}

function base64Url(bytes: ArrayBuffer | Uint8Array): string {
  const value = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hmacSign(secret: string, value: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(value));
  return base64Url(sig);
}

export async function sha256Hex(value: string): Promise<string> {
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function createSessionToken(
  secret: string,
  payload: SessionPayload,
): Promise<string> {
  const jsonStr = JSON.stringify(payload);
  const encoded = base64Url(new TextEncoder().encode(jsonStr));
  const sig = await hmacSign(secret, `session:${encoded}`);
  return `${encoded}.${sig}`;
}

export async function verifySessionToken(
  secret: string,
  token: string,
): Promise<SessionPayload | null> {
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  try {
    const expectedSig = await hmacSign(secret, `session:${encoded}`);
    if (!constantTimeEqual(expectedSig, sig)) return null;
    const jsonStr = new TextDecoder().decode(fromBase64Url(encoded));
    const payload = JSON.parse(jsonStr) as SessionPayload;
    if (payload.expiresAt < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function hashApiKey(secret: string, rawKey: string): Promise<string> {
  return hmacSign(secret, `apikey:${rawKey}`);
}

export async function hashInviteToken(secret: string, rawToken: string): Promise<string> {
  return hmacSign(secret, `invite:${rawToken}`);
}

export function generateApiKey(prefix = "adhi_live"): { key: string; prefix: string; id: string } {
  const id = crypto.randomUUID();
  const entropy = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const key = `${prefix}_${entropy}`;
  return { key, prefix, id };
}

export function generateInviteToken(): string {
  return `adhi_inv_${crypto.randomUUID().replace(/-/g, "")}${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

export function validatePasswordStrength(password: string): { valid: boolean; score: number; reason?: string } {
  if (typeof password !== "string" || password.length < 10) {
    return { valid: false, score: 1, reason: "Password must be at least 10 characters long" };
  }
  if (password.length > 128) {
    return { valid: false, score: 1, reason: "Password must be at most 128 characters" };
  }
  let checks = 0;
  if (/[a-z]/.test(password)) checks++;
  if (/[A-Z]/.test(password)) checks++;
  if (/[0-9]/.test(password)) checks++;
  if (/[^a-zA-Z0-9]/.test(password)) checks++;
  if (checks < 3) {
    return {
      valid: false,
      score: checks,
      reason: "Include at least 3 of: lowercase, uppercase, number, or symbol",
    };
  }
  return { valid: true, score: checks >= 4 && password.length >= 14 ? 5 : checks + (password.length >= 12 ? 1 : 0) };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 100_000;
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return `pbkdf2$${iterations}$${base64Url(salt)}$${base64Url(derived)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 500_000) return false;
  try {
    const salt = fromBase64Url(parts[2]);
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const derived = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
      keyMaterial,
      256,
    );
    return constantTimeEqual(base64Url(derived), parts[3]);
  } catch {
    return false;
  }
}
