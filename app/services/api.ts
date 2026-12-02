// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import type {
	AliasItem,
	ApiKeyItem,
	AuditLogItem,
	Email,
	Folder,
	Mailbox,
	RuleAction,
	RuleCondition,
	RuleItem,
	WebhookDelivery,
	WebhookItem,
	WorkspaceUser,
} from "~/types";

const REQUEST_TIMEOUT_MS = 30_000;

export class ApiError extends Error {
	status: number;
	body: Record<string, unknown>;

	constructor(status: number, body: Record<string, unknown>) {
		super((body.error as string) || `Request failed: ${status}`);
		this.name = "ApiError";
		this.status = status;
		this.body = body;
	}
}

async function request<T>(
	url: string,
	options: RequestInit = {},
): Promise<T> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

	// Combine caller signal (e.g. TanStack Query abort) with our timeout signal
	const signal = options.signal
		? AbortSignal.any([options.signal, controller.signal])
		: controller.signal;

	try {
		const res = await fetch(url, {
			...options,
			signal,
			headers: {
				"Content-Type": "application/json",
				...(options.headers as Record<string, string>),
			},
		});

		if (!res.ok) {
			const body = await res.json().catch(() => ({}));
			throw new ApiError(res.status, body as Record<string, unknown>);
		}

		if (res.status === 204) return undefined as T;

		const contentType = res.headers.get("content-type") ?? "";
		if (contentType.includes("application/json")) {
			return res.json() as Promise<T>;
		}
		return res.blob() as unknown as T;
	} finally {
		clearTimeout(timeout);
	}
}

function get<T>(url: string, opts?: { params?: Record<string, string>; responseType?: string; signal?: AbortSignal }) {
	const query = opts?.params ? `?${new URLSearchParams(opts.params)}` : "";
	return request<T>(`${url}${query}`, {
		method: "GET",
		signal: opts?.signal,
		...(opts?.responseType === "blob" ? { headers: { Accept: "*/*" } } : {}),
	});
}

function post<T>(url: string, body?: unknown, opts?: { signal?: AbortSignal }) {
	return request<T>(url, {
		method: "POST",
		signal: opts?.signal,
		body: body != null ? JSON.stringify(body) : undefined,
	});
}

function put<T>(url: string, body?: unknown) {
	return request<T>(url, {
		method: "PUT",
		body: body != null ? JSON.stringify(body) : undefined,
	});
}

function patch<T>(url: string, body?: unknown) {
	return request<T>(url, {
		method: "PATCH",
		body: body != null ? JSON.stringify(body) : undefined,
	});
}

function del<T>(url: string) {
	return request<T>(url, { method: "DELETE" });
}

// ---------- Typed response shapes ----------

interface EmailListResponse {
	emails: Email[];
	totalCount: number;
}

// ---------- API client ----------

const api = {
	// Config & Current User
	getConfig: () =>
		get<{ domains: string[]; emailAddresses: string[] }>("/api/v1/config"),
	getMe: async () => {
		const res = await get<{ user: WorkspaceUser; security?: { hasPassword: boolean; twoFactorEnabled: boolean } }>("/api/v1/auth/me");
		return res.user;
	},
	getAuthProfile: () =>
		get<{ user: WorkspaceUser; security: { hasPassword: boolean; twoFactorEnabled: boolean } }>("/api/v1/auth/me"),
	changePassword: (data: { currentPassword?: string; newPassword: string }) =>
		post<{ user: WorkspaceUser; token: string }>("/api/v1/auth/change-password", data),
	toggle2fa: (enabled: boolean) =>
		post<{ twoFactorEnabled: boolean }>("/api/v1/auth/toggle-2fa", { enabled }),
	logoutAll: () => post<{ ok: boolean }>("/api/v1/auth/logout-all"),
	logout: () => post<{ ok: boolean }>("/api/v1/auth/logout"),

	// Mailboxes
	listMailboxes: async () => {
		const res = await get<any>("/api/v1/mailboxes");
		return Array.isArray(res) ? res : (res?.mailboxes ?? []);
	},
	createMailbox: (email: string, name: string, settings?: unknown) =>
		post<Mailbox>("/api/v1/mailboxes", { email, name, settings }),
	getMailbox: async (mailboxId: string) => {
		const res = await get<any>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}`);
		return (res?.mailbox ?? res) as Mailbox;
	},
	updateMailbox: (mailboxId: string, settings: unknown) =>
		put<Mailbox>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}`, { settings }),
	deleteMailbox: (mailboxId: string) =>
		del<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}`),

	// Emails
	listEmails: async (mailboxId: string, params: Record<string, string>, opts?: { signal?: AbortSignal }) => {
		const res = await get<any>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails`, { params, signal: opts?.signal });
		if (res && typeof res === "object" && "emails" in res) return res;
		if (res && typeof res === "object" && "messages" in res) return { emails: res.messages, totalCount: res.totalCount ?? res.messages.length };
		const arr = Array.isArray(res) ? res : [];
		return { emails: arr, totalCount: arr.length };
	},
	sendEmail: (mailboxId: string, email: unknown) =>
		post<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails`, email),
	getEmail: async (mailboxId: string, id: string, opts?: { signal?: AbortSignal }) => {
		const res = await get<any>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${id}`, { signal: opts?.signal });
		return (res?.message ?? res) as Email;
	},
	updateEmail: (mailboxId: string, id: string, data: unknown) =>
		put<Email>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${id}`, data),
	deleteEmail: (mailboxId: string, id: string) =>
		del<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${id}`),
	moveEmail: (mailboxId: string, id: string, folderId: string) =>
		post<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${id}/move`, { folderId }),
	getThread: async (mailboxId: string, threadId: string, opts?: { signal?: AbortSignal }) => {
		const res = await get<any>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/threads/${threadId}`, { signal: opts?.signal });
		if (Array.isArray(res)) return res as Email[];
		if (res && Array.isArray(res.messages)) return res.messages as Email[];
		if (res && Array.isArray(res.emails)) return res.emails as Email[];
		return [] as Email[];
	},
	markThreadRead: (mailboxId: string, threadId: string) =>
		post<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/threads/${threadId}/read`),
	getAttachment: (mailboxId: string, emailId: string, attachmentId: string) =>
		get<Blob>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${emailId}/attachments/${attachmentId}`, { responseType: "blob" }),
	saveDraft: (
		mailboxId: string,
		draft: {
			to?: string;
			cc?: string;
			bcc?: string;
			subject?: string;
			body: string;
			in_reply_to?: string;
			thread_id?: string;
			draft_id?: string;
		},
	) => post<{ draft_id: string }>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/drafts`, draft),
	replyToEmail: (mailboxId: string, emailId: string, email: unknown) =>
		post<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${emailId}/reply`, email),
	forwardEmail: (mailboxId: string, emailId: string, email: unknown) =>
		post<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${emailId}/forward`, email),

	// Folders
	listFolders: async (mailboxId: string) => {
		const res = await get<any>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/folders`);
		return (Array.isArray(res) ? res : (res?.folders ?? [])) as Folder[];
	},
	createFolder: (mailboxId: string, name: string) =>
		post<Folder>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/folders`, { name }),
	updateFolder: (mailboxId: string, id: string, name: string) =>
		put<Folder>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/folders/${id}`, { name }),
	deleteFolder: (mailboxId: string, id: string) =>
		del<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/folders/${id}`),

	// Search
	searchEmails: async (mailboxId: string, params: Record<string, string>) => {
		const res = await get<any>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/search`, { params });
		if (res && res.emails) return res;
		if (res && res.results) return { emails: res.results, totalCount: res.total ?? res.results.length };
		const arr = Array.isArray(res) ? res : [];
		return { emails: arr, totalCount: arr.length };
	},

	// Project Aliases
	listAliases: async (mailboxId: string) => {
		const res = await get<{ aliases: AliasItem[] }>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/aliases`);
		return res.aliases ?? [];
	},
	createAlias: (
		mailboxId: string,
		data: { prefix: string; domain?: string; name: string; description?: string; expiresAt?: string },
	) => post<AliasItem>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/aliases`, data),
	deleteAlias: (mailboxId: string, aliasId: string) =>
		del<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/aliases/${encodeURIComponent(aliasId)}`),

	// Rules Engine
	listRules: async (mailboxId: string) => {
		const res = await get<{ rules: RuleItem[] }>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/rules`);
		return res.rules ?? [];
	},
	createRule: (
		mailboxId: string,
		data: { name: string; priority?: number; conditions: RuleCondition[]; actions: RuleAction[] },
	) => post<RuleItem>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/rules`, data),
	deleteRule: (mailboxId: string, ruleId: string) =>
		del<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/rules/${encodeURIComponent(ruleId)}`),

	// Webhooks
	listWebhooks: async () => {
		const res = await get<{ webhooks: WebhookItem[] }>("/api/v1/webhooks");
		return res.webhooks ?? [];
	},
	createWebhook: (data: { name: string; url: string; mailboxId?: string; events?: string[] }) =>
		post<WebhookItem & { secret?: string; warning?: string }>("/api/v1/webhooks", data),
	deleteWebhook: (id: string) => del<void>(`/api/v1/webhooks/${encodeURIComponent(id)}`),
	listWebhookDeliveries: async (id: string) => {
		const res = await get<{ deliveries: WebhookDelivery[] }>(`/api/v1/webhooks/${encodeURIComponent(id)}/deliveries`);
		return res.deliveries ?? [];
	},

	// API Keys
	listApiKeys: async () => {
		const res = await get<{ keys: ApiKeyItem[] }>("/api/v1/api-keys");
		return res.keys ?? [];
	},
	createApiKey: (data: { name: string; scopes: string[]; expiresInDays?: number }) =>
		post<ApiKeyItem & { key?: string; warning?: string }>("/api/v1/api-keys", data),
	revokeApiKey: (id: string) => del<void>(`/api/v1/api-keys/${encodeURIComponent(id)}`),

	// Users & RBAC
	listUsers: async () => {
		const res = await get<{ users: WorkspaceUser[] }>("/api/v1/users");
		return res.users ?? [];
	},
	createUser: (data: {
		email: string;
		username: string;
		displayName: string;
		role: "admin" | "member" | "viewer" | "api_only";
		mailboxIds?: string[];
	}) => post<WorkspaceUser>("/api/v1/users", data),
	inviteUser: (data: { email: string; role: "admin" | "member" | "viewer" | "api_only" }) =>
		post<{ id: string; email: string; role: string; expiresAt: string; token: string; inviteUrl: string }>("/api/v1/users/invite", data),
	updateUserMailboxes: (
		id: string,
		assignments: { mailboxId: string; permission: "admin" | "read_write" | "read_only" | "deny" }[],
	) => put<{ ok: boolean }>(`/api/v1/users/${encodeURIComponent(id)}/mailboxes`, { assignments }),
	updateUserRole: (id: string, role: "admin" | "member" | "viewer" | "api_only") =>
		patch<{ message: string }>(`/api/v1/users/${encodeURIComponent(id)}/role`, { role }),
	updateUserStatus: (id: string, status: "active" | "suspended" | "revoked") =>
		patch<{ message: string }>(`/api/v1/users/${encodeURIComponent(id)}/status`, { status }),

	// Audit Log
	listAuditLogs: async (limit = 100) => {
		const res = await get<{ logs: AuditLogItem[] }>("/api/v1/audit", { params: { limit: String(limit) } });
		return res.logs ?? [];
	},

	// Workers AI
	aiSummarize: (data: { subject: string; sender: string; body: string }) =>
		post<{
			summary: string;
			actionItems: string[];
			urgency: "low" | "medium" | "high";
			suggestedReplies: string[];
		}>("/api/v1/ai/summarize", data),
	aiDraft: (data: {
		mode: "new" | "reply" | "polish" | "shorter" | "formal";
		prompt?: string;
		subject?: string;
		currentDraft?: string;
		contextEmail?: { sender?: string; subject?: string; body?: string };
	}) => post<{ html: string; model: string }>("/api/v1/ai/draft", data),
};

export default api;
