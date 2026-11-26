// Audit Log Inspection API Routes
import { Hono } from "hono";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";

export const auditRouter = new Hono<ApiContext>();

auditRouter.get("/", requirePermission("audit:view"), async (c) => {
  const db = c.get("db");
  const limit = Math.min(parseInt(c.req.query("limit") || "100", 10), 200);
  const offset = parseInt(c.req.query("offset") || "0", 10);

  const logs = await db.listAuditLogs(limit, offset);

  return c.json({
    logs: logs.map((l) => ({
      id: l.id,
      userId: l.user_id,
      action: l.action,
      resourceType: l.resource_type,
      resourceId: l.resource_id,
      details: JSON.parse(l.details_json || "{}"),
      ipAddress: l.ip_address,
      requestId: l.request_id,
      createdAt: l.created_at,
    })),
    limit,
    offset,
  });
});
