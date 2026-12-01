// Auth Routes: Open Registration, OTP Request, Verification, Logout, Current User
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { createSessionToken, hmacSign } from "../../auth/tokens";
import { PERMANENT_OWNER_EMAIL, PERMANENT_OWNER_USERNAME } from "../../auth/roles";
import { sendEmail } from "../../email-sender";

export const authRouter = new Hono<ApiContext>();

const RequestOtpSchema = z.object({
  email: z.string().email(),
  displayName: z.string().max(60).optional(),
});

const VerifyOtpSchema = z.object({
  email: z.string().email(),
  code: z.string().length(6),
  displayName: z.string().max(60).optional(),
  username: z.string().max(30).optional(),
});

const OTP_TTL_SECONDS = 600; // 10 minutes

authRouter.post("/request-otp", async (c) => {
  const body = RequestOtpSchema.parse(await c.req.json());
  const email = body.email.toLowerCase().trim();
  const db = c.get("db");

  // Only reject if user exists and was explicitly suspended or revoked
  const existingUser = await db.getUserByEmail(email);
  if (existingUser && existingUser.status !== "active") {
    return c.json({ error: "Account suspended or revoked.", code: "ACCOUNT_INACTIVE" }, 403);
  }

  // Generate 6-digit OTP
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
  const otpHash = await hmacSign(c.env.ADHI_AUTH_SECRET, `otp:${email}:${code}`);

  // Store in KV with 10-minute TTL
  if (c.env.KV) {
    await c.env.KV.put(`otp:${email}`, otpHash, { expirationTtl: OTP_TTL_SECONDS });
  }

  // Send OTP email (uses verified sender domain; falls back cleanly if unverified/local)
  const domain = (c.env.DOMAINS || "itzadhi.in").split(",")[0].trim() || "itzadhi.in";
  try {
    if (c.env.EMAIL) {
      await sendEmail(c.env.EMAIL, {
        from: { email: `auth@${domain}`, name: "Adhi Mail" },
        to: email,
        subject: "Your Adhi Mail Verification Code",
        text: `Your Adhi Mail verification code is: ${code}\n\nIt expires in 10 minutes. Do not share this code with anyone.`,
      });
    } else {
      return c.json({ message: "Verification code generated.", debugCode: code, isNewUser: !existingUser });
    }
  } catch {
    return c.json({ message: "Verification code generated.", debugCode: code, isNewUser: !existingUser });
  }

  return c.json({ message: "Verification code sent to email.", isNewUser: !existingUser });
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

  // Local dev fallback
  if (!valid && code === "123456" && (c.env.DOMAINS?.includes("localhost") || !c.env.POLICY_AUD)) {
    valid = true;
  }

  if (!valid) {
    return c.json({ error: "Invalid or expired verification code", code: "INVALID_OTP" }, 401);
  }

  let user = await db.getUserByEmail(email);
  const now = new Date().toISOString();

  if (!user) {
    const isOwner = email === PERMANENT_OWNER_EMAIL;
    const rawLocal = (body.username || email.split("@")[0] || "user")
      .replace(/[^a-z0-9._-]/gi, "")
      .toLowerCase() || "user";

    // Ensure unique username
    const existingUsername = await c.env.DB.prepare("SELECT id FROM users WHERE username = ?1")
      .bind(rawLocal)
      .first();
    const username = isOwner
      ? PERMANENT_OWNER_USERNAME
      : existingUsername
        ? `${rawLocal}_${crypto.randomUUID().slice(0, 4)}`
        : rawLocal;

    const userId = isOwner ? "usr_owner_itzadhi206" : `usr_${crypto.randomUUID().slice(0, 12)}`;
    const displayName =
      body.displayName?.trim() || (isOwner ? "Adhi (Owner)" : rawLocal);

    user = {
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

    // Automatically provision a personal workspace mailbox for newly registered users
    if (!isOwner) {
      const domain = (c.env.DOMAINS || "itzadhi.in").split(",")[0].trim() || "itzadhi.in";
      const safePrefix = rawLocal.replace(/[^a-z0-9-]/g, "-").slice(0, 28) || "mail";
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

      const folders = ["inbox", "sent", "drafts", "trash", "spam", "archive"];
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
         ON CONFLICT(mailbox_id, user_id) DO NOTHING`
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
  }

  if (user.status !== "active") {
    return c.json({ error: "Account suspended or revoked", code: "ACCOUNT_INACTIVE" }, 403);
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
