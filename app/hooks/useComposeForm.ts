// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { useKumoToastManager } from "@cloudflare/kumo";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
	buildQuotedReplyBlock,
	escapeHtml,
	formatComposeDate,
	getSignatureBlock,
	htmlToPlainText,
	splitEmailList,
	stripHtml,
	toEmailListValue,
} from "~/lib/utils";
import api from "~/services/api";
import { useDeleteEmail, useForwardEmail, useReplyToEmail, useSaveDraft, useSendEmail } from "~/queries/emails";
import { useMailbox } from "~/queries/mailboxes";
import { useUIStore } from "~/hooks/useUIStore";

export interface ComposeAttachment {
	id: string;
	filename: string;
	mimetype: string;
	size: number;
	contentBase64: string;
	disposition: "attachment" | "inline";
}

function appendUniqueAddress(
	addresses: string[],
	seen: Set<string>,
	address: string,
	exclude?: string,
) {
	const trimmed = address.trim();
	if (!trimmed) return;
	const normalized = trimmed.toLowerCase();
	if (normalized === exclude || seen.has(normalized)) return;
	seen.add(normalized);
	addresses.push(trimmed);
}

interface ComposeFormFields {
	to: string;
	cc: string;
	bcc: string;
	showCcBcc: boolean;
	subject: string;
	body: string;
}

const EMPTY_FIELDS: ComposeFormFields = {
	to: "",
	cc: "",
	bcc: "",
	showCcBcc: false,
	subject: "",
	body: "",
};

function getPrefixedSubject(subject: string, prefix: "Re" | "Fwd") {
	const expectedPrefix = `${prefix}: `;
	return subject.startsWith(expectedPrefix) ? subject : `${expectedPrefix}${subject}`;
}

function buildForwardBody(
	original: NonNullable<ReturnType<typeof useUIStore.getState>["composeOptions"]["originalEmail"]>,
	sigBlock: string,
) {
	const safeSender = escapeHtml(original.sender);
	const safeSubject = escapeHtml(original.subject);
	const safeBody = escapeHtml(stripHtml(original.body || "")).replace(/\n/g, "<br>");

	return `<p><br></p>${sigBlock ? `${sigBlock}<br>` : ""}<div style="border: 1px solid #444; padding: 1em; margin: 1em 0;"><strong>Forwarded message:</strong><br><strong>From:</strong> ${safeSender}<br><strong>Date:</strong> ${formatComposeDate(original.date)}<br><strong>Subject:</strong> ${safeSubject}<br><br>${safeBody}</div>`;
}

function buildReplyAllFields(
	original: NonNullable<ReturnType<typeof useUIStore.getState>["composeOptions"]["originalEmail"]>,
	selfAddress?: string,
) {
	const toRecipients: string[] = [];
	const toSeen = new Set<string>();
	appendUniqueAddress(toRecipients, toSeen, original.sender, selfAddress);

	for (const recipient of splitEmailList(original.recipient)) {
		appendUniqueAddress(toRecipients, toSeen, recipient, selfAddress);
	}

	const ccRecipients: string[] = [];
	const ccSeen = new Set<string>();
	for (const recipient of splitEmailList(original.cc)) {
		const normalized = recipient.toLowerCase();
		if (normalized === selfAddress || toSeen.has(normalized) || ccSeen.has(normalized)) continue;
		ccSeen.add(normalized);
		ccRecipients.push(recipient);
	}

	return {
		to: toRecipients.join(", "),
		cc: ccRecipients.join(", "),
		showCcBcc: ccRecipients.length > 0,
	};
}

function buildInitialComposeFields(
	composeOptions: ReturnType<typeof useUIStore.getState>["composeOptions"],
	mailboxEmail: string | undefined,
	sigBlock: string,
): ComposeFormFields {
	const { draftEmail: draft, originalEmail: original, mode } = composeOptions;

	if (draft) {
		return {
			to: draft.recipient || "",
			cc: draft.cc || "",
			bcc: draft.bcc || "",
			showCcBcc: Boolean(draft.cc || draft.bcc),
			subject: draft.subject || "",
			body: draft.body || "",
		};
	}

	if (!original) {
		return {
			...EMPTY_FIELDS,
			body: sigBlock ? `<p><br></p>${sigBlock}` : "",
		};
	}

	if (mode === "reply") {
		return {
			...EMPTY_FIELDS,
			to: original.sender,
			subject: getPrefixedSubject(original.subject, "Re"),
			body: `<p><br></p>${sigBlock ? `${sigBlock}<br>` : ""}${buildQuotedReplyBlock(original.date, original.sender, original.body || "")}`,
		};
	}

	if (mode === "reply-all") {
		const recipients = buildReplyAllFields(original, mailboxEmail?.toLowerCase());
		return {
			...EMPTY_FIELDS,
			...recipients,
			subject: getPrefixedSubject(original.subject, "Re"),
			body: `<p><br></p>${sigBlock ? `${sigBlock}<br>` : ""}${buildQuotedReplyBlock(original.date, original.sender, original.body || "")}`,
		};
	}

	if (mode === "forward") {
		return {
			...EMPTY_FIELDS,
			subject: getPrefixedSubject(original.subject, "Fwd"),
			body: buildForwardBody(original, sigBlock),
		};
	}

	return {
		...EMPTY_FIELDS,
		body: sigBlock ? `<p><br></p>${sigBlock}` : "",
	};
}

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB KV limit

export function useComposeForm(mailboxId?: string, _folder?: string) {
	const toastManager = useKumoToastManager();
	const { composeOptions, closePanel, closeCompose } = useUIStore();
	const { data: currentMailbox } = useMailbox(mailboxId);
	const sendEmailMutation = useSendEmail();
	const saveDraftMutation = useSaveDraft();
	const replyMutation = useReplyToEmail();
	const forwardMutation = useForwardEmail();
	const deleteEmailMutation = useDeleteEmail();

	const [to, setTo] = useState("");
	const [cc, setCc] = useState("");
	const [bcc, setBcc] = useState("");
	const [fromEmail, setFromEmail] = useState("");
	const [showCcBcc, setShowCcBcc] = useState(false);
	const [subject, setSubject] = useState("");
	const [body, setBody] = useState("");
	const [attachments, setAttachments] = useState<ComposeAttachment[]>([]);
	const [aliases, setAliases] = useState<{ aliasEmail: string; name: string }[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [isSavingDraft, setIsSavingDraft] = useState(false);
	const [isSending, setIsSending] = useState(false);
	const [isAiBusy, setIsAiBusy] = useState(false);
	const lastInitializedOptionsRef = useRef<typeof composeOptions | null>(null);
	const isDraftEdit = !!composeOptions.draftEmail;

	useEffect(() => {
		if (!mailboxId) return;
		api.listAliases(mailboxId)
			.then((list) => setAliases(list.filter((a) => a.isActive)))
			.catch(() => {});
	}, [mailboxId]);

	useEffect(() => {
		if (currentMailbox?.email && !fromEmail) {
			setFromEmail(currentMailbox.email);
		}
	}, [currentMailbox?.email, fromEmail]);

	const formTitle = useMemo(() => {
		if (isDraftEdit) return "Edit Draft";
		switch (composeOptions.mode) {
			case "reply": return "Reply";
			case "reply-all": return "Reply All";
			case "forward": return "Forward";
			default: return "New Message";
		}
	}, [composeOptions.mode, isDraftEdit]);

	const sigBlock = useMemo(() => getSignatureBlock(currentMailbox?.settings), [currentMailbox]);

	useEffect(() => {
		if (lastInitializedOptionsRef.current === composeOptions) return;
		lastInitializedOptionsRef.current = composeOptions;

		const initialFields = buildInitialComposeFields(
			composeOptions,
			currentMailbox?.email,
			sigBlock,
		);
		setError(null);
		setTo(initialFields.to);
		setCc(initialFields.cc);
		setBcc(initialFields.bcc);
		setShowCcBcc(initialFields.showCcBcc);
		setSubject(initialFields.subject);
		setBody(initialFields.body);
		setAttachments([]);
	}, [composeOptions, currentMailbox?.email, sigBlock]);

	const addFiles = async (fileList: FileList | File[]) => {
		const files = Array.from(fileList);
		for (const file of files) {
			if (file.size > MAX_ATTACHMENT_BYTES) {
				toastManager.add({
					title: `${file.name} exceeds the 5 MB attachment limit`,
					variant: "error",
				});
				continue;
			}
			const base64 = await new Promise<string>((resolve) => {
				const reader = new FileReader();
				reader.onload = () => {
					const raw = typeof reader.result === "string" ? reader.result : "";
					resolve(raw.includes(",") ? raw.split(",")[1] : raw);
				};
				reader.onerror = () => resolve("");
				reader.readAsDataURL(file);
			});
			if (base64) {
				setAttachments((prev) => [
					...prev,
					{
						id: crypto.randomUUID(),
						filename: file.name,
						mimetype: file.type || "application/octet-stream",
						size: file.size,
						contentBase64: base64,
						disposition: "attachment",
					},
				]);
			}
		}
	};

	const removeAttachment = (id: string) => {
		setAttachments((prev) => prev.filter((a) => a.id !== id));
	};

	const handleAiAssist = async (
		mode: "new" | "reply" | "polish" | "shorter" | "formal",
		promptText?: string,
	) => {
		setIsAiBusy(true);
		setError(null);
		try {
			const res = await api.aiDraft({
				mode,
				prompt: promptText,
				subject,
				currentDraft: body,
				contextEmail: composeOptions.originalEmail
					? {
							sender: composeOptions.originalEmail.sender,
							subject: composeOptions.originalEmail.subject,
							body: composeOptions.originalEmail.body || "",
						}
					: undefined,
			});
			if (res.html) {
				setBody(res.html);
				toastManager.add({ title: "AI draft applied" });
			}
		} catch (err) {
			toastManager.add({
				title: err instanceof Error ? err.message : "AI assist failed",
				variant: "error",
			});
		} finally {
			setIsAiBusy(false);
		}
	};

	const handleSaveDraft = async () => {
		if (!mailboxId || isSending) return;
		setIsSavingDraft(true);
		setError(null);
		try {
			await saveDraftMutation.mutateAsync({
				mailboxId,
				draft: {
					to,
					cc: cc || undefined,
					bcc: bcc || undefined,
					subject,
					body,
					in_reply_to: composeOptions.originalEmail?.id || composeOptions.draftEmail?.in_reply_to || undefined,
					thread_id: composeOptions.originalEmail?.thread_id || composeOptions.draftEmail?.thread_id || undefined,
					draft_id: composeOptions.draftEmail?.id || undefined,
				},
			});
			toastManager.add({ title: "Draft saved!" });
		} catch (err: unknown) {
			const message = (err instanceof Error ? err.message : null) || "Failed to save draft.";
			setError(message);
			toastManager.add({ title: message, variant: "error" });
		} finally {
			setIsSavingDraft(false);
		}
	};

	const handleSend = async (
		e: FormEvent,
		onClose: () => void,
		sendOpts?: {
			scheduledAt?: string;
			label?: string;
			confidential?: { expiresInHours: number; passcode?: string } | null;
			plainTextMode?: boolean;
		},
	) => {
		e.preventDefault();
		if (isSending) return;
		setError(null);
		if (!currentMailbox || !mailboxId) { setError("No mailbox selected."); return; }
		const toRecipients = splitEmailList(to);
		if (toRecipients.length === 0) { setError("Add at least one recipient."); return; }

		const ccRecipients = splitEmailList(cc);
		const bccRecipients = splitEmailList(bcc);
		const fromName = currentMailbox.settings?.fromName || currentMailbox.name;
		const chosenFrom = fromEmail || currentMailbox.email;
		const from = fromName && fromName !== chosenFrom ? { email: chosenFrom, name: fromName } : chosenFrom;

		const plainBody = htmlToPlainText(body);
		const htmlPayload = sendOpts?.plainTextMode
			? `<pre style="font-family:system-ui,sans-serif;white-space:pre-wrap;margin:0">${escapeHtml(plainBody)}</pre>`
			: body;

		const emailData = {
			to: toEmailListValue(toRecipients),
			cc: toEmailListValue(ccRecipients),
			bcc: toEmailListValue(bccRecipients),
			from,
			subject: subject || "(no subject)",
			html: htmlPayload,
			text: plainBody,
			scheduledAt: sendOpts?.scheduledAt || undefined,
			label: sendOpts?.label || undefined,
			confidential: sendOpts?.confidential || undefined,
			attachments: attachments.map((a) => ({
				filename: a.filename,
				mimetype: a.mimetype,
				contentBase64: a.contentBase64,
				disposition: a.disposition,
			})),
		};

		const draftId = composeOptions.draftEmail?.id;
		const mode = composeOptions.mode;
		const originalId = composeOptions.originalEmail?.id || composeOptions.draftEmail?.in_reply_to;
		setIsSending(true);
		try {
			if ((mode === "reply" || mode === "reply-all") && originalId) {
				await replyMutation.mutateAsync({ mailboxId, emailId: originalId, email: emailData });
			} else if (mode === "forward" && originalId) {
				await forwardMutation.mutateAsync({ mailboxId, emailId: originalId, email: emailData });
			} else {
				await sendEmailMutation.mutateAsync({ mailboxId, email: emailData });
			}
			if (draftId) deleteEmailMutation.mutate({ mailboxId, id: draftId });
			toastManager.add({
				title: sendOpts?.scheduledAt
					? `Scheduled for ${new Date(sendOpts.scheduledAt).toLocaleString()}`
					: "Email sent!",
			});
			onClose();
		} catch (err: unknown) {
			const message = (err instanceof Error ? err.message : null) || "Failed to send email.";
			setError(message);
			toastManager.add({ title: message, variant: "error" });
		} finally {
			setIsSending(false);
		}
	};

	return {
		to, setTo,
		cc, setCc,
		bcc, setBcc,
		fromEmail, setFromEmail,
		aliases,
		showCcBcc, setShowCcBcc,
		subject, setSubject,
		body, setBody,
		attachments, addFiles, removeAttachment,
		error, setError,
		isSavingDraft,
		isSending,
		isAiBusy, handleAiAssist,
		formTitle,
		handleSaveDraft,
		handleSend,
		closeCompose,
		closePanel,
	};
}
