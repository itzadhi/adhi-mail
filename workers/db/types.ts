// Relational D1 Database Types for Adhi Mail

export interface UserRow {
  id: string;
  email: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  role: "owner" | "admin" | "member" | "viewer" | "api_only";
  status: "active" | "suspended" | "revoked";
  created_at: string;
  updated_at: string;
}

export interface MailboxRow {
  id: string;
  email: string;
  name: string;
  description: string | null;
  is_default: number;
  settings_json: string;
  created_at: string;
  updated_at: string;
}

export interface MailboxMemberRow {
  id: string;
  mailbox_id: string;
  user_id: string;
  permission: "allow" | "deny" | "admin" | "read_write" | "read_only";
  created_at: string;
}

export interface AliasRow {
  id: string;
  mailbox_id: string;
  alias_email: string;
  name: string;
  description: string | null;
  expires_at: string | null;
  is_active: number;
  settings_json: string;
  created_at: string;
  updated_at: string;
}

export interface FolderRow {
  id: string;
  mailbox_id: string;
  name: string;
  slug: string;
  is_system: number;
  created_at: string;
}

export interface ThreadRow {
  id: string;
  mailbox_id: string;
  subject: string;
  snippet: string | null;
  last_message_at: string;
  message_count: number;
  is_read: number;
  is_starred: number;
  is_archived: number;
  labels_json: string;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  mailbox_id: string;
  thread_id: string;
  folder_id: string;
  alias_id: string | null;
  message_id_header: string | null;
  in_reply_to: string | null;
  email_references_json: string | null;
  sender: string;
  sender_name: string | null;
  recipient: string;
  cc: string | null;
  bcc: string | null;
  subject: string;
  snippet: string | null;
  body_text: string | null;
  body_html: string | null;
  body_truncated: number;
  read: number;
  starred: number;
  archived: number;
  snoozed_until: string | null;
  dev_notification_type: string | null;
  dev_metadata_json: string | null;
  raw_headers_json: string;
  date: string;
  created_at: string;
}

export interface AttachmentRow {
  id: string;
  message_id: string;
  filename: string;
  mimetype: string;
  size: number;
  content_id: string | null;
  disposition: string;
  storage_type: "kv" | "too_large";
  kv_key: string | null;
  created_at: string;
}

export interface RuleRow {
  id: string;
  mailbox_id: string;
  name: string;
  priority: number;
  is_active: number;
  conditions_json: string;
  actions_json: string;
  created_at: string;
  updated_at: string;
}

export interface WebhookRow {
  id: string;
  mailbox_id: string | null;
  name: string;
  url: string;
  secret_hash: string;
  events_json: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface WebhookDeliveryRow {
  id: string;
  webhook_id: string;
  event_type: string;
  payload_json: string;
  response_status: number | null;
  response_body: string | null;
  attempt: number;
  status: "pending" | "delivered" | "failed";
  next_retry_at: string | null;
  delivered_at: string | null;
  created_at: string;
}

export interface ApiKeyRow {
  id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes_json: string;
  expires_at: string | null;
  last_used_at: string | null;
  last_used_ip: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  user_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string;
  details_json: string;
  ip_address: string | null;
  user_agent: string | null;
  request_id: string;
  created_at: string;
}
