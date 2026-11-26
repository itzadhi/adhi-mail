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

  const mapped = results.map((m) => ({
    id: m.id,
    mailbox_id: m.mailbox_id,
    mailboxId: m.mailbox_id,
    thread_id: m.thread_id,
    threadId: m.thread_id,
    folder_id: m.folder_id,
    folderId: m.folder_id,
    sender: m.sender,
    senderName: m.sender_name,
    recipient: m.recipient,
    subject: m.subject,
    snippet: m.snippet,
    body: m.body_html || m.body_text || "",
    bodyText: m.body_text,
    bodyHtml: m.body_html,
    devType: m.dev_notification_type,
    date: m.date,
    read: Boolean(m.read),
    starred: Boolean(m.starred),
    archived: Boolean(m.archived),
  }));

  return c.json({
    query,
    total: mapped.length,
    totalCount: mapped.length,
    results: mapped,
    emails: mapped,
  });
});
