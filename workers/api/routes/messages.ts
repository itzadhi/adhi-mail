// Messages & Email Operations API Routes
import { Hono } from "hono";
import { z } from "zod";
import type { ApiContext } from "../middleware";
import { requirePermission } from "../middleware";
import { sendEmail } from "../../email-sender";
import { sanitizeEmailHtml } from "../../lib/sanitize";
import { extractStrictOtp } from "../../inbound/dev-notifications";
import { hmacSign } from "../../auth/tokens";

export const messagesRouter = new Hono<ApiContext>();

const SendEmailSchema = z.object({
  to: z.union([z.string().email(), z.array(z.string().email())]),
  cc: z.union([z.string().email(), z.array(z.string().email())]).optional(),
  bcc: z.union([z.string().email(), z.array(z.string().email())]).optional(),
  from: z.union([z.string(), z.object({ email: z.string().email(), name: z.string().optional() })]).optional(),
  fromName: z.string().optional(),
  subject: z.string().optional().default("(no subject)"),
  bodyText: z.string().optional(),
  bodyHtml: z.string().optional(),
  html: z.string().optional(),
  text: z.string().optional(),
  body: z.string().optional(),
  inReplyTo: z.string().optional(),
  in_reply_to: z.string().optional(),
  references: z.array(z.string()).optional(),
  threadId: z.string().optional(),
  thread_id: z.string().optional(),
  scheduledAt: z.string().optional(),
  label: z.string().max(48).optional(),
  confidential: z
    .object({
      expiresInHours: z.number().min(1).max(720).default(168),
      passcode: z.string().max(64).optional(),
    })
    .optional(),
  attachments: z.array(
    z.object({
      filename: z.string(),
      mimetype: z.string(),
      contentBase64: z.string(),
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

// Resolve a folder by slug or ID (auto-creates standard folders on first write)
async function resolveMailboxFolder(
  db: any,
  d1: D1Database,
  mailboxId: string,
  slugOrId: string,
  createIfMissing = false,
) {
  const normalized = slugOrId === "draft" ? "drafts" : slugOrId;
  let folder =
    (await db.getFolderBySlug(mailboxId, normalized)) ||
    (normalized === "drafts" ? await db.getFolderBySlug(mailboxId, "draft") : null);
  if (!folder) {
    folder = await d1
      .prepare("SELECT * FROM folders WHERE mailbox_id = ?1 AND (id = ?2 OR slug = ?2)")
      .bind(mailboxId, slugOrId)
      .first();
  }
  if (!folder && createIfMissing) {
    const now = new Date().toISOString();
    const fldId = `fld_${normalized}_${mailboxId}`;
    const newFolder = {
      id: fldId,
      mailbox_id: mailboxId,
      name: normalized.charAt(0).toUpperCase() + normalized.slice(1),
      slug: normalized,
      is_system: 1,
      created_at: now,
    };
    await db.createFolder(newFolder);
    return newFolder;
  }
  return folder;
}

// Handler for listing messages / emails
const listMessagesHandler = async (c: any) => {
  const db = c.get("db");
  const rawMailboxId = c.req.param("mailboxId")!;
  const mailbox = await db.getMailboxById(rawMailboxId);
  const mailboxId = mailbox?.id ?? rawMailboxId;
  const folderSlug = c.req.query("folder") || "inbox";
  const limit = Math.min(parseInt(c.req.query("limit") || "50", 10), 100);
  const page = c.req.query("page") ? parseInt(c.req.query("page"), 10) : 0;
  const offset = page > 0 ? (page - 1) * limit : parseInt(c.req.query("offset") || "0", 10);

  const folder = await resolveMailboxFolder(db, c.env.DB, mailboxId, folderSlug);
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

  const mapped = messages.map((m: any) => {
    const rawMeta = JSON.parse(m.dev_metadata_json || "{}");
    const verifiedOtp = rawMeta.otpCode
      ? extractStrictOtp(m.subject || "", m.body_text || m.snippet || "", m.body_html || "")
      : undefined;
    const cleanMeta = { ...rawMeta };
    if (!verifiedOtp) delete cleanMeta.otpCode;
    const cleanDevType = m.dev_notification_type === "otp" && !verifiedOtp ? null : m.dev_notification_type;

    return {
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
      devType: cleanDevType,
      devMetadata: cleanMeta,
      bodyTruncated: Boolean(m.body_truncated),
      date: m.date,
    };
  });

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
  const rawMailboxId = c.req.param("mailboxId")!;
  const mailbox = await db.getMailboxById(rawMailboxId);
  const resolvedMailboxId = mailbox?.id ?? rawMailboxId;
  const message = await db.getMessageById(c.req.param("id")!);
  if (!message || (message.mailbox_id !== resolvedMailboxId && message.mailbox_id !== rawMailboxId)) {
    return c.json({ error: "Message not found", code: "NOT_FOUND" }, 404);
  }

  const attachments = await db.listAttachmentsForMessage(message.id);

  const rawMeta = JSON.parse(message.dev_metadata_json || "{}");
  const verifiedOtp = rawMeta.otpCode
    ? extractStrictOtp(message.subject || "", message.body_text || message.snippet || "", message.body_html || "")
    : undefined;
  const cleanMeta = { ...rawMeta };
  if (!verifiedOtp) delete cleanMeta.otpCode;
  const cleanDevType = message.dev_notification_type === "otp" && !verifiedOtp ? null : message.dev_notification_type;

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
    devType: cleanDevType,
    devMetadata: cleanMeta,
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

// Shared handler for sending emails, replies, and forwards with full attachment support
async function processAndSendEmail(
  c: any,
  opts?: { overrideThreadId?: string; overrideInReplyTo?: string; overrideReferences?: string[] }
) {
  const db = c.get("db");
  const mailboxId = c.req.param("mailboxId")!;
  const body = SendEmailSchema.parse(await c.req.json());
  const mailbox = await db.getMailboxById(mailboxId);
  if (!mailbox) return c.json({ error: "Mailbox not found", code: "NOT_FOUND" }, 404);

  const messageId = crypto.randomUUID();
  const threadId = opts?.overrideThreadId || body.threadId || body.thread_id || messageId;
  const inReplyTo = opts?.overrideInReplyTo || body.inReplyTo || body.in_reply_to || null;
  const references = opts?.overrideReferences || body.references || [];
  const now = new Date().toISOString();

  // Resolve sender address (allows verified alias belonging to mailbox)
  let fromAddress = mailbox.email;
  let fromName = body.fromName || mailbox.name;
  if (typeof body.from === "object" && body.from?.email) {
    fromName = body.from.name || fromName;
    if (body.from.email.toLowerCase() !== mailbox.email.toLowerCase()) {
      const alias = await db.getAliasByEmail(body.from.email);
      if (alias && alias.mailbox_id === mailbox.id) {
        fromAddress = alias.alias_email;
      }
    }
  } else if (typeof body.from === "string" && body.from.toLowerCase() !== mailbox.email.toLowerCase()) {
    const alias = await db.getAliasByEmail(body.from);
    if (alias && alias.mailbox_id === mailbox.id) {
      fromAddress = alias.alias_email;
    }
  }

  const resolvedHtml = body.bodyHtml || body.html || (body.body ? `<p>${body.body}</p>` : undefined);
  const resolvedText =
    body.bodyText ||
    body.text ||
    body.body ||
    (resolvedHtml ? resolvedHtml.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "");

  // Handle Confidential Mode wrapping (KV expiring envelope + optional passcode lock)
  let outgoingHtml = resolvedHtml;
  let outgoingText = resolvedText;
  if (body.confidential && c.env.KV) {
    const confId = crypto.randomUUID();
    const hours = body.confidential.expiresInHours || 168;
    const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();
    const passcode = body.confidential.passcode?.trim() || "";
    const passcodeHash = passcode
      ? await hmacSign(c.env.ADHI_AUTH_SECRET, `conf:${confId}:${passcode}`)
      : null;

    await c.env.KV.put(
      `conf:${confId}`,
      JSON.stringify({
        subject: body.subject,
        sender: fromAddress,
        senderName: fromName,
        html: sanitizeEmailHtml(resolvedHtml || `<p>${resolvedText}</p>`),
        text: resolvedText,
        passcodeHash,
        expiresAt,
      }),
      { expirationTtl: Math.min(Math.round(hours * 3600), 30 * 24 * 3600) },
    );

    const origin = new URL(c.req.url).origin;
    const confUrl = `${origin}/confidential/${confId}`;
    if (passcode) {
      outgoingHtml = `<div style="border:1px solid #5b21b6;border-radius:12px;padding:18px;background:#13111c;color:#f4f4f5;font-family:system-ui,sans-serif"><p style="margin:0 0 8px;font-weight:600;color:#c4b5fd">Confidential Message from ${fromName} (${fromAddress})</p><p style="margin:0 0 12px;font-size:13px;color:#d4d4d8">This message is protected by a passcode and expires on ${new Date(expiresAt).toUTCString()}.</p><a href="${confUrl}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#7c3aed;color:#fff;text-decoration:none;font-weight:600;font-size:13px">View Confidential Email</a></div>`;
      outgoingText = `Confidential Message from ${fromName} (${fromAddress}). Passcode protected; expires ${new Date(expiresAt).toUTCString()}. View here: ${confUrl}`;
    } else {
      const notice = `<div style="border-left:3px solid #8b5cf6;background:#181822;color:#e4e4e7;padding:10px 14px;margin-bottom:14px;border-radius:6px;font-family:system-ui,sans-serif;font-size:12px">Confidential mode · Expires ${new Date(expiresAt).toUTCString()} · Forwarding or downloading is discouraged. (<a href="${confUrl}" style="color:#c4b5fd">Secure viewer</a>)</div>`;
      outgoingHtml = `${notice}${resolvedHtml || `<p>${resolvedText}</p>`}`;
      outgoingText = `[Confidential mode - expires ${new Date(expiresAt).toUTCString()}]\n\n${resolvedText}`;
    }
  }

  // 1. Prepare outbound attachments (KV + D1 rows saved AFTER thread & message exist)
  const outboundAttachments: any[] = [];
  const pendingAttachments: {
    attId: string;
    filename: string;
    mimetype: string;
    binary: Uint8Array;
    size: number;
    disposition: "attachment" | "inline";
    contentId: string | null;
  }[] = [];

  if (body.attachments) {
    for (const att of body.attachments) {
      const attId = crypto.randomUUID();
      const base64Clean = att.contentBase64.includes(",")
        ? att.contentBase64.split(",")[1]
        : att.contentBase64;
      const binary = Uint8Array.from(atob(base64Clean), (ch) => ch.charCodeAt(0));
      const size = binary.byteLength;

      pendingAttachments.push({
        attId,
        filename: att.filename,
        mimetype: att.mimetype,
        binary,
        size,
        disposition: att.disposition,
        contentId: att.contentId || null,
      });

      outboundAttachments.push({
        filename: att.filename,
        type: att.mimetype,
        content: base64Clean,
        disposition: att.disposition,
        contentId: att.contentId,
      });
    }
  }

  // Determine whether this is a Scheduled Send
  const scheduledDate = body.scheduledAt ? new Date(body.scheduledAt) : null;
  const isScheduled =
    scheduledDate !== null &&
    Number.isFinite(scheduledDate.getTime()) &&
    scheduledDate.getTime() > Date.now() + 30_000;

  // 2. Immediate Outbound delivery (skip if scheduled for future)
  if (!isScheduled) {
    try {
      if (c.env.EMAIL) {
        await sendEmail(c.env.EMAIL, {
          to: body.to,
          cc: body.cc,
          bcc: body.bcc,
          from: { email: fromAddress, name: fromName },
          subject: body.subject,
          text: outgoingText,
          html: outgoingHtml,
          attachments: outboundAttachments,
          headers: inReplyTo ? { "In-Reply-To": inReplyTo } : undefined,
        });
      }
    } catch (err) {
      return c.json({ error: `Failed to deliver email: ${(err as Error).message}`, code: "DELIVERY_FAILED" }, 502);
    }
  }

  // 3. Save thread, message, and attachments in D1 foreign-key order (thread -> message -> attachments)
  const targetFolderSlug = isScheduled
    ? "scheduled"
    : body.label?.trim().toLowerCase() || "sent";
  const targetFolder = await resolveMailboxFolder(db, c.env.DB, mailbox.id, targetFolderSlug, true);

  await db.upsertThread({
    id: threadId,
    mailbox_id: mailbox.id,
    subject: body.subject,
    snippet: resolvedText.slice(0, 160),
    last_message_at: now,
    message_count: 1,
    is_read: 1,
    is_starred: 0,
    is_archived: 0,
    labels_json: JSON.stringify(body.label ? [body.label] : []),
    created_at: now,
    updated_at: now,
  });

  await db.createMessage({
    id: messageId,
    mailbox_id: mailbox.id,
    thread_id: threadId,
    folder_id: targetFolder.id,
    alias_id: null,
    message_id_header: `<${messageId}@${fromAddress.split("@")[1]}>`,
    in_reply_to: inReplyTo,
    email_references_json: JSON.stringify(references),
    sender: fromAddress,
    sender_name: fromName,
    recipient: Array.isArray(body.to) ? body.to.join(", ") : body.to,
    cc: body.cc ? (Array.isArray(body.cc) ? body.cc.join(", ") : body.cc) : null,
    bcc: body.bcc ? (Array.isArray(body.bcc) ? body.bcc.join(", ") : body.bcc) : null,
    subject: body.subject,
    snippet: resolvedText.slice(0, 160),
    body_text: outgoingText,
    body_html: outgoingHtml ? sanitizeEmailHtml(outgoingHtml) : "",
    body_truncated: 0,
    read: 1,
    starred: 0,
    archived: 0,
    snoozed_until: isScheduled ? scheduledDate.toISOString() : null,
    dev_notification_type: null,
    dev_metadata_json: isScheduled ? JSON.stringify({ scheduledAt: scheduledDate.toISOString() }) : "{}",
    raw_headers_json: "[]",
    date: isScheduled ? scheduledDate.toISOString() : now,
    created_at: now,
  });

  // Persist attachment binaries in KV and metadata in D1 now that messages(id) exists
  const storedAttachmentRefs: { kvKey: string; filename: string; mimetype: string; disposition: string; contentId: string | null }[] = [];
  for (const att of pendingAttachments) {
    if (att.size <= 5 * 1024 * 1024) {
      const kvKey = `att:${att.attId}`;
      await c.env.KV.put(kvKey, att.binary, { expirationTtl: 30 * 24 * 3600 });
      storedAttachmentRefs.push({
        kvKey,
        filename: att.filename,
        mimetype: att.mimetype,
        disposition: att.disposition,
        contentId: att.contentId,
      });
      await db.createAttachment({
        id: att.attId,
        message_id: messageId,
        filename: att.filename,
        mimetype: att.mimetype,
        size: att.size,
        content_id: att.contentId,
        disposition: att.disposition,
        storage_type: "kv",
        kv_key: kvKey,
        created_at: now,
      });
    } else {
      await db.createAttachment({
        id: att.attId,
        message_id: messageId,
        filename: att.filename,
        mimetype: att.mimetype,
        size: att.size,
        content_id: att.contentId,
        disposition: att.disposition,
        storage_type: "too_large",
        kv_key: null,
        created_at: now,
      });
    }
  }

  if (isScheduled && c.env.KV) {
    const ttlSeconds = Math.max(3600, Math.ceil((scheduledDate.getTime() - Date.now()) / 1000) + 7 * 24 * 3600);
    await c.env.KV.put(
      `sched:${messageId}`,
      JSON.stringify({
        mailboxId: mailbox.id,
        to: body.to,
        cc: body.cc,
        bcc: body.bcc,
        from: { email: fromAddress, name: fromName },
        subject: body.subject,
        text: outgoingText,
        html: outgoingHtml,
        headers: inReplyTo ? { "In-Reply-To": inReplyTo } : undefined,
        attachments: storedAttachmentRefs,
      }),
      { expirationTtl: ttlSeconds },
    );
    return c.json({ id: messageId, threadId, status: "scheduled", scheduledAt: scheduledDate.toISOString() }, 202);
  }

  return c.json({ id: messageId, threadId, status: "sent" }, 201);
}

messagesRouter.post("/:mailboxId/messages", requirePermission("mailboxes:send", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), (c) => processAndSendEmail(c));
messagesRouter.post("/:mailboxId/emails", requirePermission("mailboxes:send", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), (c) => processAndSendEmail(c));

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
  const rawMailboxId = c.req.param("mailboxId")!;
  const mailbox = await db.getMailboxById(rawMailboxId);
  const mailboxId = mailbox?.id ?? rawMailboxId;
  const id = c.req.param("id")!;
  const body = (await c.req.json()) as { folderId?: string; folder_id?: string };
  const targetFolder = body.folderId || body.folder_id;
  if (!targetFolder) return c.json({ error: "folderId required" }, 400);

  const resolvedFolder = await resolveMailboxFolder(db, c.env.DB, mailboxId, targetFolder, true);
  await db.updateMessage(id, { folder_id: resolvedFolder.id });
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
  const rawMailboxId = c.req.param("mailboxId")!;
  const mailbox = await db.getMailboxById(rawMailboxId);
  if (!mailbox) return c.json({ error: "Mailbox not found", code: "NOT_FOUND" }, 404);

  const body = (await c.req.json()) as any;
  const draftFolder = await resolveMailboxFolder(db, c.env.DB, mailbox.id, "drafts", true);
  const draftId = body.draft_id || crypto.randomUUID();
  const threadId = body.thread_id || draftId;
  const now = new Date().toISOString();
  const bodyRaw = body.body || "";
  const isHtml = /<[a-z][\s\S]*>/i.test(bodyRaw);
  const bodyHtml = isHtml ? sanitizeEmailHtml(bodyRaw) : `<p>${bodyRaw}</p>`;
  const bodyText = bodyRaw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

  if (body.draft_id) {
    const existingDraft = await db.getMessageById(draftId);
    if (existingDraft) {
      await db.deleteMessage(draftId);
    }
  }

  await db.upsertThread({
    id: threadId,
    mailbox_id: mailbox.id,
    subject: body.subject || "(no subject)",
    snippet: bodyText.slice(0, 100),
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
    id: draftId,
    mailbox_id: mailbox.id,
    thread_id: threadId,
    folder_id: draftFolder.id,
    alias_id: null,
    message_id_header: `<draft-${draftId}@${mailbox.email.split("@")[1] || "itzadhi.in"}>`,
    in_reply_to: body.in_reply_to || null,
    email_references_json: "[]",
    sender: mailbox.email,
    sender_name: mailbox.name || "Me",
    recipient: body.to || "",
    cc: body.cc ? (Array.isArray(body.cc) ? body.cc.join(", ") : String(body.cc)) : null,
    bcc: body.bcc ? (Array.isArray(body.bcc) ? body.bcc.join(", ") : String(body.bcc)) : null,
    subject: body.subject || "(no subject)",
    snippet: bodyText.slice(0, 100),
    body_text: bodyText,
    body_html: bodyHtml,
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

// Reply & Forward (Real outbound delivery + thread continuity)
messagesRouter.post("/:mailboxId/emails/:id/reply", requirePermission("mailboxes:send", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  const db = c.get("db");
  const orig = await db.getMessageById(c.req.param("id")!);
  return processAndSendEmail(c, {
    overrideThreadId: orig?.thread_id || undefined,
    overrideInReplyTo: orig?.message_id_header || orig?.id,
  });
});

messagesRouter.post("/:mailboxId/emails/:id/forward", requirePermission("mailboxes:send", (c) => ({ type: "mailbox", mailboxId: c.req.param("mailboxId")! })), async (c) => {
  return processAndSendEmail(c);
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
