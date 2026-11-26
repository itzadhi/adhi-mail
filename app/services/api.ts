// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import type { Email, Folder, Mailbox } from "~/types";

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
	// Config
	getConfig: () =>
		get<{ domains: string[]; emailAddresses: string[] }>("/api/v1/config"),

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
};

export default api;
