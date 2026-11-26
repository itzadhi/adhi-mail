// Project Aliases API Routes (project-x@domain with rules and auto-expiry)
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";

export const aliasesRouter = new Hono<ApiContext>();

const CreateAliasSchema = z.object({
  prefix: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/i, "Prefix must be alphanumeric and dashes only"),
  domain: z.string().optional(),
  name: z.string().min(1).max(80),
  description: z.string().max(200).optional(),
  expiresAt: z.string().datetime().optional(),
  settings: z.record(z.any()).optional(),
});

aliasesRouter.get("/:mailboxId/aliases", requirePermission("aliases:manage", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const aliases = await db.listAliases(mailboxId);

  return c.json({
    aliases: aliases.map((a) => ({
      id: a.id,
      mailboxId: a.mailbox_id,
      aliasEmail: a.alias_email,
      name: a.name,
      description: a.description,
      expiresAt: a.expires_at,
      isActive: Boolean(a.is_active),
      settings: JSON.parse(a.settings_json || "{}"),
      createdAt: a.created_at,
    })),
  });
});

aliasesRouter.post("/:mailboxId/aliases", requirePermission("aliases:manage", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const body = CreateAliasSchema.parse(await c.req.json());

  const mailbox = await db.getMailboxById(mailboxId);
  if (!mailbox) return c.json({ error: "Mailbox not found", code: "NOT_FOUND" }, 404);

  const domains = (c.env.DOMAINS || "itzadhi.in").split(",").map((d) => d.trim().toLowerCase());
  const chosenDomain = body.domain?.toLowerCase() || domains[0];
  if (!domains.includes(chosenDomain)) {
    return c.json({ error: `Domain '${chosenDomain}' is not configured for email routing`, code: "BAD_REQUEST" }, 400);
  }

  const aliasEmail = `${body.prefix.toLowerCase()}@${chosenDomain}`;
  const existing = await db.getAliasByEmail(aliasEmail);
  if (existing) {
    return c.json({ error: `Alias '${aliasEmail}' is already registered`, code: "CONFLICT" }, 409);
  }

  const aliasId = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.createAlias({
    id: aliasId,
    mailbox_id: mailbox.id,
    alias_email: aliasEmail,
    name: body.name,
    description: body.description || null,
    expires_at: body.expiresAt || null,
    is_active: 1,
    settings_json: JSON.stringify(body.settings || {}),
    created_at: now,
    updated_at: now,
  });

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: c.get("user").id,
    action: "alias.created",
    resource_type: "alias",
    resource_id: aliasId,
    details_json: JSON.stringify({ aliasEmail, mailboxId: mailbox.id }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: now,
  });

  return c.json({
    id: aliasId,
    mailboxId: mailbox.id,
    aliasEmail,
    name: body.name,
    description: body.description || null,
    expiresAt: body.expiresAt || null,
    isActive: true,
    createdAt: now,
  }, 201);
});

aliasesRouter.delete("/:mailboxId/aliases/:aliasId", requirePermission("aliases:manage", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const aliasId = c.req.param("aliasId")!;

  await c.env.DB.prepare("DELETE FROM aliases WHERE id = ?1").bind(aliasId).run();

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: c.get("user").id,
    action: "alias.deleted",
    resource_type: "alias",
    resource_id: aliasId,
    details_json: "{}",
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: new Date().toISOString(),
  });

  return c.body(null, 204);
});
