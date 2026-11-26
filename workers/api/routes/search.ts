// Full-Text Search API Routes using SQLite FTS5
import { Hono } from "hono";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";

export const searchRouter = new Hono<ApiContext>();

searchRouter.get("/:mailboxId/search", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const query = c.req.query("q") || c.req.query("query") || "";
  const limit = Math.min(parseInt(c.req.query("limit") || "50", 10), 100);

  if (!query.trim()) {
    return c.json({ query, results: [], total: 0 });
  }

  const results = await db.searchMessages(mailboxId, query, limit);

  return c.json({
    query,
    total: results.length,
    results: results.map((m) => ({
      id: m.id,
      threadId: m.thread_id,
      sender: m.sender,
      senderName: m.sender_name,
      recipient: m.recipient,
      subject: m.subject,
      snippet: m.snippet,
      devType: m.dev_notification_type,
      date: m.date,
      read: Boolean(m.read),
      starred: Boolean(m.starred),
    })),
  });
});
