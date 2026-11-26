// D1 Database Client and typed query functions for Adhi Mail
import type { D1Database } from "@cloudflare/workers-types";
import type {
  UserRow,
  MailboxRow,
  MailboxMemberRow,
  AliasRow,
  FolderRow,
  ThreadRow,
  MessageRow,
  AttachmentRow,
  RuleRow,
  WebhookRow,
  WebhookDeliveryRow,
  ApiKeyRow,
  AuditLogRow,
} from "./types";

export class Database {
  constructor(private db: D1Database) {}

  // --- Users & Invites ---
  async getUserByEmail(email: string): Promise<UserRow | null> {
    return this.db
      .prepare("SELECT * FROM users WHERE email = ?1 COLLATE NOCASE")
      .bind(email)
      .first<UserRow>();
  }

  async getUserById(id: string): Promise<UserRow | null> {
    return this.db
      .prepare("SELECT * FROM users WHERE id = ?1")
      .bind(id)
      .first<UserRow>();
  }

  async listUsers(): Promise<UserRow[]> {
    const res = await this.db.prepare("SELECT * FROM users ORDER BY created_at ASC").all<UserRow>();
    return res.results || [];
  }

  async createUser(user: UserRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO users (id, email, username, display_name, avatar_url, role, status, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
      )
      .bind(
        user.id,
        user.email,
        user.username,
        user.display_name,
        user.avatar_url,
        user.role,
        user.status,
        user.created_at,
        user.updated_at
      )
      .run();
  }

  async updateUserRole(userId: string, role: string): Promise<void> {
    await this.db
      .prepare("UPDATE users SET role = ?1, updated_at = ?2 WHERE id = ?3")
      .bind(role, new Date().toISOString(), userId)
      .run();
  }

  async updateUserStatus(userId: string, status: string): Promise<void> {
    await this.db
      .prepare("UPDATE users SET status = ?1, updated_at = ?2 WHERE id = ?3")
      .bind(status, new Date().toISOString(), userId)
      .run();
  }

  // --- Mailboxes ---
  async listMailboxes(): Promise<MailboxRow[]> {
    const res = await this.db
      .prepare("SELECT * FROM mailboxes ORDER BY is_default DESC, name ASC")
      .all<MailboxRow>();
    return res.results || [];
  }

  async getMailboxById(id: string): Promise<MailboxRow | null> {
    return this.db
      .prepare("SELECT * FROM mailboxes WHERE id = ?1 OR email = ?1 COLLATE NOCASE")
      .bind(id)
      .first<MailboxRow>();
  }

  async createMailbox(mailbox: MailboxRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO mailboxes (id, email, name, description, is_default, settings_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
      )
      .bind(
        mailbox.id,
        mailbox.email,
        mailbox.name,
        mailbox.description,
        mailbox.is_default,
        mailbox.settings_json,
        mailbox.created_at,
        mailbox.updated_at
      )
      .run();
  }

  async deleteMailbox(id: string): Promise<void> {
    await this.db.prepare("DELETE FROM mailboxes WHERE id = ?1").bind(id).run();
  }

  // --- Aliases ---
  async listAliases(mailboxId?: string): Promise<AliasRow[]> {
    if (mailboxId) {
      const res = await this.db
        .prepare("SELECT * FROM aliases WHERE mailbox_id = ?1 ORDER BY created_at DESC")
        .bind(mailboxId)
        .all<AliasRow>();
      return res.results || [];
    }
    const res = await this.db.prepare("SELECT * FROM aliases ORDER BY created_at DESC").all<AliasRow>();
    return res.results || [];
  }

  async getAliasByEmail(email: string): Promise<AliasRow | null> {
    return this.db
      .prepare("SELECT * FROM aliases WHERE alias_email = ?1 COLLATE NOCASE AND is_active = 1")
      .bind(email)
      .first<AliasRow>();
  }

  async createAlias(alias: AliasRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO aliases (id, mailbox_id, alias_email, name, description, expires_at, is_active, settings_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
      )
      .bind(
        alias.id,
        alias.mailbox_id,
        alias.alias_email,
        alias.name,
        alias.description,
        alias.expires_at,
        alias.is_active,
        alias.settings_json,
        alias.created_at,
        alias.updated_at
      )
      .run();
  }

  // --- Folders ---
  async getFolders(mailboxId: string): Promise<FolderRow[]> {
    const res = await this.db
      .prepare("SELECT * FROM folders WHERE mailbox_id = ?1 ORDER BY is_system DESC, name ASC")
      .bind(mailboxId)
      .all<FolderRow>();
    return res.results || [];
  }

  async getFolderBySlug(mailboxId: string, slug: string): Promise<FolderRow | null> {
    return this.db
      .prepare("SELECT * FROM folders WHERE mailbox_id = ?1 AND slug = ?2")
      .bind(mailboxId, slug)
      .first<FolderRow>();
  }

  async createFolder(folder: FolderRow): Promise<void> {
    await this.db
      .prepare("INSERT INTO folders (id, mailbox_id, name, slug, is_system, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
      .bind(folder.id, folder.mailbox_id, folder.name, folder.slug, folder.is_system, folder.created_at)
      .run();
  }

  // --- Threads & Messages ---
  async listThreads(mailboxId: string, limit = 50, offset = 0): Promise<ThreadRow[]> {
    const res = await this.db
      .prepare("SELECT * FROM threads WHERE mailbox_id = ?1 ORDER BY last_message_at DESC LIMIT ?2 OFFSET ?3")
      .bind(mailboxId, limit, offset)
      .all<ThreadRow>();
    return res.results || [];
  }

  async getThreadById(threadId: string): Promise<ThreadRow | null> {
    return this.db.prepare("SELECT * FROM threads WHERE id = ?1").bind(threadId).first<ThreadRow>();
  }

  async upsertThread(thread: ThreadRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO threads (id, mailbox_id, subject, snippet, last_message_at, message_count, is_read, is_starred, is_archived, labels_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(id) DO UPDATE SET
           snippet = excluded.snippet,
           last_message_at = excluded.last_message_at,
           message_count = message_count + 1,
           is_read = excluded.is_read,
           updated_at = excluded.updated_at`
      )
      .bind(
        thread.id,
        thread.mailbox_id,
        thread.subject,
        thread.snippet,
        thread.last_message_at,
        thread.message_count,
        thread.is_read,
        thread.is_starred,
        thread.is_archived,
        thread.labels_json,
        thread.created_at,
        thread.updated_at
      )
      .run();
  }

  async listMessages(mailboxId: string, folderId?: string, limit = 50, offset = 0): Promise<MessageRow[]> {
    if (folderId) {
      const res = await this.db
        .prepare("SELECT * FROM messages WHERE mailbox_id = ?1 AND folder_id = ?2 ORDER BY date DESC LIMIT ?3 OFFSET ?4")
        .bind(mailboxId, folderId, limit, offset)
        .all<MessageRow>();
      return res.results || [];
    }
    const res = await this.db
      .prepare("SELECT * FROM messages WHERE mailbox_id = ?1 ORDER BY date DESC LIMIT ?2 OFFSET ?3")
      .bind(mailboxId, limit, offset)
      .all<MessageRow>();
    return res.results || [];
  }

  async getMessageById(id: string): Promise<MessageRow | null> {
    return this.db.prepare("SELECT * FROM messages WHERE id = ?1").bind(id).first<MessageRow>();
  }

  async createMessage(msg: MessageRow): Promise<void> {
    // 1. Insert message
    await this.db
      .prepare(
        `INSERT INTO messages (
           id, mailbox_id, thread_id, folder_id, alias_id, message_id_header, in_reply_to,
           email_references_json, sender, sender_name, recipient, cc, bcc, subject, snippet,
           body_text, body_html, body_truncated, read, starred, archived, snoozed_until,
           dev_notification_type, dev_metadata_json, raw_headers_json, date, created_at
         ) VALUES (
           ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15,
           ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27
         )`
      )
      .bind(
        msg.id, msg.mailbox_id, msg.thread_id, msg.folder_id, msg.alias_id,
        msg.message_id_header, msg.in_reply_to, msg.email_references_json,
        msg.sender, msg.sender_name, msg.recipient, msg.cc, msg.bcc,
        msg.subject, msg.snippet, msg.body_text, msg.body_html, msg.body_truncated,
        msg.read, msg.starred, msg.archived, msg.snoozed_until,
        msg.dev_notification_type, msg.dev_metadata_json, msg.raw_headers_json,
        msg.date, msg.created_at
      )
      .run();

    // 2. Index into FTS5
    await this.db
      .prepare(
        `INSERT INTO messages_fts (message_id, mailbox_id, subject, sender, recipient, body_text)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
      )
      .bind(msg.id, msg.mailbox_id, msg.subject, msg.sender, msg.recipient, msg.body_text || "")
      .run();
  }

  async updateMessage(id: string, updates: { read?: number; starred?: number; archived?: number; folder_id?: string }): Promise<void> {
    const fields: string[] = [];
    const values: (string | number)[] = [];
    let idx = 1;

    if (updates.read !== undefined) { fields.push(`read = ?${idx++}`); values.push(updates.read); }
    if (updates.starred !== undefined) { fields.push(`starred = ?${idx++}`); values.push(updates.starred); }
    if (updates.archived !== undefined) { fields.push(`archived = ?${idx++}`); values.push(updates.archived); }
    if (updates.folder_id !== undefined) { fields.push(`folder_id = ?${idx++}`); values.push(updates.folder_id); }

    if (fields.length === 0) return;
    values.push(id);

    await this.db.prepare(`UPDATE messages SET ${fields.join(", ")} WHERE id = ?${idx}`).bind(...values).run();
  }

  async deleteMessage(id: string): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM messages WHERE id = ?1").bind(id),
      this.db.prepare("DELETE FROM messages_fts WHERE message_id = ?1").bind(id),
    ]);
  }

  // --- Attachments ---
  async createAttachment(att: AttachmentRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO attachments (id, message_id, filename, mimetype, size, content_id, disposition, storage_type, kv_key, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
      )
      .bind(
        att.id, att.message_id, att.filename, att.mimetype, att.size,
        att.content_id, att.disposition, att.storage_type, att.kv_key, att.created_at
      )
      .run();
  }

  async getAttachment(id: string): Promise<AttachmentRow | null> {
    return this.db.prepare("SELECT * FROM attachments WHERE id = ?1").bind(id).first<AttachmentRow>();
  }

  async listAttachmentsForMessage(messageId: string): Promise<AttachmentRow[]> {
    const res = await this.db.prepare("SELECT * FROM attachments WHERE message_id = ?1").bind(messageId).all<AttachmentRow>();
    return res.results || [];
  }

  // --- FTS Search ---
  async searchMessages(mailboxId: string, query: string, limit = 50): Promise<MessageRow[]> {
    const cleanQuery = query.replace(/[^\w\s@.-]/g, " ").trim();
    if (!cleanQuery) return [];

    const ftsQuery = cleanQuery.split(/\s+/).map((w) => `"${w}"*`).join(" AND ");
    const res = await this.db
      .prepare(
        `SELECT m.* FROM messages_fts f
         JOIN messages m ON f.message_id = m.id
         WHERE f.mailbox_id = ?1 AND messages_fts MATCH ?2
         ORDER BY m.date DESC LIMIT ?3`
      )
      .bind(mailboxId, ftsQuery, limit)
      .all<MessageRow>();
    return res.results || [];
  }

  // --- API Keys ---
  async getApiKeyByHash(hash: string): Promise<ApiKeyRow | null> {
    return this.db.prepare("SELECT * FROM api_keys WHERE key_hash = ?1").bind(hash).first<ApiKeyRow>();
  }

  async listApiKeys(userId?: string): Promise<ApiKeyRow[]> {
    if (userId) {
      const res = await this.db
        .prepare("SELECT * FROM api_keys WHERE user_id = ?1 ORDER BY created_at DESC")
        .bind(userId)
        .all<ApiKeyRow>();
      return res.results || [];
    }
    const res = await this.db.prepare("SELECT * FROM api_keys ORDER BY created_at DESC").all<ApiKeyRow>();
    return res.results || [];
  }

  async createApiKey(key: ApiKeyRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO api_keys (id, user_id, name, key_prefix, key_hash, scopes_json, expires_at, last_used_at, last_used_ip, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
      )
      .bind(
        key.id, key.user_id, key.name, key.key_prefix, key.key_hash,
        key.scopes_json, key.expires_at, key.last_used_at, key.last_used_ip, key.created_at
      )
      .run();
  }

  async deleteApiKey(id: string, userId?: string): Promise<boolean> {
    if (userId) {
      const res = await this.db.prepare("DELETE FROM api_keys WHERE id = ?1 AND user_id = ?2").bind(id, userId).run();
      return (res.meta?.changes ?? 0) > 0;
    }
    const res = await this.db.prepare("DELETE FROM api_keys WHERE id = ?1").bind(id).run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async touchApiKey(id: string, ip: string): Promise<void> {
    await this.db
      .prepare("UPDATE api_keys SET last_used_at = ?1, last_used_ip = ?2 WHERE id = ?3")
      .bind(new Date().toISOString(), ip, id)
      .run();
  }

  // --- Audit Log ---
  async recordAudit(log: AuditLogRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO audit_log (id, user_id, action, resource_type, resource_id, details_json, ip_address, user_agent, request_id, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
      )
      .bind(
        log.id, log.user_id, log.action, log.resource_type, log.resource_id,
        log.details_json, log.ip_address, log.user_agent, log.request_id, log.created_at
      )
      .run();
  }

  async listAuditLogs(limit = 100, offset = 0): Promise<AuditLogRow[]> {
    const res = await this.db
      .prepare("SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?1 OFFSET ?2")
      .bind(limit, offset)
      .all<AuditLogRow>();
    return res.results || [];
  }
}
