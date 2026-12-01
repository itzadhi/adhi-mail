// Shared tool business logic for the AI Email Agent and MCP server.
// Backed by Cloudflare D1 (Database) so agent tools operate on the live mailbox store.

import type { EmailFull } from "./schemas";
import {
	buildQuotedReplyBlock,
	textToHtml,
	stripHtmlToText,
	generateMessageId,
	buildReferencesChain,
	buildThreadingHeaders,
} from "./email-helpers";
import { verifyDraft } from "./ai";
import { sendEmail } from "../email-sender";
import { Folders } from "../../shared/folders";
import { Database } from "../db/client";
import type { FolderRow, MessageRow } from "../db/types";
import type { Env } from "../types";

async function resolveMailbox(env: Env, mailboxIdOrEmail: string) {
	const db = new Database(env.DB);
	const row = await db.getMailboxById(mailboxIdOrEmail);
	return {
		db,
		mailboxId: row?.id ?? mailboxIdOrEmail,
		mailboxEmail: row?.email ?? mailboxIdOrEmail,
		row,
	};
}

async function resolveFolder(
	env: Env,
	db: Database,
	mailboxUuid: string,
	slugOrId: string,
): Promise<FolderRow | null> {
	const normalized = slugOrId === "drafts" ? Folders.DRAFT : slugOrId;
	const bySlug = await db.getFolderBySlug(mailboxUuid, normalized);
	if (bySlug) return bySlug;
	if (normalized === Folders.DRAFT) {
		const alt = await db.getFolderBySlug(mailboxUuid, "drafts");
		if (alt) return alt;
	}
	const direct = (await env.DB
		.prepare("SELECT * FROM folders WHERE mailbox_id = ?1 AND (id = ?2 OR slug = ?2)")
		.bind(mailboxUuid, slugOrId)
		.first()) as FolderRow | null;
	return direct;
}

function rowToEmail(row: MessageRow, folderSlug?: string): EmailFull & { snippet?: string; bodyText?: string; read: boolean } {
	return {
		id: row.id,
		folder_id: folderSlug || row.folder_id,
		subject: row.subject,
		sender: row.sender,
		recipient: row.recipient,
		date: row.date,
		body: row.body_html || row.body_text || "",
		bodyText: row.body_text || "",
		snippet: row.snippet || undefined,
		read: row.read === 1,
		starred: row.starred === 1,
		in_reply_to: row.in_reply_to,
		email_references: row.email_references_json,
		thread_id: row.thread_id,
		message_id: row.message_id_header,
		attachments: [],
	} as unknown as EmailFull & { snippet?: string; bodyText?: string; read: boolean };
}

async function saveD1Message(
	env: Env,
	db: Database,
	opts: {
		mailboxUuid: string;
		folderSlug: string;
		id: string;
		threadId: string;
		subject: string;
		sender: string;
		recipient: string;
		bodyHtml: string;
		inReplyTo: string | null;
		referencesJson: string | null;
		messageIdHeader?: string | null;
		read?: boolean;
	},
) {
	const now = new Date().toISOString();
	let folder = await resolveFolder(env, db, opts.mailboxUuid, opts.folderSlug);
	if (!folder) {
		const folderId = `${opts.mailboxUuid}_${opts.folderSlug}`;
		folder = {
			id: folderId,
			mailbox_id: opts.mailboxUuid,
			name: opts.folderSlug.charAt(0).toUpperCase() + opts.folderSlug.slice(1),
			slug: opts.folderSlug,
			is_system: 1,
			created_at: now,
		};
		await db.createFolder(folder);
	}

	const plain = stripHtmlToText(opts.bodyHtml).trim();
	const snippet = plain.slice(0, 180);

	await db.upsertThread({
		id: opts.threadId,
		mailbox_id: opts.mailboxUuid,
		subject: opts.subject,
		snippet,
		last_message_at: now,
		message_count: 1,
		is_read: opts.read ? 1 : 0,
		is_starred: 0,
		is_archived: 0,
		labels_json: "[]",
		created_at: now,
		updated_at: now,
	});

	await db.createMessage({
		id: opts.id,
		mailbox_id: opts.mailboxUuid,
		thread_id: opts.threadId,
		folder_id: folder.id,
		alias_id: null,
		message_id_header: opts.messageIdHeader ?? null,
		in_reply_to: opts.inReplyTo,
		email_references_json: opts.referencesJson,
		sender: opts.sender,
		sender_name: null,
		recipient: opts.recipient,
		cc: null,
		bcc: null,
		subject: opts.subject,
		snippet,
		body_text: plain,
		body_html: opts.bodyHtml,
		body_truncated: 0,
		read: opts.read ? 1 : 0,
		starred: 0,
		archived: 0,
		snoozed_until: null,
		dev_notification_type: null,
		dev_metadata_json: null,
		raw_headers_json: "{}",
		date: now,
		created_at: now,
	});
}

// ── list_mailboxes ─────────────────────────────────────────────────

export async function toolListMailboxes(env: Env) {
	const db = new Database(env.DB);
	const mailboxes = await db.listMailboxes();
	return mailboxes.map((m) => ({ id: m.id, email: m.email, name: m.name }));
}

// ── list_emails ────────────────────────────────────────────────────

export async function toolListEmails(
	env: Env,
	mailboxId: string,
	params: { folder: string; limit: number; page: number },
) {
	const { db, mailboxId: resolvedId } = await resolveMailbox(env, mailboxId);
	const folder = await resolveFolder(env, db, resolvedId, params.folder || Folders.INBOX);
	const limit = Math.min(Math.max(params.limit || 20, 1), 100);
	const offset = Math.max((params.page || 1) - 1, 0) * limit;

	const rows = await db.listMessages(resolvedId, folder?.id, limit, offset);
	return {
		emails: rows.map((r) => rowToEmail(r, folder?.slug || params.folder)),
		totalCount: rows.length,
		page: params.page || 1,
		limit,
	};
}

// ── get_email ──────────────────────────────────────────────────────

export async function toolGetEmail(
	env: Env,
	mailboxId: string,
	emailId: string,
) {
	const { db, mailboxId: resolvedId } = await resolveMailbox(env, mailboxId);
	const row = await db.getMessageById(emailId);
	if (!row || (row.mailbox_id !== resolvedId && row.mailbox_id !== mailboxId)) {
		return { error: "Email not found" };
	}
	return rowToEmail(row);
}

// ── get_thread ─────────────────────────────────────────────────────

export async function toolGetThread(
	env: Env,
	mailboxId: string,
	threadId: string,
) {
	const { mailboxId: resolvedId } = await resolveMailbox(env, mailboxId);
	const res = await env.DB
		.prepare("SELECT * FROM messages WHERE mailbox_id = ?1 AND thread_id = ?2 ORDER BY date ASC")
		.bind(resolvedId, threadId)
		.all();
	const rows = (res.results || []) as unknown as MessageRow[];
	return rows.map((r) => rowToEmail(r));
}

// ── search_emails ──────────────────────────────────────────────────

export async function toolSearchEmails(
	env: Env,
	mailboxId: string,
	params: { query: string; folder?: string },
) {
	const { db, mailboxId: resolvedId } = await resolveMailbox(env, mailboxId);
	let rows: MessageRow[] = [];
	try {
		rows = await db.searchMessages(resolvedId, params.query, 50);
	} catch {
		const pattern = `%${params.query.trim()}%`;
		const res = await env.DB
			.prepare(
				`SELECT * FROM messages
				 WHERE mailbox_id = ?1 AND (subject LIKE ?2 OR sender LIKE ?2 OR recipient LIKE ?2 OR body_text LIKE ?2)
				 ORDER BY date DESC LIMIT 50`,
			)
			.bind(resolvedId, pattern)
			.all();
		rows = (res.results || []) as unknown as MessageRow[];
	}

	if (params.folder) {
		const folder = await resolveFolder(env, db, resolvedId, params.folder);
		if (folder) {
			rows = rows.filter((r) => r.folder_id === folder.id);
		}
	}
	return rows.map((r) => rowToEmail(r, params.folder));
}

// ── draft_reply ────────────────────────────────────────────────────

export async function toolDraftReply(
	env: Env,
	mailboxId: string,
	params: {
		originalEmailId: string;
		to: string;
		subject: string;
		body: string;
		isPlainText?: boolean;
		runVerifyDraft?: boolean;
	},
): Promise<
	| { status: "draft_saved"; draftId: string; message: string; draft: Record<string, string> }
	| { error: string }
> {
	const { db, mailboxId: resolvedId, mailboxEmail } = await resolveMailbox(env, mailboxId);

	let processedBody = params.body.trim();
	if (params.runVerifyDraft) {
		const sanitized = await verifyDraft(env.AI, processedBody);
		if (sanitized) processedBody = sanitized;
	}

	if (params.isPlainText) {
		processedBody = textToHtml(processedBody);
	}

	const draftId = crypto.randomUUID();
	const originalRow = await db.getMessageById(params.originalEmailId);
	const original = originalRow ? rowToEmail(originalRow) : null;
	const threadId = original?.thread_id || params.originalEmailId;

	const quotedBlock = original
		? buildQuotedReplyBlock({
				date: original.date,
				sender: original.sender || params.to,
				body: original.body ?? undefined,
			})
		: "";
	const bodyHtml = processedBody + quotedBlock;

	await saveD1Message(env, db, {
		mailboxUuid: resolvedId,
		folderSlug: Folders.DRAFT,
		id: draftId,
		threadId,
		subject: params.subject,
		sender: mailboxEmail.toLowerCase(),
		recipient: params.to.toLowerCase(),
		bodyHtml,
		inReplyTo: params.originalEmailId,
		referencesJson: null,
		read: true,
	});

	return {
		status: "draft_saved",
		draftId,
		message: "Draft saved to Drafts folder. Review it and confirm to send.",
		draft: {
			originalEmailId: params.originalEmailId,
			to: params.to,
			subject: params.subject,
			body: params.isPlainText ? params.body.trim() : bodyHtml,
		},
	};
}

// ── draft_email (new email, not a reply) ───────────────────────────

export async function toolDraftEmail(
	env: Env,
	mailboxId: string,
	params: {
		to: string;
		subject: string;
		body: string;
		isPlainText?: boolean;
		runVerifyDraft?: boolean;
		in_reply_to?: string;
		thread_id?: string;
	},
): Promise<
	| { status: string; draftId: string; threadId?: string; message: string; draft?: Record<string, string> }
	| { error: string }
> {
	const { db, mailboxId: resolvedId, mailboxEmail } = await resolveMailbox(env, mailboxId);

	let processedBody = params.body.trim();
	if (params.runVerifyDraft) {
		const sanitized = await verifyDraft(env.AI, processedBody);
		if (sanitized) processedBody = sanitized;
	}

	if (params.isPlainText) {
		processedBody = textToHtml(processedBody);
	}

	const draftId = crypto.randomUUID();
	let resolvedThreadId = params.thread_id;
	if (!resolvedThreadId && params.in_reply_to) {
		const original = await db.getMessageById(params.in_reply_to);
		resolvedThreadId = original?.thread_id || params.in_reply_to;
	}
	if (!resolvedThreadId) {
		resolvedThreadId = draftId;
	}

	await saveD1Message(env, db, {
		mailboxUuid: resolvedId,
		folderSlug: Folders.DRAFT,
		id: draftId,
		threadId: resolvedThreadId,
		subject: params.subject,
		sender: mailboxEmail.toLowerCase(),
		recipient: (params.to || "").toLowerCase(),
		bodyHtml: processedBody,
		inReplyTo: params.in_reply_to || null,
		referencesJson: null,
		read: true,
	});

	return {
		status: "draft_saved",
		draftId,
		threadId: resolvedThreadId,
		message: "Draft saved to Drafts folder. Review it and confirm to send.",
		draft: {
			to: params.to,
			subject: params.subject,
			body: params.isPlainText ? params.body.trim() : processedBody,
		},
	};
}

// ── update_draft ───────────────────────────────────────────────────

export async function toolUpdateDraft(
	env: Env,
	mailboxId: string,
	params: {
		draftId: string;
		to?: string;
		subject?: string;
		bodyHtml?: string;
	},
): Promise<
	| { status: string; newDraftId: string; oldDraftId: string; message: string }
	| { error: string }
> {
	const { db, mailboxId: resolvedId, mailboxEmail } = await resolveMailbox(env, mailboxId);
	const oldDraft = await db.getMessageById(params.draftId);
	if (!oldDraft || oldDraft.mailbox_id !== resolvedId) {
		return { error: "Draft not found" };
	}

	const newDraftId = crypto.randomUUID();
	const rawBody = params.bodyHtml ?? oldDraft.body_html ?? oldDraft.body_text ?? "";
	const verifiedBody = (await verifyDraft(env.AI, rawBody)) || rawBody;

	await db.deleteMessage(params.draftId);
	await saveD1Message(env, db, {
		mailboxUuid: resolvedId,
		folderSlug: Folders.DRAFT,
		id: newDraftId,
		threadId: oldDraft.thread_id || newDraftId,
		subject: params.subject ?? oldDraft.subject,
		sender: mailboxEmail.toLowerCase(),
		recipient: (params.to ?? oldDraft.recipient).toLowerCase(),
		bodyHtml: verifiedBody,
		inReplyTo: oldDraft.in_reply_to || null,
		referencesJson: oldDraft.email_references_json || null,
		read: true,
	});

	return {
		status: "draft_updated",
		newDraftId,
		oldDraftId: params.draftId,
		message: "Draft updated in Drafts folder.",
	};
}

// ── mark_email_read ────────────────────────────────────────────────

export async function toolMarkEmailRead(
	env: Env,
	_mailboxId: string,
	emailId: string,
	read: boolean,
) {
	const db = new Database(env.DB);
	await db.updateMessage(emailId, { read: read ? 1 : 0 });
	return { status: "updated", emailId, read };
}

// ── move_email ─────────────────────────────────────────────────────

export async function toolMoveEmail(
	env: Env,
	mailboxId: string,
	emailId: string,
	folderId: string,
) {
	const { db, mailboxId: resolvedId } = await resolveMailbox(env, mailboxId);
	const targetFolder = await resolveFolder(env, db, resolvedId, folderId);
	if (!targetFolder) {
		return { error: `Folder '${folderId}' not found` };
	}
	await db.updateMessage(emailId, { folder_id: targetFolder.id });
	return { status: "moved", emailId, folder: targetFolder.slug };
}

// ── discard_draft ──────────────────────────────────────────────────

export async function toolDiscardDraft(
	env: Env,
	mailboxId: string,
	draftId: string,
) {
	const { db, mailboxId: resolvedId } = await resolveMailbox(env, mailboxId);
	const email = await db.getMessageById(draftId);
	if (!email || email.mailbox_id !== resolvedId) {
		return { error: "Draft not found" };
	}
	const draftFolder = await resolveFolder(env, db, resolvedId, Folders.DRAFT);
	if (draftFolder && email.folder_id !== draftFolder.id) {
		return { error: "Cannot discard: email is not a draft" };
	}
	await db.deleteMessage(draftId);
	return { status: "discarded", draftId };
}

// ── delete_email ───────────────────────────────────────────────────

export async function toolDeleteEmail(
	env: Env,
	mailboxId: string,
	emailId: string,
) {
	const { db, mailboxId: resolvedId } = await resolveMailbox(env, mailboxId);
	const existing = await db.getMessageById(emailId);
	if (!existing || existing.mailbox_id !== resolvedId) {
		return { error: "Email not found", emailId };
	}
	await db.deleteMessage(emailId);
	return { status: "deleted", emailId };
}

// ── send_reply ─────────────────────────────────────────────────────

export async function toolSendReply(
	env: Env,
	mailboxId: string,
	params: {
		originalEmailId: string;
		to: string;
		subject: string;
		bodyHtml: string;
	},
): Promise<
	| { status: "sent"; messageId: string; message: string }
	| { error: string }
> {
	const { db, mailboxId: resolvedId, mailboxEmail } = await resolveMailbox(env, mailboxId);
	const originalRow = await db.getMessageById(params.originalEmailId);
	if (!originalRow || originalRow.mailbox_id !== resolvedId) {
		return { error: "Original email not found" };
	}

	const originalEmail = rowToEmail(originalRow);
	const { originalMsgId, references, threadId } = buildReferencesChain(originalEmail);
	const fromDomain = mailboxEmail.split("@")[1];
	if (!fromDomain) throw new Error("Invalid mailbox email address");
	const { messageId, outgoingMessageId } = generateMessageId(fromDomain);

	const sanitizedBody = (await verifyDraft(env.AI, params.bodyHtml)) || params.bodyHtml;
	const quotedBlock = buildQuotedReplyBlock({
		date: originalEmail.date,
		sender: originalEmail.sender || params.to,
		body: originalEmail.body ?? undefined,
	});
	const fullBodyHtml = sanitizedBody + quotedBlock;

	try {
		await sendEmail(env.EMAIL, {
			to: params.to,
			from: mailboxEmail,
			subject: params.subject,
			html: fullBodyHtml,
			headers: buildThreadingHeaders(originalMsgId, references),
		});
	} catch (e) {
		console.error("Email send failed:", (e as Error).message);
		return { error: `Failed to send reply: ${(e as Error).message}` };
	}

	await saveD1Message(env, db, {
		mailboxUuid: resolvedId,
		folderSlug: Folders.SENT,
		id: messageId,
		threadId,
		subject: params.subject,
		sender: mailboxEmail.toLowerCase(),
		recipient: params.to.toLowerCase(),
		bodyHtml: fullBodyHtml,
		inReplyTo: originalMsgId,
		referencesJson: references.length > 0 ? JSON.stringify(references) : null,
		messageIdHeader: outgoingMessageId,
		read: true,
	});

	return { status: "sent", messageId, message: `Reply sent to ${params.to}` };
}

// ── send_email ─────────────────────────────────────────────────────

export async function toolSendEmail(
	env: Env,
	mailboxId: string,
	params: {
		to: string;
		subject: string;
		bodyHtml: string;
	},
): Promise<
	| { status: "sent"; messageId: string; message: string }
	| { error: string }
> {
	const { db, mailboxId: resolvedId, mailboxEmail } = await resolveMailbox(env, mailboxId);
	const fromDomain = mailboxEmail.split("@")[1];
	if (!fromDomain) throw new Error("Invalid mailbox email address");
	const { messageId, outgoingMessageId } = generateMessageId(fromDomain);

	const sanitizedBody = (await verifyDraft(env.AI, params.bodyHtml)) || params.bodyHtml;

	try {
		await sendEmail(env.EMAIL, {
			to: params.to,
			from: mailboxEmail,
			subject: params.subject,
			html: sanitizedBody,
		});
	} catch (e) {
		console.error("Email send failed:", (e as Error).message);
		return { error: `Failed to send email: ${(e as Error).message}` };
	}

	await saveD1Message(env, db, {
		mailboxUuid: resolvedId,
		folderSlug: Folders.SENT,
		id: messageId,
		threadId: messageId,
		subject: params.subject,
		sender: mailboxEmail.toLowerCase(),
		recipient: params.to.toLowerCase(),
		bodyHtml: sanitizedBody,
		inReplyTo: null,
		referencesJson: null,
		messageIdHeader: outgoingMessageId,
		read: true,
	});

	return { status: "sent", messageId, message: `Email sent to ${params.to}` };
}
