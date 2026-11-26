// Rules Engine API Routes
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";

export const rulesRouter = new Hono<ApiContext>();

const RuleConditionSchema = z.object({
  field: z.enum(["sender", "recipient", "subject", "body", "header"]),
  headerName: z.string().optional(),
  operator: z.enum(["contains", "equals", "starts_with", "ends_with", "regex"]),
  value: z.string(),
});

const RuleActionSchema = z.object({
  type: z.enum(["label", "archive", "forward", "webhook", "auto_reply", "mark_read", "mark_starred"]),
  target: z.string().optional(),
  forwardTo: z.string().email().optional(),
  webhookUrl: z.string().url().optional(),
  replyBody: z.string().optional(),
  label: z.string().optional(),
});

const CreateRuleSchema = z.object({
  name: z.string().min(1).max(80),
  priority: z.number().int().default(0),
  conditions: z.array(RuleConditionSchema).min(1),
  actions: z.array(RuleActionSchema).min(1),
});

rulesRouter.get("/:mailboxId/rules", requirePermission("rules:manage", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId") })), async (c) => {
  const mailboxId = c.req.param("mailboxId");
  const res = await c.env.DB.prepare(
    "SELECT * FROM rules WHERE mailbox_id = ?1 ORDER BY priority ASC, created_at DESC"
  )
    .bind(mailboxId)
    .all<any>();

  return c.json({
    rules: (res.results || []).map((r) => ({
      id: r.id,
      mailboxId: r.mailbox_id,
      name: r.name,
      priority: r.priority,
      isActive: Boolean(r.is_active),
      conditions: JSON.parse(r.conditions_json || "[]"),
      actions: JSON.parse(r.actions_json || "[]"),
      createdAt: r.created_at,
    })),
  });
});

rulesRouter.post("/:mailboxId/rules", requirePermission("rules:manage", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId") })), async (c) => {
  const mailboxId = c.req.param("mailboxId");
  const body = CreateRuleSchema.parse(await c.req.json());
  const ruleId = crypto.randomUUID();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO rules (id, mailbox_id, name, priority, is_active, conditions_json, actions_json, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
  )
    .bind(
      ruleId,
      mailboxId,
      body.name,
      body.priority,
      1,
      JSON.stringify(body.conditions),
      JSON.stringify(body.actions),
      now,
      now
    )
    .run();

  return c.json({
    id: ruleId,
    mailboxId,
    name: body.name,
    priority: body.priority,
    isActive: true,
    conditions: body.conditions,
    actions: body.actions,
    createdAt: now,
  }, 201);
});

rulesRouter.delete("/:mailboxId/rules/:ruleId", requirePermission("rules:manage", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId") })), async (c) => {
  const ruleId = c.req.param("ruleId");
  await c.env.DB.prepare("DELETE FROM rules WHERE id = ?1").bind(ruleId).run();
  return c.body(null, 204);
});
