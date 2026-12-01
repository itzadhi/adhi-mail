// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

export interface SignatureSettings {
	enabled: boolean;
	text: string;
	html?: string;
}

export interface MailboxSettings {
	fromName?: string;
	avatarUrl?: string;
	theme?: "adhi" | "midnight" | "paper";
	forwarding?: { enabled: boolean; email: string };
	signature?: SignatureSettings;
	autoReply?: { enabled: boolean; subject: string; message: string };
	agentSystemPrompt?: string;
}

export interface Mailbox {
	id: string;
	email: string;
	name: string;
	settings?: MailboxSettings;
}

export interface DevNotificationMeta {
	provider?: "github" | "gitlab" | "sentry" | "vercel" | "cloudflare" | "pagerduty" | "jira" | "ci";
	actionType?: "pr" | "issue" | "build" | "alert" | "review" | "incident";
	status?: "success" | "failed" | "passed" | "pending" | "triggered" | "resolved";
	title?: string;
	repo?: string;
	prNumber?: number;
	issueNumber?: number;
	url?: string;
	links?: { label: string; url: string }[];
	stackTrace?: string;
	otpCode?: string;
	magicLink?: string;
}

export interface Email {
	id: string;
	thread_id?: string | null;
	folder_id?: string | null;
	subject: string;
	sender: string;
	senderName?: string | null;
	recipient: string;
	cc?: string;
	bcc?: string;
	date: string;
	read: boolean;
	starred: boolean;
	archived?: boolean;
	body?: string | null;
	bodyText?: string | null;
	bodyHtml?: string | null;
	bodyTruncated?: boolean;
	devType?: string | null;
	devMetadata?: DevNotificationMeta;
	in_reply_to?: string | null;
	email_references?: string | null;
	message_id?: string | null;
	raw_headers?: string | null;
	attachments?: Attachment[];
	snippet?: string | null;
	// Thread aggregate fields (only present in threaded list view)
	thread_count?: number;
	thread_unread_count?: number;
	participants?: string;
	needs_reply?: boolean;
	has_draft?: boolean;
}

export interface WorkspaceUser {
	id: string;
	email: string;
	username: string;
	display_name?: string;
	displayName?: string;
	role: "owner" | "admin" | "member" | "viewer" | "api_only";
	status: "active" | "suspended" | "revoked";
	isPermanentOwner?: boolean;
	assignedMailboxes?: { mailboxId: string; permission: string }[];
	created_at?: string;
}

export interface AliasItem {
	id: string;
	mailboxId: string;
	aliasEmail: string;
	name: string;
	description?: string | null;
	expiresAt?: string | null;
	isActive: boolean;
	createdAt: string;
}

export interface RuleCondition {
	field: "sender" | "recipient" | "subject" | "body" | "header";
	headerName?: string;
	operator: "contains" | "equals" | "starts_with" | "ends_with" | "regex";
	value: string;
}

export interface RuleAction {
	type: "label" | "archive" | "forward" | "webhook" | "auto_reply" | "mark_read" | "mark_starred";
	target?: string;
	forwardTo?: string;
	webhookUrl?: string;
	replyBody?: string;
	label?: string;
}

export interface RuleItem {
	id: string;
	mailboxId: string;
	name: string;
	priority: number;
	isActive: boolean;
	conditions: RuleCondition[];
	actions: RuleAction[];
	createdAt: string;
}

export interface WebhookItem {
	id: string;
	mailboxId?: string | null;
	name: string;
	url: string;
	events: string[];
	isActive: boolean;
	createdAt: string;
}

export interface WebhookDelivery {
	id: string;
	webhookId: string;
	eventType: string;
	responseStatus?: number | null;
	attempt: number;
	status: string;
	createdAt: string;
}

export interface ApiKeyItem {
	id: string;
	name: string;
	prefix: string;
	scopes: string[];
	expiresAt?: string | null;
	lastUsedAt?: string | null;
	createdAt: string;
}

export interface AuditLogItem {
	id: string;
	userId: string;
	action: string;
	resourceType: string;
	resourceId?: string | null;
	details: Record<string, unknown>;
	ipAddress?: string | null;
	requestId?: string | null;
	createdAt: string;
}

export interface Attachment {
	id: string;
	filename: string;
	mimetype: string;
	size: number;
	content_id?: string;
	disposition?: string;
}

export interface Folder {
	id: string;
	name: string;
	unreadCount: number;
}
