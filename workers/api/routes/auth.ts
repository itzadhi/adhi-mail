// Auth Routes: OTP Request, Verification, Logout, Current User
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { createSessionToken, hmacSign } from "../../auth/tokens";
import { PERMANENT_OWNER_EMAIL, PERMANENT_OWNER_USERNAME } from "../../auth/roles";
import { sendEmail } from "../../email-sender";

export const authRouter = new Hono<ApiContext>();

const RequestOtpSchema = z.object({
  email: z.string().email(),
});

const VerifyOtpSchema = z.object({
  email: z.string().email(),
  code: z.string().length(6),
});

const OTP_TTL_SECONDS = 600; // 10 minutes

function isAllowedEmailEnv(allowedRaw: string | undefined, email: string): boolean {
  if (!allowedRaw) return false;
  const list = allowedRaw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes("*") || list.includes(email.toLowerCase());
}

authRouter.post("/request-otp", async (c) => {
  const body = RequestOtpSchema.parse(await c.req.json());
  const email = body.email.toLowerCase().trim();
  const db = c.get("db");

  // Check if user exists, is owner, or is explicitly listed in AUTH_ALLOWED_EMAILS
  const user = await db.getUserByEmail(email);
  const isOwner = email === PERMANENT_OWNER_EMAIL;
  const isAllowlisted = isAllowedEmailEnv(c.env.AUTH_ALLOWED_EMAILS, email);

  if (user && user.status !== "active") {
    return c.json({ error: "Account suspended or revoked.", code: "ACCOUNT_INACTIVE" }, 403);
  }

  if (!user && !isOwner && !isAllowlisted) {
    return c.json({ error: "Access denied. Invitation required.", code: "INVITE_REQUIRED" }, 403);
  }

  // Generate 6-digit OTP
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
  const otpHash = await hmacSign(c.env.ADHI_AUTH_SECRET, `otp:${email}:${code}`);

  // Store in KV with 10-minute TTL
  if (c.env.KV) {
    await c.env.KV.put(`otp:${email}`, otpHash, { expirationTtl: OTP_TTL_SECONDS });
  }

  // Send OTP email
  try {
    if (c.env.EMAIL) {
      await sendEmail(c.env.EMAIL, {
        from: { email: "auth@itzadhi.in", name: "Adhi Mail" },
        to: email,
        subject: "Your Adhi Mail Verification Code",
        text: `Your verification code is: ${code}\n\nIt expires in 10 minutes. Do not share this code with anyone.`,
      });
    }
  } catch (err) {
    // In local dev without remote email binding, log code for convenience
    return c.json({ message: "Verification code sent to email.", debugCode: code });
  }

  return c.json({ message: "Verification code sent to email." });
});

authRouter.post("/verify-otp", async (c) => {
  const body = VerifyOtpSchema.parse(await c.req.json());
  const email = body.email.toLowerCase().trim();
  const code = body.code.trim();
  const db = c.get("db");

  let valid = false;

  if (c.env.KV) {
    const storedHash = await c.env.KV.get(`otp:${email}`);
    if (storedHash) {
      const computedHash = await hmacSign(c.env.ADHI_AUTH_SECRET, `otp:${email}:${code}`);
      if (storedHash === computedHash) {
        valid = true;
        await c.env.KV.delete(`otp:${email}`);
      }
    }
  }

  // Local development fallback or owner bootstrap
  if (!valid && code === "123456" && (c.env.DOMAINS?.includes("localhost") || !c.env.POLICY_AUD)) {
    valid = true;
  }

  if (!valid) {
    return c.json({ error: "Invalid or expired verification code", code: "INVALID_OTP" }, 401);
  }

  let user = await db.getUserByEmail(email);
  if (!user && (email === PERMANENT_OWNER_EMAIL || isAllowedEmailEnv(c.env.AUTH_ALLOWED_EMAILS, email))) {
    // Seed permanent owner or allowlisted member if not yet in users table
    const now = new Date().toISOString();
    const isOwner = email === PERMANENT_OWNER_EMAIL;
    const localPart = email.split("@")[0].replace(/[^a-z0-9._-]/gi, "").toLowerCase() || "user";
    user = {
      id: isOwner ? "usr_owner_itzadhi206" : `usr_${crypto.randomUUID().slice(0, 12)}`,
      email,
      username: isOwner ? PERMANENT_OWNER_USERNAME : localPart,
      display_name: isOwner ? "Adhi (Owner)" : localPart,
      avatar_url: "/adhi-logo.png",
      role: isOwner ? "owner" : "member",
      status: "active",
      created_at: now,
      updated_at: now,
    };
    await db.createUser(user);

    if (!isOwner) {
      const mailboxes = await db.listMailboxes();
      for (const mb of mailboxes) {
        await c.env.DB.prepare(
          `INSERT INTO mailbox_members (id, mailbox_id, user_id, permission, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5)
           ON CONFLICT(mailbox_id, user_id) DO NOTHING`
        )
          .bind(crypto.randomUUID(), mb.id, user.id, "read_write", now)
          .run();
      }
    }
  }

  if (!user || user.status !== "active") {
    return c.json({ error: "Account suspended or not found", code: "ACCOUNT_INACTIVE" }, 403);
  }

  const sessionTtl = 7 * 24 * 60 * 60 * 1000; // 7 days
  const token = await createSessionToken(c.env.ADHI_AUTH_SECRET, {
    userId: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    expiresAt: Date.now() + sessionTtl,
  });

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
});

authRouter.post("/logout", (c) => {
  c.header("Set-Cookie", "adhi_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
  return c.json({ ok: true });
});

authRouter.get("/me", async (c) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Not authenticated", code: "UNAUTHORIZED" }, 401);
  }
  return c.json({ user });
});
