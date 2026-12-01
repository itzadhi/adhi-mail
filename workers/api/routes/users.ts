// User, Invite & Mailbox Assignment Management API Routes
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";
import { createSessionToken, hashInviteToken, generateInviteToken } from "../../auth/tokens";

export const usersRouter = new Hono<ApiContext>();

const InviteUserSchema = z.object({
  email: z.string().email(),
  role: z.enum(["admin", "member", "viewer", "api_only"]),
});

const CreateUserDirectSchema = z.object({
  email: z.string().email(),
  username: z.string().min(2).max(30).regex(/^[a-z0-9._-]+$/i),
  displayName: z.string().min(1).max(60),
  role: z.enum(["admin", "member", "viewer", "api_only"]),
  mailboxIds: z.array(z.string()).optional(),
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

const AssignMailboxesSchema = z.object({
  assignments: z.array(
    z.object({
      mailboxId: z.string(),
      permission: z.enum(["admin", "read_write", "read_only", "deny"]),
    })
  ),
});

// List users with their assigned mailboxes
usersRouter.get("/", requirePermission("users:view"), async (c) => {
  const db = c.get("db");
  const users = await db.listUsers();

  const permsRes = await c.env.DB.prepare(
    "SELECT user_id, mailbox_id, permission FROM mailbox_members"
  ).all<{ user_id: string; mailbox_id: string; permission: string }>();

  const byUser = new Map<string, { mailboxId: string; permission: string }[]>();
  for (const row of permsRes.results || []) {
    const list = byUser.get(row.user_id) || [];
    list.push({ mailboxId: row.mailbox_id, permission: row.permission });
    byUser.set(row.user_id, list);
  }

  return c.json({
    users: users.map((u) => ({
      ...u,
      assignedMailboxes: byUser.get(u.id) || [],
    })),
  });
});

// Direct Add User (Owner / Admin)
usersRouter.post("/", requirePermission("users:manage"), async (c) => {
  const body = CreateUserDirectSchema.parse(await c.req.json());
  const currentUser = c.get("user");
  const db = c.get("db");
  const email = body.email.toLowerCase().trim();
  const username = body.username.toLowerCase().trim();

  if (body.role === "admin" && currentUser.role !== "owner") {
    return c.json({ error: "Only the Owner can create Admin users", code: "FORBIDDEN" }, 403);
  }

  const existing = await db.getUserByEmail(email);
  if (existing) {
    return c.json({ error: "A user with this email already exists", code: "CONFLICT" }, 409);
  }

  const now = new Date().toISOString();
  const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;

  await db.createUser({
    id: userId,
    email,
    username,
    display_name: body.displayName.trim(),
    avatar_url: "/adhi-logo.png",
    role: body.role,
    status: "active",
    created_at: now,
    updated_at: now,
  });

  // Assign requested mailboxes (or default all mailboxes if member/viewer and mailboxIds provided)
  const defaultPerm = body.role === "viewer" ? "read_only" : "read_write";
  for (const mailboxId of body.mailboxIds || []) {
    await c.env.DB.prepare(
      `INSERT INTO mailbox_members (id, mailbox_id, user_id, permission, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(mailbox_id, user_id) DO UPDATE SET permission = excluded.permission`
    )
      .bind(crypto.randomUUID(), mailboxId, userId, defaultPerm, now)
      .run();
  }

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: currentUser.id,
    action: "user.created",
    resource_type: "user",
    resource_id: userId,
    details_json: JSON.stringify({ email, role: body.role, mailboxIds: body.mailboxIds || [] }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: now,
  });

  return c.json({ id: userId, email, username, role: body.role, status: "active" }, 201);
});

// Invite Preview (Public)
usersRouter.get("/invite/preview", async (c) => {
  const token = c.req.query("token") || "";
  if (!token) {
    return c.json({ error: "Missing token", code: "BAD_REQUEST" }, 400);
  }
  const tokenHash = await hashInviteToken(c.env.ADHI_AUTH_SECRET, token);
  const invite = (await c.env.DB.prepare(
    "SELECT id, email, role, expires_at FROM invites WHERE token_hash = ?1 AND accepted_at IS NULL"
  )
    .bind(tokenHash)
    .first()) as { id: string; email: string; role: string; expires_at: string } | null;

  if (!invite || new Date(invite.expires_at).getTime() < Date.now()) {
    return c.json({ error: "Invalid or expired invite token", code: "INVALID_TOKEN" }, 400);
  }

  return c.json({ email: invite.email, role: invite.role, expiresAt: invite.expires_at });
});

usersRouter.post("/invite", requirePermission("users:manage"), async (c) => {
  const body = InviteUserSchema.parse(await c.req.json());
  const currentUser = c.get("user");
  const db = c.get("db");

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

  const origin = new URL(c.req.url).origin;
  return c.json({
    id: inviteId,
    email: body.email,
    role: body.role,
    expiresAt,
    token,
    inviteUrl: `${origin}/invite?token=${token}`,
  }, 201);
});

// Invite Accept (Public — also sets session cookie + grants initial mailbox access)
usersRouter.post("/invite/accept", async (c) => {
  const body = AcceptInviteSchema.parse(await c.req.json());
  const db = c.get("db");
  const tokenHash = await hashInviteToken(c.env.ADHI_AUTH_SECRET, body.token);

  const invite = (await c.env.DB.prepare(
    "SELECT * FROM invites WHERE token_hash = ?1 AND accepted_at IS NULL"
  )
    .bind(tokenHash)
    .first()) as { id: string; email: string; role: any; expires_at: string } | null;

  if (!invite || new Date(invite.expires_at).getTime() < Date.now()) {
    return c.json({ error: "Invalid or expired invite token", code: "INVALID_TOKEN" }, 400);
  }

  const now = new Date().toISOString();
  const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const username = body.username.toLowerCase().trim();

  await db.createUser({
    id: userId,
    email: invite.email,
    username,
    display_name: body.displayName.trim(),
    avatar_url: "/adhi-logo.png",
    role: invite.role,
    status: "active",
    created_at: now,
    updated_at: now,
  });

  // Grant access to existing mailboxes based on role if member/viewer
  if (invite.role === "member" || invite.role === "viewer") {
    const mailboxes = await db.listMailboxes();
    const perm = invite.role === "viewer" ? "read_only" : "read_write";
    for (const mb of mailboxes) {
      await c.env.DB.prepare(
        `INSERT INTO mailbox_members (id, mailbox_id, user_id, permission, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(mailbox_id, user_id) DO NOTHING`
      )
        .bind(crypto.randomUUID(), mb.id, userId, perm, now)
        .run();
    }
  }

  await c.env.DB.prepare("UPDATE invites SET accepted_at = ?1 WHERE id = ?2")
    .bind(now, invite.id)
    .run();

  const sessionTtl = 7 * 24 * 60 * 60 * 1000;
  const sessionToken = await createSessionToken(c.env.ADHI_AUTH_SECRET, {
    userId,
    email: invite.email,
    username,
    role: invite.role,
    expiresAt: Date.now() + sessionTtl,
  });
  c.header("Set-Cookie", `adhi_session=${sessionToken}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${sessionTtl / 1000}`);

  return c.json({ message: "Invite accepted successfully", userId });
});

usersRouter.put("/:id/mailboxes", requirePermission("users:manage"), async (c) => {
  const targetId = c.req.param("id")!;
  const body = AssignMailboxesSchema.parse(await c.req.json());
  const currentUser = c.get("user");
  const db = c.get("db");

  const targetUser = await db.getUserById(targetId);
  if (!targetUser) return c.json({ error: "User not found", code: "NOT_FOUND" }, 404);

  const now = new Date().toISOString();
  await c.env.DB.prepare("DELETE FROM mailbox_members WHERE user_id = ?1").bind(targetId).run();

  for (const item of body.assignments) {
    await c.env.DB.prepare(
      `INSERT INTO mailbox_members (id, mailbox_id, user_id, permission, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`
    )
      .bind(crypto.randomUUID(), item.mailboxId, targetId, item.permission, now)
      .run();
  }

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: currentUser.id,
    action: "user.mailboxes_updated",
    resource_type: "user",
    resource_id: targetId,
    details_json: JSON.stringify({ assignments: body.assignments }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: now,
  });

  return c.json({ ok: true });
});

usersRouter.patch("/:id/role", requirePermission("users:manage"), async (c) => {
  const targetId = c.req.param("id")!;
  const body = UpdateRoleSchema.parse(await c.req.json());
  const currentUser = c.get("user");
  const db = c.get("db");

  const targetUser = await db.getUserById(targetId);
  if (!targetUser) return c.json({ error: "User not found", code: "NOT_FOUND" }, 404);

  if (targetUser.role === "owner" || targetUser.username === "itz.adhi206") {
    return c.json({ error: "Permanent Owner cannot be demoted or modified", code: "FORBIDDEN" }, 403);
  }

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
