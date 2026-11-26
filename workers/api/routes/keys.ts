// Scoped API Key Management API Routes
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";
import { generateApiKey, hashApiKey } from "../../auth/tokens";

export const keysRouter = new Hono<ApiContext>();

const CreateKeySchema = z.object({
  name: z.string().min(1).max(80),
  scopes: z.array(z.string()).default(["mailboxes:read", "mailboxes:send"]),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

keysRouter.get("/", requirePermission("api_keys:manage_own"), async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const isElevated = user.role === "owner" || user.role === "admin";
  const keys = await db.listApiKeys(isElevated ? undefined : user.id);

  return c.json({
    keys: keys.map((k) => ({
      id: k.id,
      userId: k.user_id,
      name: k.name,
      prefix: k.key_prefix,
      scopes: JSON.parse(k.scopes_json || "[]"),
      expiresAt: k.expires_at,
      lastUsedAt: k.last_used_at,
      createdAt: k.created_at,
    })),
  });
});

keysRouter.post("/", requirePermission("api_keys:manage_own"), async (c) => {
  const body = CreateKeySchema.parse(await c.req.json());
  const user = c.get("user");
  const db = c.get("db");

  const { key, prefix, id } = generateApiKey(user.role === "owner" ? "adhi_live" : "adhi_user");
  const keyHash = await hashApiKey(c.env.ADHI_AUTH_SECRET, key);
  const now = new Date();
  const expiresAt = body.expiresInDays
    ? new Date(now.getTime() + body.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
    : null;

  await db.createApiKey({
    id,
    user_id: user.id,
    name: body.name,
    key_prefix: prefix,
    key_hash: keyHash,
    scopes_json: JSON.stringify(body.scopes),
    expires_at: expiresAt,
    last_used_at: null,
    last_used_ip: null,
    created_at: now.toISOString(),
  });

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: user.id,
    action: "api_key.created",
    resource_type: "api_key",
    resource_id: id,
    details_json: JSON.stringify({ name: body.name, prefix, scopes: body.scopes }),
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: now.toISOString(),
  });

  return c.json({
    id,
    name: body.name,
    prefix,
    key, // Returned ONCE to client
    scopes: body.scopes,
    expiresAt,
    warning: "Copy this API key now. It will never be shown again.",
    createdAt: now.toISOString(),
  }, 201);
});

keysRouter.delete("/:id", requirePermission("api_keys:manage_own"), async (c) => {
  const id = c.req.param("id")!;
  const user = c.get("user");
  const db = c.get("db");
  const isElevated = user.role === "owner" || user.role === "admin";

  const deleted = await db.deleteApiKey(id, isElevated ? undefined : user.id);
  if (!deleted) return c.json({ error: "API key not found", code: "NOT_FOUND" }, 404);

  await db.recordAudit({
    id: crypto.randomUUID(),
    user_id: user.id,
    action: "api_key.revoked",
    resource_type: "api_key",
    resource_id: id,
    details_json: "{}",
    ip_address: c.req.header("cf-connecting-ip") || null,
    user_agent: c.req.header("user-agent") || null,
    request_id: c.get("requestId"),
    created_at: new Date().toISOString(),
  });

  return c.body(null, 204);
});
