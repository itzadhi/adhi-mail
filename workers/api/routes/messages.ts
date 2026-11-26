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

messagesRouter.get("/:mailboxId/messages", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const folderSlug = c.req.query("folder") || "inbox";
  const limit = Math.min(parseInt(c.req.query("limit") || "50", 10), 100);
  const offset = parseInt(c.req.query("offset") || "0", 10);

  const folder = await db.getFolderBySlug(mailboxId, folderSlug);
  const folderId = folder?.id;

  const messages = await db.listMessages(mailboxId, folderId, limit, offset);

  return c.json({
    messages: messages.map((m) => ({
      id: m.id,
      mailboxId: m.mailbox_id,
      threadId: m.thread_id,
      folderId: m.folder_id,
      sender: m.sender,
      senderName: m.sender_name,
      recipient: m.recipient,
      subject: m.subject,
      snippet: m.snippet,
      read: Boolean(m.read),
      starred: Boolean(m.starred),
      archived: Boolean(m.archived),
      devType: m.dev_notification_type,
      devMetadata: JSON.parse(m.dev_metadata_json || "{}"),
      bodyTruncated: Boolean(m.body_truncated),
      date: m.date,
    })),
    limit,
    offset,
  });
});

messagesRouter.get("/:mailboxId/messages/:id", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const message = await db.getMessageById(c.req.param("id")!);
  if (!message || message.mailbox_id !== c.req.param("mailboxId")) {
    return c.json({ error: "Message not found", code: "NOT_FOUND" }, 404);
  }

  const attachments = await db.listAttachmentsForMessage(message.id);

  return c.json({
    message: {
      id: message.id,
      mailboxId: message.mailbox_id,
      threadId: message.thread_id,
      folderId: message.folder_id,
      sender: message.sender,
      senderName: message.sender_name,
      recipient: message.recipient,
      cc: message.cc ? JSON.parse(message.cc) : null,
      bcc: message.bcc ? JSON.parse(message.bcc) : null,
      subject: message.subject,
      snippet: message.snippet,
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
      attachments: attachments.map((a) => ({
        id: a.id,
        filename: a.filename,
        mimetype: a.mimetype,
        size: a.size,
        disposition: a.disposition,
        storageType: a.storage_type,
        downloadUrl: a.storage_type === "kv" ? `/api/v1/mailboxes/${message.mailbox_id}/messages/${message.id}/attachments/${a.id}` : null,
        status: a.storage_type === "too_large" ? "not stored (too large)" : "available",
      })),
    },
  });
});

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

messagesRouter.patch("/:mailboxId/messages/:id", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const id = c.req.param("id")!;
  const body = UpdateMessageSchema.parse(await c.req.json());

  await db.updateMessage(id, {
    read: body.read !== undefined ? (body.read ? 1 : 0) : undefined,
    starred: body.starred !== undefined ? (body.starred ? 1 : 0) : undefined,
    archived: body.archived !== undefined ? (body.archived ? 1 : 0) : undefined,
    folder_id: body.folderId,
  });

  return c.json({ ok: true });
});

messagesRouter.delete("/:mailboxId/messages/:id", requirePermission("mailboxes:delete_item", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  await db.deleteMessage(c.req.param("id")!);
  return c.body(null, 204);
});

// Download Attachment from KV
messagesRouter.get("/:mailboxId/messages/:id/attachments/:attachmentId", requirePermission("mailboxes:read", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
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
});
