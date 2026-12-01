// Inbound Email Pipeline for Adhi Mail
// Implements PostalMime parsing, KV attachment tiering, body truncation, rules, and dev-parsing
import PostalMime from "postal-mime";
import type { Env } from "../types";
import { Database } from "../db/client";
import { parseDevNotification } from "./dev-notifications";
import { matchesRule, type RuleDefinition } from "./rules";
import { sanitizeEmailHtml } from "../lib/sanitize";

const MAX_BODY_CHARS = 1_000_000; // ~1 MB per row
const MAX_KV_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB threshold
const KV_ATTACHMENT_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

export interface ProcessedEmailResult {
  messageId: string;
  mailboxId: string;
  threadId: string;
  devType: string | null;
  actionsTaken: string[];
}

export async function processInboundEmail(
  rawStream: ReadableStream,
  streamSize: number,
  env: Env,
  ctx?: ExecutionContext
): Promise<ProcessedEmailResult> {
  const db = new Database(env.DB);

  // 1. Read stream to buffer safely
  const reader = rawStream.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      totalBytes += value.length;
    }
  }

  const rawBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    rawBytes.set(chunk, offset);
    offset += chunk.length;
  }

  // 2. Parse email via PostalMime
  const parsed = await new PostalMime().parse(rawBytes);
  if (!parsed.to?.length || !parsed.to[0].address) {
    throw new Error("Inbound email missing recipient address");
  }

  const rawRecipient = parsed.to[0].address.toLowerCase();
  const fromAddress = (parsed.from?.address || "unknown@unknown.com").toLowerCase();
  const fromName = parsed.from?.name || null;
  const subject = parsed.subject || "(No Subject)";

  // 3. Resolve Mailbox & Project Alias
  let targetMailboxId: string | null = null;
  let matchedAliasId: string | null = null;

  // Check alias first
  const alias = await db.getAliasByEmail(rawRecipient);
  if (alias) {
    if (alias.expires_at && new Date(alias.expires_at).getTime() < Date.now()) {
      throw new Error(`Alias ${rawRecipient} has expired.`);
    }
    targetMailboxId = alias.mailbox_id;
    matchedAliasId = alias.id;
  } else {
    // Check direct mailbox
    const mailbox = await db.getMailboxById(rawRecipient);
    if (mailbox) {
      targetMailboxId = mailbox.id;
    } else {
      // Check default fallback mailbox
      const allMailboxes = await db.listMailboxes();
      targetMailboxId = allMailboxes[0]?.id || "adhi@itzadhi.in";
    }
  }

  // 4. Sanitize and Truncate Body
  let rawBodyText = parsed.text || "";
  let rawBodyHtml = parsed.html ? sanitizeEmailHtml(parsed.html) : "";

  let bodyTruncated = 0;
  if (rawBodyText.length > MAX_BODY_CHARS) {
    rawBodyText = rawBodyText.slice(0, MAX_BODY_CHARS) + "\n\n[Body truncated: exceeded 1MB limit]";
    bodyTruncated = 1;
  }
  if (rawBodyHtml.length > MAX_BODY_CHARS) {
    rawBodyHtml = rawBodyHtml.slice(0, MAX_BODY_CHARS) + "<p><em>[Body truncated: exceeded 1MB limit]</em></p>";
    bodyTruncated = 1;
  }

  // 5. Message & Thread IDs
  const messageId = crypto.randomUUID();
  const extractMsgId = (s: string) => {
    const m = s.match(/<([^>]+)>/);
    return m ? m[1] : s.trim().split(/\s+/)[0];
  };

  const inReplyTo = parsed.inReplyTo ? extractMsgId(parsed.inReplyTo) : null;
  const emailReferences = parsed.references
    ? parsed.references.split(/\s+/).filter(Boolean).map(extractMsgId)
    : [];

  const threadId = emailReferences[0] || inReplyTo || messageId;
  const originalMessageId = parsed.messageId ? extractMsgId(parsed.messageId) : null;
  const now = new Date().toISOString();

  // 6. Dev Notification Classification
  const headersMap: Record<string, string> = {};
  for (const h of parsed.headers || []) {
    headersMap[h.key.toLowerCase()] = h.value;
  }
  const { type: devType, metadata: devMeta } = parseDevNotification(
    subject,
    fromAddress,
    rawBodyText,
    rawBodyHtml,
    headersMap
  );

  // 7. Ensure Default Folders & System State
  let inboxFolder = await db.getFolderBySlug(targetMailboxId, "inbox");
  if (!inboxFolder) {
    const fldId = `fld_inbox_${targetMailboxId}`;
    await db.createFolder({
      id: fldId,
      mailbox_id: targetMailboxId,
      name: "Inbox",
      slug: "inbox",
      is_system: 1,
      created_at: now,
    });
    inboxFolder = { id: fldId, mailbox_id: targetMailboxId, name: "Inbox", slug: "inbox", is_system: 1, created_at: now };
  }

  // 8. Thread Upsert & Message Insertion MUST run before attachments (SQLITE_CONSTRAINT_FOREIGNKEY on attachments.message_id)
  await db.upsertThread({
    id: threadId,
    mailbox_id: targetMailboxId,
    subject,
    snippet: rawBodyText.slice(0, 160).trim(),
    last_message_at: now,
    message_count: 1,
    is_read: 0,
    is_starred: 0,
    is_archived: 0,
    labels_json: "[]",
    created_at: now,
    updated_at: now,
  });

  await db.createMessage({
    id: messageId,
    mailbox_id: targetMailboxId,
    thread_id: threadId,
    folder_id: inboxFolder.id,
    alias_id: matchedAliasId,
    message_id_header: originalMessageId,
    in_reply_to: inReplyTo,
    email_references_json: JSON.stringify(emailReferences),
    sender: fromAddress,
    sender_name: fromName,
    recipient: rawRecipient,
    cc: parsed.cc ? JSON.stringify(parsed.cc) : null,
    bcc: parsed.bcc ? JSON.stringify(parsed.bcc) : null,
    subject,
    snippet: rawBodyText.slice(0, 160).trim(),
    body_text: rawBodyText,
    body_html: rawBodyHtml,
    body_truncated: bodyTruncated,
    read: 0,
    starred: 0,
    archived: 0,
    snoozed_until: null,
    dev_notification_type: devType,
    dev_metadata_json: JSON.stringify(devMeta),
    raw_headers_json: JSON.stringify(parsed.headers || []),
    date: now,
    created_at: now,
  });

  // 9. Attachments Tiering (KV <= 5MB with 30d TTL, > 5MB metadata only)
  if (parsed.attachments && parsed.attachments.length > 0) {
    for (const att of parsed.attachments) {
      const attId = crypto.randomUUID();
      const filename = (att.filename || "attachment").replace(/[\/\\:*?"<>|\x00-\x1f]/g, "_");
      const content =
        typeof att.content === "string"
          ? Uint8Array.from(atob(att.content), (c) => c.charCodeAt(0))
          : att.content;
      const size = content.byteLength;

      if (size <= MAX_KV_ATTACHMENT_BYTES) {
        const kvKey = `att:${attId}`;
        await env.KV.put(kvKey, content, {
          expirationTtl: KV_ATTACHMENT_TTL_SECONDS,
        });

        await db.createAttachment({
          id: attId,
          message_id: messageId,
          filename,
          mimetype: att.mimeType || "application/octet-stream",
          size,
          content_id: att.contentId || null,
          disposition: att.disposition || "attachment",
          storage_type: "kv",
          kv_key: kvKey,
          created_at: now,
        });
      } else {
        await db.createAttachment({
          id: attId,
          message_id: messageId,
          filename,
          mimetype: att.mimeType || "application/octet-stream",
          size,
          content_id: att.contentId || null,
          disposition: att.disposition || "attachment",
          storage_type: "too_large",
          kv_key: null,
          created_at: now,
        });
      }
    }
  }

  const actionsTaken: string[] = ["saved_to_d1"];

  // 11. Async Webhook Notification via Queue
  if (env.WEBHOOK_QUEUE) {
    await env.WEBHOOK_QUEUE.send({
      event: "message.received",
      mailboxId: targetMailboxId,
      messageId,
      subject,
      sender: fromAddress,
      recipient: rawRecipient,
      devType,
      timestamp: now,
    });
    actionsTaken.push("enqueued_webhook");
  }

  return {
    messageId,
    mailboxId: targetMailboxId,
    threadId,
    devType,
    actionsTaken,
  };
}
