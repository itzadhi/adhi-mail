// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { DurableObject } from "cloudflare:workers";
import type { Env } from "../types";

export interface MailboxRecord {
	email: string;
	name: string;
	settings: Record<string, unknown>;
}

export interface ApiKeyRecord {
	id: string;
	email: string;
	hash: string;
	createdAt: string;
}

export const DEFAULT_MAILBOX_SETTINGS = {
	fromName: "",
	avatarUrl: "/adhi-logo.png",
	theme: "adhi" as const,
	forwarding: { enabled: false, email: "" },
	signature: { enabled: false, text: "" },
	autoReply: { enabled: false, subject: "", message: "" },
};

export function withMailboxDefaults(record: MailboxRecord): MailboxRecord {
	const settings = record.settings ?? {};
	return {
		...record,
		settings: {
			...DEFAULT_MAILBOX_SETTINGS,
			...settings,
			fromName: settings.fromName || record.name,
			avatarUrl: settings.avatarUrl || DEFAULT_MAILBOX_SETTINGS.avatarUrl,
			theme: DEFAULT_MAILBOX_SETTINGS.theme,
		},
	};
}

/** Mailbox metadata directory backed by Durable Object storage. */
export class MailboxDirectory extends DurableObject<Env> {
	private key(email: string) {
		return `mailbox:${email.toLowerCase()}`;
	}

	async list(): Promise<MailboxRecord[]> {
		const records = await this.ctx.storage.list<MailboxRecord>({ prefix: "mailbox:" });
		return [...records.values()].sort((a, b) => a.email.localeCompare(b.email));
	}

	async get(email: string): Promise<MailboxRecord | null> {
		return (await this.ctx.storage.get<MailboxRecord>(this.key(email))) ?? null;
	}

	async put(record: MailboxRecord): Promise<void> {
		// Normalize at the storage boundary so every creation/update path gets
		// the product avatar, including API clients that omit settings.avatarUrl.
		await this.ctx.storage.put(this.key(record.email), withMailboxDefaults(record));
	}

	/** Persist current product defaults for records created before branding existed. */
	async ensureDefaults(): Promise<void> {
		const migrationKey = "migration:adhi-logo-v1";
		if (!(await this.ctx.storage.get<boolean>(migrationKey))) {
			const records = await this.ctx.storage.list<MailboxRecord>({ prefix: "mailbox:" });
			for (const [key, value] of records) {
				const normalized = withMailboxDefaults({
					...value,
					settings: { ...value.settings, avatarUrl: DEFAULT_MAILBOX_SETTINGS.avatarUrl },
				});
				await this.ctx.storage.put(key, normalized);
			}
			await this.ctx.storage.put(migrationKey, true);
		}
		const records = await this.ctx.storage.list<MailboxRecord>({ prefix: "mailbox:" });
		for (const [key, value] of records) {
			const normalized = withMailboxDefaults(value);
			if (JSON.stringify(normalized) !== JSON.stringify(value)) {
				await this.ctx.storage.put(key, normalized);
			}
		}
	}

	async delete(email: string): Promise<boolean> {
		return this.ctx.storage.delete(this.key(email));
	}

	async putLoginOtp(email: string, record: { hash: string; expiresAt: number; attempts: number; lastSentAt: number }): Promise<void> {
		await this.ctx.storage.put(`auth:otp:${email.toLowerCase()}`, record);
	}

	async getLoginOtp(email: string): Promise<{ hash: string; expiresAt: number; attempts: number; lastSentAt: number } | null> {
		return (await this.ctx.storage.get(`auth:otp:${email.toLowerCase()}`)) ?? null;
	}

	async deleteLoginOtp(email: string): Promise<boolean> {
		return this.ctx.storage.delete(`auth:otp:${email.toLowerCase()}`);
	}

	async putApiKey(record: ApiKeyRecord): Promise<void> {
		await this.ctx.storage.put(`auth:api-key:${record.id}`, record);
		await this.ctx.storage.put(`auth:api-key-hash:${record.hash}`, record.id);
	}

	async listApiKeys(email: string): Promise<Omit<ApiKeyRecord, "hash">[]> {
		const records = await this.ctx.storage.list<ApiKeyRecord>({ prefix: "auth:api-key:" });
		return [...records.values()]
			.filter((record) => record.email.toLowerCase() === email.toLowerCase())
			.map(({ hash: _hash, ...safe }) => safe);
	}

	async getApiKeyByHash(hash: string): Promise<ApiKeyRecord | null> {
		const id = await this.ctx.storage.get<string>(`auth:api-key-hash:${hash}`);
		return id ? (await this.ctx.storage.get<ApiKeyRecord>(`auth:api-key:${id}`)) ?? null : null;
	}

	async deleteApiKey(id: string, email: string): Promise<boolean> {
		const key = await this.ctx.storage.get<ApiKeyRecord>(`auth:api-key:${id}`);
		if (!key || key.email.toLowerCase() !== email.toLowerCase()) return false;
		await this.ctx.storage.delete(`auth:api-key:${id}`);
		await this.ctx.storage.delete(`auth:api-key-hash:${key.hash}`);
		return true;
	}
}
