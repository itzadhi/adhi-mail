// Hardened Auth Routes: Sign In (Password / 2FA), Verified Registration, OTP, Password Reset, Session Control
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import {
  createSessionToken,
  hashPassword,
  hmacSign,
  validatePasswordStrength,
  verifyPassword,
} from "../../auth/tokens";
import { PERMANENT_OWNER_EMAIL, PERMANENT_OWNER_USERNAME } from "../../auth/roles";
import { sendEmail } from "../../email-sender";
import type { UserRow } from "../../db/types";

export const authRouter = new Hono<ApiContext>();

const OTP_TTL_SECONDS = 600; // 10 minutes
const LOCKOUT_SECONDS = 900; // 15 minutes
const MAX_FAILED_ATTEMPTS = 5;

interface StoredCredential {
  passwordHash?: string;
  twoFactorEnabled?: boolean;
  failedLoginCount?: number;
  lockedUntil?: number;
  updatedAt: string;
}

interface PendingRegistration {
  email: string;
  displayName: string;
  handle: string;
  passwordHash: string;
  createdAt: string;
}

const LoginSchema = z.object({
  identifier: z.string().min(1).max(160).optional(),
  email: z.string().min(1).max(160).optional(),
  password: z.string().min(1).max(128),
});

const RegisterSchema = z.object({
  email: z.string().email(),
  displayName: z.string().trim().min(2).max(60),
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9._-]{1,26}[a-z0-9]$/, "Handle must be 3-28 letters, digits, dots, hyphens, or underscores"),
  password: z.string().min(10).max(128),
});

const RequestOtpSchema = z.object({
  email: z.string().email(),
  purpose: z.enum(["login", "register", "reset"]).optional(),
});

const VerifyOtpSchema = z.object({
  email: z.string().email(),
  code: z.string().trim().length(6),
  displayName: z.string().max(60).optional(),
  username: z.string().max(30).optional(),
});

const ResetPasswordSchema = z.object({
  email: z.string().email(),
  code: z.string().trim().length(6),
  newPassword: z.string().min(10).max(128),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(10).max(128),
});

const Toggle2faSchema = z.object({
  enabled: z.boolean(),
});

function isLocalHostRequest(urlStr: string): boolean {
  try {
    const host = new URL(urlStr).hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
}

async function getCredential(kv: KVNamespace | undefined, email: string): Promise<StoredCredential | null> {
  if (!kv) return null;
  const raw = await kv.get(`auth:cred:${email.toLowerCase()}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredCredential;
  } catch {
    return null;
  }
}

async function putCredential(kv: KVNamespace | undefined, email: string, cred: StoredCredential): Promise<void> {
  if (!kv) return;
  await kv.put(`auth:cred:${email.toLowerCase()}`, JSON.stringify(cred));
}

async function resolveUserByIdentifier(c: any, rawIdentifier: string): Promise<UserRow | null> {
  const db = c.get("db");
  const trimmed = rawIdentifier.trim().toLowerCase();
  const byEmail = await db.getUserByEmail(trimmed);
  if (byEmail) return byEmail;

  const domain = (c.env.DOMAINS || "itzadhi.in").split(",")[0].trim().toLowerCase();
  const handle = trimmed.includes("@") ? trimmed.split("@")[0] : trimmed;
  const mailboxEmail = `${handle}@${domain}`;

  const byMailbox = (await c.env.DB.prepare(
    `SELECT u.* FROM users u
     LEFT JOIN mailbox_members mm ON mm.user_id = u.id
     WHERE u.username = ?1 COLLATE NOCASE OR mm.mailbox_id = ?2 COLLATE NOCASE
     LIMIT 1`,
  )
    .bind(handle, mailboxEmail)
    .first()) as UserRow | null;
  return byMailbox;
}

async function sendOtpEmail(c: any, email: string, subject: string, intro: string): Promise<{ code: string; sent: boolean }> {
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
  const otpHash = await hmacSign(c.env.ADHI_AUTH_SECRET, `otp:${email}:${code}`);

  if (c.env.KV) {
    await c.env.KV.put(`otp:${email}`, JSON.stringify({ hash: otpHash, attempts: 0 }), {
      expirationTtl: OTP_TTL_SECONDS,
    });
  }

  const domain = (c.env.DOMAINS || "itzadhi.in").split(",")[0].trim() || "itzadhi.in";
  try {
    if (c.env.EMAIL) {
      await sendEmail(c.env.EMAIL, {
        from: { email: `auth@${domain}`, name: "Adhi Mail Security" },
        to: email,
        subject,
        text: `${intro}\n\nVerification code: ${code}\n\nThis code expires in 10 minutes. Never share it with anyone.`,
      });
      return { code, sent: true };
    }
  } catch {
    // fallback handled below
  }
  return { code, sent: false };
}

async function verifyStoredOtp(c: any, email: string, code: string): Promise<{ ok: boolean; error?: string; status?: number }> {
  if (c.env.KV) {
    const locked = await c.env.KV.get(`otp_lock:${email}`);
    if (locked) {
      return { ok: false, error: "Too many incorrect attempts. Try again in 15 minutes.", status: 429 };
    }

    const raw = await c.env.KV.get(`otp:${email}`);
    if (raw) {
      let record: { hash: string; attempts: number };
      try {
        record = raw.startsWith("{") ? JSON.parse(raw) : { hash: raw, attempts: 0 };
      } catch {
        record = { hash: raw, attempts: 0 };
      }
      const computed = await hmacSign(c.env.ADHI_AUTH_SECRET, `otp:${email}:${code}`);
      if (record.hash === computed) {
        await c.env.KV.delete(`otp:${email}`);
        return { ok: true };
      }

      const nextAttempts = (record.attempts || 0) + 1;
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        await c.env.KV.delete(`otp:${email}`);
        await c.env.KV.put(`otp_lock:${email}`, "1", { expirationTtl: LOCKOUT_SECONDS });
        return { ok: false, error: "Too many incorrect codes. Locked for 15 minutes.", status: 429 };
      }
      await c.env.KV.put(`otp:${email}`, JSON.stringify({ hash: record.hash, attempts: nextAttempts }), {
        expirationTtl: OTP_TTL_SECONDS,
      });
    }
  }

  // Strictly scoped local development bypass on localhost only
  if (code === "123456" && isLocalHostRequest(c.req.url)) {
    return { ok: true };
  }

  return { ok: false, error: "Invalid or expired verification code", status: 401 };
}

async function provisionUserAndMailbox(
  c: any,
  params: { email: string; displayName?: string; preferredHandle?: string; passwordHash?: string },
): Promise<UserRow> {
  const db = c.get("db");
  const now = new Date().toISOString();
  const email = params.email.toLowerCase().trim();
  const isOwner = email === PERMANENT_OWNER_EMAIL;
  const rawLocal = (params.preferredHandle || email.split("@")[0] || "user")
    .replace(/[^a-z0-9._-]/gi, "")
    .toLowerCase() || "user";

  const existingUsername = await c.env.DB.prepare("SELECT id FROM users WHERE username = ?1 COLLATE NOCASE")
    .bind(rawLocal)
    .first();

  const username = isOwner
    ? PERMANENT_OWNER_USERNAME
    : existingUsername
      ? `${rawLocal}_${crypto.randomUUID().slice(0, 4)}`
      : rawLocal;

  const userId = isOwner ? "usr_owner_itzadhi206" : `usr_${crypto.randomUUID().slice(0, 12)}`;
  const displayName = params.displayName?.trim() || (isOwner ? "Adhi (Owner)" : rawLocal);

  const user: UserRow = {
    id: userId,
    email,
    username,
    display_name: displayName,
    avatar_url: "/adhi-logo.png",
    role: isOwner ? "owner" : "member",
    status: "active",
    created_at: now,
    updated_at: now,
  };
  await db.createUser(user);

  if (params.passwordHash) {
    await putCredential(c.env.KV, email, {
      passwordHash: params.passwordHash,
      twoFactorEnabled: false,
      failedLoginCount: 0,
      updatedAt: now,
    });
  }

  if (!isOwner) {
    const domain = (c.env.DOMAINS || "itzadhi.in").split(",")[0].trim() || "itzadhi.in";
    const safePrefix = rawLocal.replace(/[^a-z0-9.-]/g, "-").slice(0, 28) || "mail";
    let mbEmail = `${safePrefix}@${domain}`;
    const mbExists = await db.getMailboxById(mbEmail);
    if (mbExists) {
      mbEmail = `${safePrefix}-${crypto.randomUUID().slice(0, 4)}@${domain}`;
    }

    await db.createMailbox({
      id: mbEmail,
      email: mbEmail,
      name: displayName,
      description: `Personal mailbox for ${displayName}`,
      is_default: 0,
      settings_json: JSON.stringify({}),
      created_at: now,
      updated_at: now,
    });

    const folders = ["inbox", "sent", "drafts", "scheduled", "trash", "spam", "archive"];
    for (const slug of folders) {
      await db.createFolder({
        id: `fld_${slug}_${mbEmail}`,
        mailbox_id: mbEmail,
        name: slug.charAt(0).toUpperCase() + slug.slice(1),
        slug,
        is_system: 1,
        created_at: now,
      });
    }

    await c.env.DB.prepare(
      `INSERT INTO mailbox_members (id, mailbox_id, user_id, permission, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(mailbox_id, user_id) DO NOTHING`,
    )
      .bind(crypto.randomUUID(), mbEmail, user.id, "admin", now)
      .run();

    await db.recordAudit({
      id: crypto.randomUUID(),
      user_id: user.id,
      action: "user.registered",
      resource_type: "user",
      resource_id: user.id,
      details_json: JSON.stringify({ email, mailbox: mbEmail }),
      ip_address: c.req.header("cf-connecting-ip") || null,
      user_agent: c.req.header("user-agent") || null,
      request_id: c.get("requestId"),
      created_at: now,
    });
  }

  return user;
}

async function issueSessionResponse(c: any, user: UserRow, action: string) {
  const sessionTtl = 7 * 24 * 60 * 60 * 1000;
  const sid = crypto.randomUUID();
  const iat = Date.now();
  const token = await createSessionToken(c.env.ADHI_AUTH_SECRET, {
    userId: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    sid,
    iat,
    expiresAt: iat + sessionTtl,
  });

  try {
    const db = c.get("db");
    await db.recordAudit({
      id: crypto.randomUUID(),
      user_id: user.id,
      action,
      resource_type: "session",
      resource_id: sid,
      details_json: JSON.stringify({ email: user.email }),
      ip_address: c.req.header("cf-connecting-ip") || null,
      user_agent: c.req.header("user-agent") || null,
      request_id: c.get("requestId"),
      created_at: new Date().toISOString(),
    });
  } catch {
    // non-fatal audit write
  }

  c.header("Cache-Control", "no-store");
  c.header("Set-Cookie", `adhi_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${sessionTtl / 1000}`);

  return c.json({
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.display_name,
      avatarUrl: user.avatar_url,
      role: user.role,
      isPermanentOwner: user.role === "owner",
    },
    token,
  });
}

// Check workspace handle availability during registration
authRouter.get("/check-handle", async (c) => {
  const raw = (c.req.query("handle") || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  const domain = (c.env.DOMAINS || "itzadhi.in").split(",")[0].trim() || "itzadhi.in";
  if (raw.length < 3 || raw.length > 28) {
    return c.json({ available: false, normalized: raw, email: `${raw}@${domain}`, reason: "Must be 3-28 characters" });
  }
  const db = c.get("db");
  const candidateEmail = `${raw}@${domain}`;
  const mb = await db.getMailboxById(candidateEmail);
  const existingUser = await c.env.DB.prepare("SELECT id FROM users WHERE username = ?1 COLLATE NOCASE")
    .bind(raw)
    .first();
  return c.json({
    available: !mb && !existingUser,
    normalized: raw,
    email: candidateEmail,
  });
});

async function checkAndSetOtpCooldown(kv: KVNamespace | undefined, email: string): Promise<string | null> {
  if (!kv) return null;
  const key = `otp_cd:${email}`;
  const raw = await kv.get(key);
  if (raw) {
    const lastSentAt = parseInt(raw, 10);
    if (Number.isFinite(lastSentAt) && Date.now() - lastSentAt < 30_000) {
      const waitSec = Math.max(1, Math.ceil((30_000 - (Date.now() - lastSentAt)) / 1000));
      return `Please wait ${waitSec}s before requesting another verification code.`;
    }
  }
  // Cloudflare KV requires expirationTtl >= 60 seconds
  await kv.put(key, String(Date.now()), { expirationTtl: 60 });
  return null;
}

// Password-based Registration (requires email OTP verification before activation)
authRouter.post("/register", async (c) => {
  const body = RegisterSchema.parse(await c.req.json());
  const email = body.email.toLowerCase().trim();
  const db = c.get("db");

  const strength = validatePasswordStrength(body.password);
  if (!strength.valid) {
    return c.json({ error: strength.reason || "Password is too weak", code: "WEAK_PASSWORD" }, 400);
  }

  const existingUser = await db.getUserByEmail(email);
  if (existingUser) {
    return c.json({ error: "An account with this email already exists. Please sign in instead.", code: "EMAIL_TAKEN" }, 409);
  }

  const domain = (c.env.DOMAINS || "itzadhi.in").split(",")[0].trim() || "itzadhi.in";
  const handleEmail = `${body.handle}@${domain}`;
  const existingMailbox = await db.getMailboxById(handleEmail);
  const existingHandleUser = await c.env.DB.prepare("SELECT id FROM users WHERE username = ?1 COLLATE NOCASE")
    .bind(body.handle)
    .first();
  if (existingMailbox || existingHandleUser) {
    return c.json({ error: `${handleEmail} is already taken. Choose another handle.`, code: "HANDLE_TAKEN" }, 409);
  }

  const cooldownError = await checkAndSetOtpCooldown(c.env.KV, email);
  if (cooldownError) {
    return c.json({ error: cooldownError, code: "RATE_LIMITED" }, 429);
  }

  if (c.env.KV) {
    const passwordHash = await hashPassword(body.password);
    const pending: PendingRegistration = {
      email,
      displayName: body.displayName,
      handle: body.handle,
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    await c.env.KV.put(`reg:${email}`, JSON.stringify(pending), { expirationTtl: OTP_TTL_SECONDS });
  }

  const { code, sent } = await sendOtpEmail(
    c,
    email,
    "Verify your new Adhi Mail account",
    `Welcome to Adhi Mail (${handleEmail}). Enter the code below to finish activating your account:`,
  );

  return c.json({
    message: sent ? "Verification code sent to your email." : "Verification code generated.",
    ...(isLocalHostRequest(c.req.url) ? { debugCode: code } : {}),
  });
});

// Password Sign In (with brute-force lockout & optional 2FA OTP step)
authRouter.post("/login", async (c) => {
  const body = LoginSchema.parse(await c.req.json());
  const identifier = (body.identifier || body.email || "").trim().toLowerCase();
  if (!identifier) {
    return c.json({ error: "Email or workspace handle is required", code: "VALIDATION_ERROR" }, 400);
  }

  const user = await resolveUserByIdentifier(c, identifier);
  if (!user) {
    return c.json({ error: "Invalid email or password", code: "INVALID_CREDENTIALS" }, 401);
  }
  if (user.status !== "active") {
    return c.json({ error: "Account suspended or revoked", code: "ACCOUNT_INACTIVE" }, 403);
  }

  const cred = await getCredential(c.env.KV, user.email);
  if (cred?.lockedUntil && cred.lockedUntil > Date.now()) {
    const waitMins = Math.max(1, Math.ceil((cred.lockedUntil - Date.now()) / 60_000));
    return c.json({ error: `Account temporarily locked due to failed logins. Try again in ${waitMins} min.`, code: "ACCOUNT_LOCKED" }, 429);
  }

  if (!cred?.passwordHash) {
    return c.json(
      {
        error: "No password configured for this account yet. Sign in with Email Code or reset password to set one.",
        code: "PASSWORD_NOT_SET",
      },
      400,
    );
  }

  const match = await verifyPassword(body.password, cred.passwordHash);
  if (!match) {
    const fails = (cred.failedLoginCount || 0) + 1;
    const lockedUntil = fails >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_SECONDS * 1000 : undefined;
    await putCredential(c.env.KV, user.email, {
      ...cred,
      failedLoginCount: fails >= MAX_FAILED_ATTEMPTS ? 0 : fails,
      lockedUntil,
      updatedAt: new Date().toISOString(),
    });
    return c.json({ error: "Invalid email or password", code: "INVALID_CREDENTIALS" }, 401);
  }

  // Clear failed attempt count on success
  if (cred.failedLoginCount || cred.lockedUntil) {
    await putCredential(c.env.KV, user.email, {
      ...cred,
      failedLoginCount: 0,
      lockedUntil: undefined,
      updatedAt: new Date().toISOString(),
    });
  }

  if (cred.twoFactorEnabled) {
    const { code } = await sendOtpEmail(
      c,
      user.email,
      "Your Adhi Mail 2FA Verification Code",
      "A sign-in attempt verified your password. Enter this 6-digit code to finish signing in:",
    );
    return c.json({
      requiresOtp: true,
      email: user.email,
      message: "Enter the 6-digit verification code sent to your email.",
      ...(isLocalHostRequest(c.req.url) ? { debugCode: code } : {}),
    });
  }

  return issueSessionResponse(c, user, "auth.login_password");
});

authRouter.post("/request-otp", async (c) => {
  const body = RequestOtpSchema.parse(await c.req.json());
  const email = body.email.toLowerCase().trim();
  const db = c.get("db");

  const existingUser = await db.getUserByEmail(email);
  if (existingUser && existingUser.status !== "active") {
    return c.json({ error: "Account suspended or revoked.", code: "ACCOUNT_INACTIVE" }, 403);
  }

  const cooldownError = await checkAndSetOtpCooldown(c.env.KV, email);
  if (cooldownError) {
    return c.json({ error: cooldownError, code: "RATE_LIMITED" }, 429);
  }

  const { code, sent } = await sendOtpEmail(
    c,
    email,
    body.purpose === "reset" ? "Reset your Adhi Mail password" : "Your Adhi Mail Verification Code",
    body.purpose === "reset"
      ? "Enter the verification code below to reset your Adhi Mail password:"
      : "Use the verification code below to sign in to Adhi Mail:",
  );

  return c.json({
    message: sent ? "Verification code sent to email." : "Verification code generated.",
    isNewUser: !existingUser,
    ...(isLocalHostRequest(c.req.url) ? { debugCode: code } : {}),
  });
});

authRouter.post("/verify-otp", async (c) => {
  const body = VerifyOtpSchema.parse(await c.req.json());
  const email = body.email.toLowerCase().trim();
  const code = body.code.trim();
  const db = c.get("db");

  const check = await verifyStoredOtp(c, email, code);
  if (!check.ok) {
    return c.json({ error: check.error, code: check.status === 429 ? "OTP_LOCKED" : "INVALID_OTP" }, (check.status || 401) as any);
  }

  let user = await db.getUserByEmail(email);
  if (!user) {
    let pending: PendingRegistration | null = null;
    if (c.env.KV) {
      const rawPending = await c.env.KV.get(`reg:${email}`);
      if (rawPending) {
        try {
          pending = JSON.parse(rawPending) as PendingRegistration;
        } catch {}
        await c.env.KV.delete(`reg:${email}`);
      }
    }

    user = await provisionUserAndMailbox(c, {
      email,
      displayName: pending?.displayName || body.displayName,
      preferredHandle: pending?.handle || body.username,
      passwordHash: pending?.passwordHash,
    });
  }

  if (user.status !== "active") {
    return c.json({ error: "Account suspended or revoked", code: "ACCOUNT_INACTIVE" }, 403);
  }

  return issueSessionResponse(c, user, "auth.login_otp");
});

authRouter.post("/reset-password", async (c) => {
  const body = ResetPasswordSchema.parse(await c.req.json());
  const email = body.email.toLowerCase().trim();

  const strength = validatePasswordStrength(body.newPassword);
  if (!strength.valid) {
    return c.json({ error: strength.reason || "Password is too weak", code: "WEAK_PASSWORD" }, 400);
  }

  const check = await verifyStoredOtp(c, email, body.code.trim());
  if (!check.ok) {
    return c.json({ error: check.error, code: check.status === 429 ? "OTP_LOCKED" : "INVALID_OTP" }, (check.status || 401) as any);
  }

  const db = c.get("db");
  const user = await db.getUserByEmail(email);
  if (!user || user.status !== "active") {
    return c.json({ error: "Account not found or inactive", code: "NOT_FOUND" }, 404);
  }

  const prev = await getCredential(c.env.KV, user.email);
  const passwordHash = await hashPassword(body.newPassword);
  await putCredential(c.env.KV, user.email, {
    ...prev,
    passwordHash,
    failedLoginCount: 0,
    lockedUntil: undefined,
    updatedAt: new Date().toISOString(),
  });

  if (c.env.KV) {
    await c.env.KV.put(`revoked_before:${user.id}`, String(Date.now() - 10));
  }

  return issueSessionResponse(c, user, "auth.password_reset");
});

authRouter.post("/change-password", async (c) => {
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required", code: "UNAUTHORIZED" }, 401);

  const body = ChangePasswordSchema.parse(await c.req.json());
  const strength = validatePasswordStrength(body.newPassword);
  if (!strength.valid) {
    return c.json({ error: strength.reason || "Password is too weak", code: "WEAK_PASSWORD" }, 400);
  }

  const cred = await getCredential(c.env.KV, user.email);
  if (cred?.passwordHash) {
    if (!body.currentPassword || !(await verifyPassword(body.currentPassword, cred.passwordHash))) {
      return c.json({ error: "Current password is incorrect", code: "INVALID_PASSWORD" }, 401);
    }
  }

  const passwordHash = await hashPassword(body.newPassword);
  await putCredential(c.env.KV, user.email, {
    ...cred,
    passwordHash,
    failedLoginCount: 0,
    lockedUntil: undefined,
    updatedAt: new Date().toISOString(),
  });

  if (c.env.KV) {
    await c.env.KV.put(`revoked_before:${user.id}`, String(Date.now() - 10));
  }

  const db = c.get("db");
  const row = await db.getUserById(user.id);
  if (!row) return c.json({ error: "User not found", code: "NOT_FOUND" }, 404);

  return issueSessionResponse(c, row, "auth.password_changed");
});

authRouter.post("/toggle-2fa", async (c) => {
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required", code: "UNAUTHORIZED" }, 401);

  const body = Toggle2faSchema.parse(await c.req.json());
  const cred = await getCredential(c.env.KV, user.email);
  if (body.enabled && !cred?.passwordHash) {
    return c.json({ error: "Set a password first before enabling 2-step verification.", code: "PASSWORD_REQUIRED" }, 400);
  }

  await putCredential(c.env.KV, user.email, {
    ...cred,
    twoFactorEnabled: body.enabled,
    updatedAt: new Date().toISOString(),
  });

  const db = c.get("db");
  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: user.id,
    action: body.enabled ? "auth.2fa_enabled" : "auth.2fa_disabled",
    resource_type: "user",
    resource_id: user.id,
    details_json: "{}",
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: new Date().toISOString(),
  });

  return c.json({ twoFactorEnabled: body.enabled });
});

authRouter.post("/logout-all", async (c) => {
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required", code: "UNAUTHORIZED" }, 401);

  if (c.env.KV) {
    await c.env.KV.put(`revoked_before:${user.id}`, String(Date.now() + 1000));
  }
  const db = c.get("db");
  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: user.id,
    action: "auth.logout_all",
    resource_type: "user",
    resource_id: user.id,
    details_json: "{}",
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: new Date().toISOString(),
  });

  c.header("Cache-Control", "no-store");
  c.header("Set-Cookie", "adhi_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
  return c.json({ ok: true });
});

authRouter.post("/logout", (c) => {
  c.header("Cache-Control", "no-store");
  c.header("Set-Cookie", "adhi_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
  return c.json({ ok: true });
});

authRouter.get("/me", async (c) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Not authenticated", code: "UNAUTHORIZED" }, 401);
  }
  const cred = await getCredential(c.env.KV, user.email);
  return c.json({
    user,
    security: {
      hasPassword: Boolean(cred?.passwordHash),
      twoFactorEnabled: Boolean(cred?.twoFactorEnabled),
    },
  });
});
