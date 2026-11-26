// User & Invite Management API Routes
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";
import { hashInviteToken, generateInviteToken } from "../../auth/tokens";

export const usersRouter = new Hono<ApiContext>();

const InviteUserSchema = z.object({
  email: z.string().email(),
  role: z.enum(["admin", "member", "viewer", "api_only"]),
});

const AcceptInviteSchema = z.object({
  token: z.string(),
  username: z.string().min(2).max(30),
  displayName: z.string().min(1).max(50),
});

const UpdateRoleSchema = z.object({
  role: z.enum(["admin", "member", "viewer", "api_only"]),
});

const UpdateStatusSchema = z.object({
  status: z.enum(["active", "suspended", "revoked"]),
});

usersRouter.get("/", requirePermission("users:view"), async (c) => {
  const db = c.get("db");
  const users = await db.listUsers();
  return c.json({ users });
});

usersRouter.post("/invite", requirePermission("users:manage"), async (c) => {
  const body = InviteUserSchema.parse(await c.req.json());
  const currentUser = c.get("user");
  const db = c.get("db");

  // Admin cannot invite other admins (Owner only)
  if (body.role === "admin" && currentUser.role !== "owner") {
    return c.json({ error: "Only the Owner can invite Admins", code: "FORBIDDEN" }, 403);
  }

  const token = generateInviteToken();
  const tokenHash = await hashInviteToken(c.env.ADHI_AUTH_SECRET, token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const inviteId = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO invites (id, email, role, token_hash, invited_by, expires_at, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
  )
    .bind(inviteId, body.email.toLowerCase(), body.role, tokenHash, currentUser.id, expiresAt, now.toISOString())
    .run();

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: currentUser.id,
    action: "user.invited",
    resource_type: "invite",
    resource_id: inviteId,
    details_json: JSON.stringify({ email: body.email, role: body.role }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: now.toISOString(),
  });

  return c.json({
    id: inviteId,
    email: body.email,
    role: body.role,
    expiresAt,
    token, // Token returned once to caller for distribution
    inviteUrl: `https://${c.env.DOMAINS?.split(",")[0] || "mail.itzadhi.in"}/invite?token=${token}`,
  }, 201);
});

usersRouter.post("/invite/accept", async (c) => {
  const body = AcceptInviteSchema.parse(await c.req.json());
  const db = c.get("db");
  const tokenHash = await hashInviteToken(c.env.ADHI_AUTH_SECRET, body.token);

  const invite = await c.env.DB.prepare(
    "SELECT * FROM invites WHERE token_hash = ?1 AND accepted_at IS NULL"
  )
    .bind(tokenHash)
    .first<{ id: string; email: string; role: any; expires_at: string }>();

  if (!invite || new Date(invite.expires_at).getTime() < Date.now()) {
    return c.json({ error: "Invalid or expired invite token", code: "INVALID_TOKEN" }, 400);
  }

  const now = new Date().toISOString();
  const userId = crypto.randomUUID();

  // Create user
  await db.createUser({
    id: userId,
    email: invite.email,
    username: body.username.toLowerCase(),
    display_name: body.displayName,
    avatar_url: "/adhi-logo.png",
    role: invite.role,
    status: "active",
    created_at: now,
    updated_at: now,
  });

  // Mark invite accepted
  await c.env.DB.prepare("UPDATE invites SET accepted_at = ?1 WHERE id = ?2")
    .bind(now, invite.id)
    .run();

  return c.json({ message: "Invite accepted successfully", userId });
});

usersRouter.patch("/:id/role", requirePermission("users:manage"), async (c) => {
  const targetId = c.req.param("id")!;
  const body = UpdateRoleSchema.parse(await c.req.json());
  const currentUser = c.get("user");
  const db = c.get("db");

  const targetUser = await db.getUserById(targetId);
  if (!targetUser) return c.json({ error: "User not found", code: "NOT_FOUND" }, 404);

  // Permanent owner cannot be demoted
  if (targetUser.role === "owner" || targetUser.username === "itz.adhi206") {
    return c.json({ error: "Permanent Owner cannot be demoted or modified", code: "FORBIDDEN" }, 403);
  }

  // Only owner can promote someone to Admin
  if (body.role === "admin" && currentUser.role !== "owner") {
    return c.json({ error: "Only the Owner can promote users to Admin", code: "FORBIDDEN" }, 403);
  }

  await db.updateUserRole(targetId, body.role);

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: currentUser.id,
    action: "user.role_changed",
    resource_type: "user",
    resource_id: targetId,
    details_json: JSON.stringify({ oldRole: targetUser.role, newRole: body.role }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: new Date().toISOString(),
  });

  return c.json({ ok: true, role: body.role });
});

usersRouter.patch("/:id/status", requirePermission("users:manage"), async (c) => {
  const targetId = c.req.param("id")!;
  const body = UpdateStatusSchema.parse(await c.req.json());
  const currentUser = c.get("user");
  const db = c.get("db");

  const targetUser = await db.getUserById(targetId);
  if (!targetUser) return c.json({ error: "User not found", code: "NOT_FOUND" }, 404);

  // Permanent owner cannot be suspended or revoked
  if (targetUser.role === "owner" || targetUser.username === "itz.adhi206") {
    return c.json({ error: "Permanent Owner cannot be suspended or revoked", code: "FORBIDDEN" }, 403);
  }

  await db.updateUserStatus(targetId, body.status);

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: currentUser.id,
    action: `user.${body.status}`,
    resource_type: "user",
    resource_id: targetId,
    details_json: JSON.stringify({ oldStatus: targetUser.status, newStatus: body.status }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: new Date().toISOString(),
  });

  return c.json({ ok: true, status: body.status });
});
