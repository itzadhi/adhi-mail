// Threads API Routes
import { Hono } from "hono";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";

export const threadsRouter = new Hono<ApiContext>();

threadsRouter.get("/:mailboxId/threads", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const limit = Math.min(parseInt(c.req.query("limit") || "50", 10), 100);
  const offset = parseInt(c.req.query("offset") || "0", 10);

  const threads = await db.listThreads(mailboxId, limit, offset);

  return c.json({
    threads: threads.map((t) => ({
      id: t.id,
      mailboxId: t.mailbox_id,
      subject: t.subject,
      snippet: t.snippet,
      lastMessageAt: t.last_message_at,
      messageCount: t.message_count,
      isRead: Boolean(t.is_read),
      isStarred: Boolean(t.is_starred),
      isArchived: Boolean(t.is_archived),
      labels: JSON.parse(t.labels_json || "[]"),
    })),
    limit,
    offset,
  });
});

threadsRouter.get("/:mailboxId/threads/:threadId", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const thread = await db.getThreadById(c.req.param("threadId")!);
  if (!thread || thread.mailbox_id !== c.req.param("mailboxId")) {
    return c.json({ error: "Thread not found", code: "NOT_FOUND" }, 404);
  }

  // Get all messages in thread
  const res = await c.env.DB.prepare(
    "SELECT * FROM messages WHERE thread_id = ?1 ORDER BY date ASC"
  )
    .bind(thread.id)
    .all<any>();

  const mappedMessages = (res.results || []).map((m: any) => ({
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
    date: m.date,
    read: Boolean(m.read),
    starred: Boolean(m.starred),
    archived: Boolean(m.archived),
  }));

  return c.json({
    thread: {
      id: thread.id,
      subject: thread.subject,
      snippet: thread.snippet,
      lastMessageAt: thread.last_message_at,
      messageCount: thread.message_count,
      isRead: Boolean(thread.is_read),
      isStarred: Boolean(thread.is_starred),
      isArchived: Boolean(thread.is_archived),
      labels: JSON.parse(thread.labels_json || "[]"),
    },
    messages: mappedMessages,
    emails: mappedMessages,
  });
});

threadsRouter.post("/:mailboxId/threads/:threadId/read", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId") })), async (c) => {
  const threadId = c.req.param("threadId");
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE threads SET is_read = 1 WHERE id = ?1").bind(threadId),
    c.env.DB.prepare("UPDATE messages SET read = 1 WHERE thread_id = ?1").bind(threadId),
  ]);
  return c.json({ ok: true, status: "marked_read" });
});

threadsRouter.post("/:mailboxId/threads/:threadId/archive", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId") })), async (c) => {
  const threadId = c.req.param("threadId");
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE threads SET is_archived = 1 WHERE id = ?1").bind(threadId),
    c.env.DB.prepare("UPDATE messages SET archived = 1 WHERE thread_id = ?1").bind(threadId),
  ]);
  return c.json({ ok: true, status: "archived" });
});
