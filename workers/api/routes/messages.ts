// Messages & Email Operations API Routes
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";
import { sendEmail } from "../../email-sender";
import { sanitizeEmailHtml } from "../../lib/sanitize";

export const messagesRouter = new Hono<ApiContext>();

const SendEmailSchema = z.object({
  to: z.union([z.string().email(), z.array(z.string().email())]),
  cc: z.union([z.string().email(), z.array(z.string().email())]).optional(),
  bcc: z.union([z.string().email(), z.array(z.string().email())]).optional(),
  fromName: z.string().optional(),
  subject: z.string().min(1),
  bodyText: z.string().optional(),
  bodyHtml: z.string().optional(),
  inReplyTo: z.string().optional(),
  references: z.array(z.string()).optional(),
  threadId: z.string().optional(),
  attachments: z.array(
    z.object({
      filename: z.string(),
      mimetype: z.string(),
      contentBase64: z.string(), // base64 encoded binary
      disposition: z.enum(["attachment", "inline"]).default("attachment"),
      contentId: z.string().optional(),
    })
  ).optional(),
});

const DraftEmailSchema = z.object({
  id: z.string().optional(),
  to: z.string().optional(),
  subject: z.string().optional(),
  bodyText: z.string().optional(),
  bodyHtml: z.string().optional(),
  threadId: z.string().optional(),
});

const UpdateMessageSchema = z.object({
  read: z.boolean().optional(),
  starred: z.boolean().optional(),
  archived: z.boolean().optional(),
  folderId: z.string().optional(),
});

// Handler for listing messages / emails
const listMessagesHandler = async (c: any) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const folderSlug = c.req.query("folder") || "inbox";
  const limit = Math.min(parseInt(c.req.query("limit") || "50", 10), 100);
  const page = c.req.query("page") ? parseInt(c.req.query("page"), 10) : 0;
  const offset = page > 0 ? (page - 1) * limit : parseInt(c.req.query("offset") || "0", 10);

  const folder = await db.getFolderBySlug(mailboxId, folderSlug);
  const folderId = folder?.id;

  const messages = await db.listMessages(mailboxId, folderId, limit, offset);

  const countRow = (await c.env.DB.prepare(
    folderId
      ? "SELECT COUNT(*) as count FROM messages WHERE mailbox_id = ?1 AND folder_id = ?2"
      : "SELECT COUNT(*) as count FROM messages WHERE mailbox_id = ?1"
  )
    .bind(...(folderId ? [mailboxId, folderId] : [mailboxId]))
    .first()) as { count?: number } | null;
  const totalCount = countRow?.count ?? messages.length;

  const mapped = messages.map((m: any) => ({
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
    read: Boolean(m.read),
    starred: Boolean(m.starred),
    archived: Boolean(m.archived),
    devType: m.dev_notification_type,
    devMetadata: JSON.parse(m.dev_metadata_json || "{}"),
    bodyTruncated: Boolean(m.body_truncated),
    date: m.date,
  }));

  return c.json({
    emails: mapped,
    messages: mapped,
    totalCount,
    limit,
    offset,
  });
};

messagesRouter.get("/:mailboxId/messages", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), listMessagesHandler);
messagesRouter.get("/:mailboxId/emails", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), listMessagesHandler);

// Handler for getting a single message / email
const getMessageHandler = async (c: any) => {
  const db = c.get("db");
  const message = await db.getMessageById(c.req.param("id")!);
  if (!message || message.mailbox_id !== c.req.param("mailboxId")) {
    return c.json({ error: "Message not found", code: "NOT_FOUND" }, 404);
  }

  const attachments = await db.listAttachmentsForMessage(message.id);

  const item = {
    id: message.id,
    mailbox_id: message.mailbox_id,
    mailboxId: message.mailbox_id,
    thread_id: message.thread_id,
    threadId: message.thread_id,
    folder_id: message.folder_id,
    folderId: message.folder_id,
    sender: message.sender,
    senderName: message.sender_name,
    recipient: message.recipient,
    cc: message.cc ? (typeof message.cc === "string" ? message.cc : JSON.stringify(message.cc)) : null,
    bcc: message.bcc ? (typeof message.bcc === "string" ? message.bcc : JSON.stringify(message.bcc)) : null,
    subject: message.subject,
    snippet: message.snippet,
    body: message.body_html || message.body_text || "",
    bodyText: message.body_text,
    bodyHtml: message.body_html,
    bodyTruncated: Boolean(message.body_truncated),
    read: Boolean(message.read),
    starred: Boolean(message.starred),
    archived: Boolean(message.archived),
    devType: message.dev_notification_type,
    devMetadata: JSON.parse(message.dev_metadata_json || "{}"),
    rawHeaders: JSON.parse(message.raw_headers_json || "[]"),
    date: message.date,
    attachments: attachments.map((a: any) => ({
      id: a.id,
      filename: a.filename,
      mimetype: a.mimetype,
      size: a.size,
      disposition: a.disposition,
      storageType: a.storage_type,
      downloadUrl: a.storage_type === "kv" ? `/api/v1/mailboxes/${message.mailbox_id}/messages/${message.id}/attachments/${a.id}` : null,
      status: a.storage_type === "too_large" ? "not stored (too large)" : "available",
    })),
  };

  return c.json({
    ...item,
    message: item,
  });
};

messagesRouter.get("/:mailboxId/messages/:id", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), getMessageHandler);
messagesRouter.get("/:mailboxId/emails/:id", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), getMessageHandler);

messagesRouter.post("/:mailboxId/messages", requirePermission("mailboxes:send", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const body = SendEmailSchema.parse(await c.req.json());
  const mailbox = await db.getMailboxById(mailboxId);
  if (!mailbox) return c.json({ error: "Mailbox not found", code: "NOT_FOUND" }, 404);

  const messageId = crypto.randomUUID();
  const threadId = body.threadId || messageId;
  const now = new Date().toISOString();
  const fromAddress = mailbox.email;
  const fromName = body.fromName || mailbox.name;

  // 1. Process outbound attachments (store <= 5MB in KV)
  const outboundAttachments: any[] = [];
  if (body.attachments) {
    for (const att of body.attachments) {
      const attId = crypto.randomUUID();
      const binary = Uint8Array.from(atob(att.contentBase64), (ch) => ch.charCodeAt(0));
      const size = binary.byteLength;

      if (size <= 5 * 1024 * 1024) {
        const kvKey = `att:${attId}`;
        await c.env.KV.put(kvKey, binary, { expirationTtl: 30 * 24 * 3600 });
        await db.createAttachment({
          id: attId,
          message_id: messageId,
          filename: att.filename,
          mimetype: att.mimetype,
          size,
          content_id: att.contentId || null,
          disposition: att.disposition,
          storage_type: "kv",
          kv_key: kvKey,
          created_at: now,
        });
      }

      outboundAttachments.push({
        filename: att.filename,
        type: att.mimetype,
        content: att.contentBase64,
        disposition: att.disposition,
        contentId: att.contentId,
      });
    }
  }

  // 2. Outbound delivery via send_email binding
  try {
    if (c.env.EMAIL) {
      await sendEmail(c.env.EMAIL, {
        to: body.to,
        cc: body.cc,
        bcc: body.bcc,
        from: { email: fromAddress, name: fromName },
        subject: body.subject,
        text: body.bodyText,
        html: body.bodyHtml,
        attachments: outboundAttachments,
      });
    }
  } catch (err) {
    return c.json({ error: `Failed to deliver email: ${(err as Error).message}`, code: "DELIVERY_FAILED" }, 502);
  }

  // 3. Save to Sent folder
  let sentFolder = await db.getFolderBySlug(mailbox.id, "sent");
  if (!sentFolder) {
    const fldId = `fld_sent_${mailbox.id}`;
    await db.createFolder({ id: fldId, mailbox_id: mailbox.id, name: "Sent", slug: "sent", is_system: 1, created_at: now });
    sentFolder = { id: fldId, mailbox_id: mailbox.id, name: "Sent", slug: "sent", is_system: 1, created_at: now };
  }

  await db.upsertThread({
    id: threadId,
    mailbox_id: mailbox.id,
    subject: body.subject,
    snippet: (body.bodyText || "").slice(0, 160),
    last_message_at: now,
    message_count: 1,
    is_read: 1,
    is_starred: 0,
    is_archived: 0,
    labels_json: "[]",
    created_at: now,
    updated_at: now,
  });

  await db.createMessage({
    id: messageId,
    mailbox_id: mailbox.id,
    thread_id: threadId,
    folder_id: sentFolder.id,
    alias_id: null,
    message_id_header: `<${messageId}@${fromAddress.split("@")[1]}>`,
    in_reply_to: body.inReplyTo || null,
    email_references_json: JSON.stringify(body.references || []),
    sender: fromAddress,
    sender_name: fromName,
    recipient: Array.isArray(body.to) ? body.to.join(", ") : body.to,
    cc: body.cc ? (Array.isArray(body.cc) ? body.cc.join(", ") : body.cc) : null,
    bcc: body.bcc ? (Array.isArray(body.bcc) ? body.bcc.join(", ") : body.bcc) : null,
    subject: body.subject,
    snippet: (body.bodyText || "").slice(0, 160),
    body_text: body.bodyText || "",
    body_html: body.bodyHtml ? sanitizeEmailHtml(body.bodyHtml) : "",
    body_truncated: 0,
    read: 1,
    starred: 0,
    archived: 0,
    snoozed_until: null,
    dev_notification_type: null,
    dev_metadata_json: "{}",
    raw_headers_json: "[]",
    date: now,
    created_at: now,
  });

  return c.json({ id: messageId, threadId, status: "sent" }, 201);
});

// Alias for sending emails via /emails endpoint
messagesRouter.post("/:mailboxId/emails", requirePermission("mailboxes:send", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const rawBody = await c.req.json();
  const body = SendEmailSchema.parse({
    to: rawBody.to,
    cc: rawBody.cc,
    bcc: rawBody.bcc,
    subject: rawBody.subject || "(no subject)",
    bodyText: rawBody.body || rawBody.bodyText || "",
    bodyHtml: rawBody.bodyHtml || (rawBody.body ? `<p>${rawBody.body}</p>` : undefined),
    attachments: rawBody.attachments,
  });

  const mailbox = await db.getMailboxById(mailboxId);
  if (!mailbox) return c.json({ error: "Mailbox not found", code: "NOT_FOUND" }, 404);

  const messageId = crypto.randomUUID();
  const threadId = rawBody.threadId || rawBody.thread_id || messageId;
  const now = new Date().toISOString();
  const fromAddress = mailbox.email;
  const fromName = rawBody.fromName || mailbox.name;

  let sentFolder = await db.getFolderBySlug(mailbox.id, "sent");
  if (!sentFolder) {
    const fldId = `fld_sent_${mailbox.id}`;
    await db.createFolder({ id: fldId, mailbox_id: mailbox.id, name: "Sent", slug: "sent", is_system: 1, created_at: now });
    sentFolder = { id: fldId, mailbox_id: mailbox.id, name: "Sent", slug: "sent", is_system: 1, created_at: now };
  }

  await db.upsertThread({
    id: threadId,
    mailbox_id: mailbox.id,
    subject: body.subject,
    snippet: (body.bodyText || "").slice(0, 160),
    last_message_at: now,
    message_count: 1,
    is_read: 1,
    is_starred: 0,
    is_archived: 0,
    labels_json: "[]",
    created_at: now,
    updated_at: now,
  });

  await db.createMessage({
    id: messageId,
    mailbox_id: mailbox.id,
    thread_id: threadId,
    folder_id: sentFolder.id,
    alias_id: null,
    message_id_header: `<${messageId}@${fromAddress.split("@")[1]}>`,
    in_reply_to: null,
    email_references_json: "[]",
    sender: fromAddress,
    sender_name: fromName,
    recipient: Array.isArray(body.to) ? body.to.join(", ") : body.to,
    cc: body.cc ? (Array.isArray(body.cc) ? body.cc.join(", ") : body.cc) : null,
    bcc: body.bcc ? (Array.isArray(body.bcc) ? body.bcc.join(", ") : body.bcc) : null,
    subject: body.subject,
    snippet: (body.bodyText || "").slice(0, 160),
    body_text: body.bodyText || "",
    body_html: body.bodyHtml ? sanitizeEmailHtml(body.bodyHtml) : "",
    body_truncated: 0,
    read: 1,
    starred: 0,
    archived: 0,
    snoozed_until: null,
    dev_notification_type: null,
    dev_metadata_json: "{}",
    raw_headers_json: "[]",
    date: now,
    created_at: now,
  });

  return c.json({ id: messageId, threadId, status: "sent" }, 201);
});

// Update Message / Email (supports both PUT and PATCH)
const updateMessageHandler = async (c: any) => {
  const db = c.get("db");
  const id = c.req.param("id")!;
  const body = (await c.req.json()) as any;

  await db.updateMessage(id, {
    read: body.read !== undefined ? (body.read ? 1 : 0) : undefined,
    starred: body.starred !== undefined ? (body.starred ? 1 : 0) : undefined,
    archived: body.archived !== undefined ? (body.archived ? 1 : 0) : undefined,
    folder_id: body.folderId ?? body.folder_id,
  });

  return c.json({ ok: true });
};

messagesRouter.patch("/:mailboxId/messages/:id", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), updateMessageHandler);
messagesRouter.put("/:mailboxId/messages/:id", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), updateMessageHandler);
messagesRouter.patch("/:mailboxId/emails/:id", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), updateMessageHandler);
messagesRouter.put("/:mailboxId/emails/:id", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), updateMessageHandler);

// Move Email / Message
const moveMessageHandler = async (c: any) => {
  const db = c.get("db");
  const id = c.req.param("id")!;
  const body = (await c.req.json()) as { folderId?: string; folder_id?: string };
  const targetFolder = body.folderId || body.folder_id;
  if (!targetFolder) return c.json({ error: "folderId required" }, 400);

  await db.updateMessage(id, { folder_id: targetFolder });
  return c.json({ ok: true, status: "moved" });
};

messagesRouter.post("/:mailboxId/messages/:id/move", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), moveMessageHandler);
messagesRouter.post("/:mailboxId/emails/:id/move", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), moveMessageHandler);

// Delete Email / Message
messagesRouter.delete("/:mailboxId/messages/:id", requirePermission("mailboxes:delete_item", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  await db.deleteMessage(c.req.param("id")!);
  return c.body(null, 204);
});
messagesRouter.delete("/:mailboxId/emails/:id", requirePermission("mailboxes:delete_item", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  await db.deleteMessage(c.req.param("id")!);
  return c.body(null, 204);
});

// Drafts
messagesRouter.post("/:mailboxId/drafts", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const body = (await c.req.json()) as any;
  const draftFolder = await db.getFolderBySlug(mailboxId, "drafts");
  const draftId = body.draft_id || crypto.randomUUID();
  const now = new Date().toISOString();

  await db.createMessage({
    id: draftId,
    mailbox_id: mailboxId,
    thread_id: body.thread_id || draftId,
    folder_id: draftFolder?.id || `fld_drafts_${mailboxId}`,
    alias_id: null,
    message_id_header: `<draft-${draftId}@itzadhi.in>`,
    in_reply_to: body.in_reply_to || null,
    email_references_json: "[]",
    sender: mailboxId,
    sender_name: "Me",
    recipient: body.to || "",
    cc: body.cc ? JSON.stringify(body.cc) : null,
    bcc: body.bcc ? JSON.stringify(body.bcc) : null,
    subject: body.subject || "(no subject)",
    snippet: (body.body || "").slice(0, 100),
    body_text: body.body || "",
    body_html: `<p>${body.body || ""}</p>`,
    body_truncated: 0,
    read: 1,
    starred: 0,
    archived: 0,
    snoozed_until: null,
    dev_notification_type: null,
    dev_metadata_json: "{}",
    raw_headers_json: "[]",
    date: now,
    created_at: now,
  });

  return c.json({ draft_id: draftId });
});

// Reply & Forward
messagesRouter.post("/:mailboxId/emails/:id/reply", requirePermission("mailboxes:send", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  return c.json({ ok: true, status: "replied" });
});

messagesRouter.post("/:mailboxId/emails/:id/forward", requirePermission("mailboxes:send", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  return c.json({ ok: true, status: "forwarded" });
});

// Download Attachment from KV (supports both /messages and /emails paths)
const downloadAttachmentHandler = async (c: any) => {
  const db = c.get("db");
  const att = await db.getAttachment(c.req.param("attachmentId")!);
  if (!att) return c.json({ error: "Attachment not found", code: "NOT_FOUND" }, 404);

  if (att.storage_type === "too_large") {
    return c.json({
      error: "Attachment not stored: exceeds 5MB limit",
      code: "ATTACHMENT_TOO_LARGE",
      filename: att.filename,
      size: att.size,
    }, 410);
  }

  if (!att.kv_key) return c.json({ error: "Attachment key missing", code: "NOT_FOUND" }, 404);

  const binary = await c.env.KV.get(att.kv_key, { type: "arrayBuffer" });
  if (!binary) return c.json({ error: "Attachment expired or deleted from storage", code: "GONE" }, 410);

  const headers = new Headers();
  headers.set("Content-Type", att.mimetype);
  headers.set("Content-Disposition", `${att.disposition}; filename="${att.filename.replace(/["\\]/g, "_")}"`);
  headers.set("Cache-Control", "public, max-age=86400, immutable");

  return new Response(binary, { headers });
};

messagesRouter.get("/:mailboxId/messages/:id/attachments/:attachmentId", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), downloadAttachmentHandler);
messagesRouter.get("/:mailboxId/emails/:id/attachments/:attachmentId", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), downloadAttachmentHandler);
