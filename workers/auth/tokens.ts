// Cryptographic token & session management for Adhi Mail
// Uses Web Crypto API (HMAC-SHA256, SHA-256)

export interface SessionPayload {
  userId: string;
  email: string;
  username: string;
  role: string;
  expiresAt: number;
}

function base64Url(bytes: ArrayBuffer | Uint8Array): string {
  const value = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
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
