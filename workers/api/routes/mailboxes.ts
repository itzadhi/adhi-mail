// Mailbox Management API Routes
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";

export const mailboxesRouter = new Hono<ApiContext>();

const CreateMailboxSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(80),
  description: z.string().max(200).optional(),
  settings: z.record(z.any()).optional(),
});

const UpdateMailboxSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  description: z.string().max(200).optional(),
  settings: z.record(z.any()).optional(),
});

mailboxesRouter.get("/", requirePermission("mailboxes:read"), async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const allMailboxes = await db.listMailboxes();

  // Filter based on user assignment if Member or Viewer
  const filtered = (user.role === "owner" || user.role === "admin")
    ? allMailboxes
    : allMailboxes.filter((m) => user.assignedMailboxes?.has(m.id) || user.assignedMailboxes?.has(m.email));

  return c.json({
    mailboxes: filtered.map((m) => ({
      id: m.id,
      email: m.email,
      name: m.name,
      description: m.description,
      isDefault: Boolean(m.is_default),
      settings: JSON.parse(m.settings_json || "{}"),
      createdAt: m.created_at,
    })),
  });
});

mailboxesRouter.post("/", requirePermission("mailboxes:create"), async (c) => {
  const body = CreateMailboxSchema.parse(await c.req.json());
  const db = c.get("db");
  const currentUser = c.get("user");
  const email = body.email.toLowerCase().trim();

  const existing = await db.getMailboxById(email);
  if (existing) {
    return c.json({ error: "Mailbox already exists", code: "CONFLICT" }, 409);
  }

  const now = new Date().toISOString();
  const mailboxId = email;

  await db.createMailbox({
    id: mailboxId,
    email,
    name: body.name,
    description: body.description || null,
    is_default: 0,
    settings_json: JSON.stringify(body.settings || {}),
    created_at: now,
    updated_at: now,
  });

  // Seed default folders
  const folders = ["inbox", "sent", "drafts", "trash", "spam", "archive"];
  for (const slug of folders) {
    await db.createFolder({
      id: `fld_${slug}_${mailboxId}`,
      mailbox_id: mailboxId,
      name: slug.charAt(0).toUpperCase() + slug.slice(1),
      slug,
      is_system: 1,
      created_at: now,
    });
  }

  // Grant creator admin membership on the mailbox
  await c.env.DB.prepare(
    `INSERT INTO mailbox_members (id, mailbox_id, user_id, permission, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(mailbox_id, user_id) DO NOTHING`
  )
    .bind(crypto.randomUUID(), mailboxId, currentUser.id, "admin", now)
    .run();

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: currentUser.id,
    action: "mailbox.created",
    resource_type: "mailbox",
    resource_id: mailboxId,
    details_json: JSON.stringify({ email, name: body.name }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: now,
  });

  return c.json({
    id: mailboxId,
    email,
    name: body.name,
    description: body.description || null,
    createdAt: now,
  }, 201);
});

// --- Mailbox Folders API Routes ---

mailboxesRouter.get("/:mailboxId/folders", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const folders = await db.getFolders(mailboxId);

  const res = await Promise.all(
    folders.map(async (f) => {
      const countRes = (await c.env.DB.prepare(
        "SELECT COUNT(*) as unreadCount FROM messages WHERE mailbox_id = ?1 AND folder_id = ?2 AND read = 0"
      )
        .bind(mailboxId, f.id)
        .first()) as any;

      return {
        id: f.id,
        name: f.name,
        slug: f.slug,
        is_system: Boolean(f.is_system),
        unreadCount: countRes?.unreadCount ?? 0,
      };
    })
  );

  return c.json(res);
});

mailboxesRouter.post("/:mailboxId/folders", requirePermission("mailboxes:manage", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const body = (await c.req.json()) as { name: string };
  const name = body.name.trim();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const folderId = `fld_${slug}_${crypto.randomUUID().slice(0, 8)}`;

  await db.createFolder({
    id: folderId,
    mailbox_id: mailboxId,
    name,
    slug,
    is_system: 0,
    created_at: new Date().toISOString(),
  });

  return c.json({ id: folderId, name, slug, unreadCount: 0 });
});

mailboxesRouter.put("/:mailboxId/folders/:folderId", requirePermission("mailboxes:manage", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const folderId = c.req.param("folderId")!;
  const body = (await c.req.json()) as { name: string };
  const name = body.name.trim();
  await c.env.DB.prepare("UPDATE folders SET name = ?1 WHERE id = ?2").bind(name, folderId).run();
  return c.json({ id: folderId, name });
});

mailboxesRouter.delete("/:mailboxId/folders/:folderId", requirePermission("mailboxes:delete_item", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const folderId = c.req.param("folderId")!;
  await c.env.DB.prepare("DELETE FROM folders WHERE id = ?1 AND is_system = 0").bind(folderId).run();
  return c.json({ ok: true });
});

mailboxesRouter.get("/:id", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("id")! })), async (c) => {
  const db = c.get("db");
  const mailbox = await db.getMailboxById(c.req.param("id")!);
  if (!mailbox) return c.json({ error: "Mailbox not found", code: "NOT_FOUND" }, 404);

  return c.json({
    id: mailbox.id,
    email: mailbox.email,
    name: mailbox.name,
    description: mailbox.description,
    isDefault: Boolean(mailbox.is_default),
    settings: JSON.parse(mailbox.settings_json || "{}"),
    createdAt: mailbox.created_at,
  });
});

mailboxesRouter.put("/:id", requirePermission("mailboxes:manage", (c) => ({ type: "mailbox", mailboxId: c.req.param("id")! })), async (c) => {
  const db = c.get("db");
  const id = c.req.param("id")!;
  const body = UpdateMailboxSchema.parse(await c.req.json());
  const mailbox = await db.getMailboxById(id);
  if (!mailbox) return c.json({ error: "Mailbox not found", code: "NOT_FOUND" }, 404);

  const updatedSettings = { ...JSON.parse(mailbox.settings_json || "{}"), ...(body.settings || {}) };
  const updatedName = body.name ?? mailbox.name;
  const updatedDesc = body.description ?? mailbox.description;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    "UPDATE mailboxes SET name = ?1, description = ?2, settings_json = ?3, updated_at = ?4 WHERE id = ?5"
  )
    .bind(updatedName, updatedDesc, JSON.stringify(updatedSettings), now, id)
    .run();

  return c.json({
    id: mailbox.id,
    email: mailbox.email,
    name: updatedName,
    description: updatedDesc,
    settings: updatedSettings,
    updatedAt: now,
  });
});

mailboxesRouter.delete("/:id", requirePermission("mailboxes:delete", (c) => ({ type: "mailbox", mailboxId: c.req.param("id")! })), async (c) => {
  const db = c.get("db");
  const id = c.req.param("id")!;
  const mailbox = await db.getMailboxById(id);
  if (!mailbox) return c.json({ error: "Mailbox not found", code: "NOT_FOUND" }, 404);

  if (mailbox.is_default) {
    return c.json({ error: "Cannot delete the default primary mailbox", code: "FORBIDDEN" }, 403);
  }

  await db.deleteMailbox(id);

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: c.get("user").id,
    action: "mailbox.deleted",
    resource_type: "mailbox",
    resource_id: id,
    details_json: JSON.stringify({ email: mailbox.email }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: new Date().toISOString(),
  });

  return c.body(null, 204);
});
