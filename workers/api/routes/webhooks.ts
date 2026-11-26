// Webhook Management API Routes
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";
import { sha256Hex } from "../../auth/tokens";

export const webhooksRouter = new Hono<ApiContext>();

const CreateWebhookSchema = z.object({
  name: z.string().min(1).max(80),
  url: z.string().url(),
  mailboxId: z.string().optional(),
  events: z.array(z.string()).default(["message.received"]),
});

webhooksRouter.get("/", requirePermission("webhooks:manage"), async (c) => {
  const res = await c.env.DB.prepare(
    "SELECT id, mailbox_id, name, url, events_json, is_active, created_at FROM webhooks ORDER BY created_at DESC"
  ).all<any>();

  return c.json({
    webhooks: (res.results || []).map((w) => ({
      id: w.id,
      mailboxId: w.mailbox_id,
      name: w.name,
      url: w.url,
      events: JSON.parse(w.events_json || "[]"),
      isActive: Boolean(w.is_active),
      createdAt: w.created_at,
    })),
  });
});

webhooksRouter.post("/", requirePermission("webhooks:manage"), async (c) => {
  const body = CreateWebhookSchema.parse(await c.req.json());
  const webhookId = crypto.randomUUID();
  const rawSecret = `whsec_${crypto.randomUUID().replace(/-/g, "")}${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const secretHash = await sha256Hex(rawSecret);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO webhooks (id, mailbox_id, name, url, secret_hash, events_json, is_active, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
  )
    .bind(
      webhookId,
      body.mailboxId || null,
      body.name,
      body.url,
      secretHash,
      JSON.stringify(body.events),
      1,
      now,
      now
    )
    .run();

  const db = c.get("db");
  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: c.get("user").id,
    action: "webhook.created",
    resource_type: "webhook",
    resource_id: webhookId,
    details_json: JSON.stringify({ name: body.name, url: body.url }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: now,
  });

  return c.json({
    id: webhookId,
    name: body.name,
    url: body.url,
    events: body.events,
    secret: rawSecret, // Returned once!
    warning: "Copy this signing secret now. It will not be shown again.",
    createdAt: now,
  }, 201);
});

webhooksRouter.delete("/:id", requirePermission("webhooks:manage"), async (c) => {
  const id = c.req.param("id")!;
  await c.env.DB.prepare("DELETE FROM webhooks WHERE id = ?1").bind(id).run();

  const db = c.get("db");
  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: c.get("user").id,
    action: "webhook.deleted",
    resource_type: "webhook",
    resource_id: id,
    details_json: "{}",
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: new Date().toISOString(),
  });

  return c.body(null, 204);
});

webhooksRouter.get("/:id/deliveries", requirePermission("webhooks:manage"), async (c) => {
  const webhookId = c.req.param("id");
  const res = await c.env.DB.prepare(
    "SELECT * FROM webhook_deliveries WHERE webhook_id = ?1 ORDER BY created_at DESC LIMIT 50"
  )
    .bind(webhookId)
    .all<any>();

  return c.json({
    deliveries: (res.results || []).map((d) => ({
      id: d.id,
      webhookId: d.webhook_id,
      eventType: d.event_type,
      responseStatus: d.response_status,
      attempt: d.attempt,
      status: d.status,
      createdAt: d.created_at,
    })),
  });
});
