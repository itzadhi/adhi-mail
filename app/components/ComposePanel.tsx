// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Banner, Button, Input } from "@cloudflare/kumo";
import {
	FloppyDiskIcon,
	PaperclipIcon,
	PaperPlaneTiltIcon,
	SparkleIcon,
	XIcon,
} from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { useParams } from "react-router";
import { useComposeForm } from "~/hooks/useComposeForm";
import { formatBytes } from "~/lib/utils";
import { useMailbox } from "~/queries/mailboxes";
import RichTextEditor from "./RichTextEditor";

export default function ComposePanel() {
	const { mailboxId, folder } = useParams<{
		mailboxId: string;
		folder: string;
	}>();
	const { data: currentMailbox } = useMailbox(mailboxId);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [aiPrompt, setAiPrompt] = useState("");
	const [showAiBar, setShowAiBar] = useState(false);

	const {
		to, setTo,
		cc, setCc,
		bcc, setBcc,
		fromEmail, setFromEmail,
		aliases,
		showCcBcc, setShowCcBcc,
		subject, setSubject,
		body, setBody,
		attachments, addFiles, removeAttachment,
		error,
		isSavingDraft,
		isSending,
		isAiBusy, handleAiAssist,
		formTitle,
		handleSaveDraft,
		handleSend,
		closeCompose,
		closePanel,
	} = useComposeForm(mailboxId, folder);

	return (
		<div
			className="flex flex-col h-full bg-kumo-base"
			onDragOver={(e) => e.preventDefault()}
			onDrop={(e) => {
				e.preventDefault();
				if (e.dataTransfer.files?.length) {
					void addFiles(e.dataTransfer.files);
				}
			}}
		>
			<div className="flex items-center justify-between px-4 py-3 border-b border-white/15 shrink-0 md:px-6">
				<h2 className="text-base font-semibold text-white">{formTitle}</h2>
				<div className="flex items-center gap-2">
					<button
						type="button"
						onClick={() => setShowAiBar((v) => !v)}
						className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
							showAiBar
								? "border-violet-400/60 bg-violet-600/30 text-white"
								: "border-white/15 bg-white/10 hover:bg-white/15 text-zinc-200"
						}`}
					>
						<SparkleIcon size={14} className="text-violet-300" />
						<span>AI Write</span>
					</button>
					<Button
						type="button"
						variant="ghost"
						shape="square"
						size="sm"
						icon={<XIcon size={18} />}
						onClick={closeCompose}
						disabled={isSending}
						aria-label="Close compose"
					/>
				</div>
			</div>

			<form
				onSubmit={(e) => handleSend(e, closePanel)}
				className="flex flex-col flex-1 min-h-0 overflow-y-auto"
			>
				<div className="p-4 md:p-6 space-y-4">
					{error && <Banner variant="error" text={error} />}

					<div className="space-y-3">
						{aliases.length > 0 && (
							<div className="flex items-center gap-2">
								<label className="text-xs font-medium text-zinc-300 w-14 shrink-0">
									From
								</label>
								<select
									value={fromEmail || currentMailbox?.email || ""}
									onChange={(e) => setFromEmail(e.target.value)}
									className="flex-1 rounded-lg border border-white/20 bg-zinc-900 px-3 py-1.5 text-sm text-white"
								>
									{currentMailbox?.email && (
										<option value={currentMailbox.email}>{currentMailbox.email}</option>
									)}
									{aliases.map((a) => (
										<option key={a.aliasEmail} value={a.aliasEmail}>
											{a.aliasEmail} ({a.name})
										</option>
									))}
								</select>
							</div>
						)}

						<div className="flex items-center gap-2">
							<label className="text-xs font-medium text-zinc-300 w-14 shrink-0">To</label>
							<div className="flex-1 flex items-center gap-2 min-w-0">
								<Input
									type="text"
									placeholder="recipient@example.com"
									size="sm"
									value={to}
									onChange={(e) => setTo(e.target.value)}
									required
								/>
								{!showCcBcc && (
									<button
										type="button"
										onClick={() => setShowCcBcc(true)}
										className="shrink-0 text-xs text-violet-300 hover:text-violet-200 font-medium cursor-pointer"
									>
										CC / BCC
									</button>
								)}
							</div>
						</div>

						{showCcBcc && (
							<>
								<div className="flex items-center gap-2">
									<label className="text-xs font-medium text-zinc-300 w-14 shrink-0">CC</label>
									<div className="flex-1">
										<Input
											type="text"
											size="sm"
											value={cc}
											onChange={(e) => setCc(e.target.value)}
											placeholder="Separate multiple addresses with commas"
										/>
									</div>
								</div>
								<div className="flex items-center gap-2">
									<label className="text-xs font-medium text-zinc-300 w-14 shrink-0">BCC</label>
									<div className="flex-1">
										<Input
											type="text"
											size="sm"
											value={bcc}
											onChange={(e) => setBcc(e.target.value)}
											placeholder="Separate multiple addresses with commas"
										/>
									</div>
								</div>
							</>
						)}

						<div className="flex items-center gap-2">
							<label className="text-xs font-medium text-zinc-300 w-14 shrink-0">
								Subject
							</label>
							<div className="flex-1">
								<Input
									type="text"
									placeholder="Email subject"
									size="sm"
									value={subject}
									onChange={(e) => setSubject(e.target.value)}
									required
								/>
							</div>
						</div>
					</div>

					{/* Seamless Inline AI Writing Assistant */}
					{showAiBar && (
						<div className="rounded-xl border border-violet-400/35 bg-violet-950/35 p-3 space-y-2.5">
							<div className="flex items-center gap-2">
								<input
									type="text"
									value={aiPrompt}
									onChange={(e) => setAiPrompt(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											e.preventDefault();
											void handleAiAssist(
												formTitle.includes("Reply") ? "reply" : "new",
												aiPrompt,
											);
										}
									}}
									placeholder="Tell AI what to write (e.g. Confirm receipt and ask for timeline)..."
									className="flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white"
								/>
								<Button
									type="button"
									variant="primary"
									size="sm"
									loading={isAiBusy}
									icon={<SparkleIcon size={13} />}
									onClick={() =>
										void handleAiAssist(
											formTitle.includes("Reply") ? "reply" : "new",
											aiPrompt,
										)
									}
								>
									Generate
								</Button>
							</div>
							<div className="flex flex-wrap items-center gap-1.5">
								<span className="text-[11px] text-zinc-300 mr-1">Quick refine:</span>
								{(
									[
										["reply", "Smart Reply"],
										["polish", "Polish"],
										["shorter", "Make Shorter"],
										["formal", "Formal Tone"],
									] as const
								).map(([mode, label]) => (
									<button
										key={mode}
										type="button"
										disabled={isAiBusy}
										onClick={() => void handleAiAssist(mode)}
										className="rounded-md border border-white/15 bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[11px] text-white cursor-pointer"
									>
										{label}
									</button>
								))}
							</div>
						</div>
					)}

					<div className="rounded-lg overflow-hidden">
						<RichTextEditor value={body} onChange={setBody} />
					</div>

					{/* Attached Files List */}
					{attachments.length > 0 && (
						<div className="flex flex-wrap gap-2">
							{attachments.map((att) => (
								<div
									key={att.id}
									className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs text-white"
								>
									<PaperclipIcon size={13} className="text-violet-300" />
									<span className="truncate max-w-[160px] font-medium">{att.filename}</span>
									<span className="text-zinc-300 font-mono text-[10px]">
										{formatBytes(att.size)}
									</span>
									<button
										type="button"
										onClick={() => removeAttachment(att.id)}
										className="text-zinc-300 hover:text-white cursor-pointer"
										aria-label={`Remove ${att.filename}`}
									>
										<XIcon size={13} />
									</button>
								</div>
							))}
						</div>
					)}
				</div>

				{/* Footer actions */}
				<div className="mt-auto px-4 py-3 border-t border-white/15 bg-zinc-950/60 shrink-0 md:px-6">
					<input
						ref={fileInputRef}
						type="file"
						multiple
						className="hidden"
						onChange={(e) => {
							if (e.target.files?.length) void addFiles(e.target.files);
							e.target.value = "";
						}}
					/>
					<div className="flex items-center justify-between gap-2 flex-wrap">
						<div className="flex items-center gap-2">
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={closeCompose}
								disabled={isSending}
							>
								Discard
							</Button>
							<Button
								type="button"
								variant="secondary"
								size="sm"
								icon={<PaperclipIcon size={14} />}
								onClick={() => fileInputRef.current?.click()}
								disabled={isSending}
							>
								Attach File
							</Button>
						</div>
						<div className="flex items-center gap-2">
							<Button
								type="button"
								variant="secondary"
								size="sm"
								loading={isSavingDraft}
								disabled={isSending}
								icon={<FloppyDiskIcon size={14} />}
								onClick={handleSaveDraft}
							>
								{isSavingDraft ? "Saving..." : "Save Draft"}
							</Button>
							<Button
								type="submit"
								variant="primary"
								size="sm"
								loading={isSending}
								disabled={isSavingDraft || isSending}
								icon={<PaperPlaneTiltIcon size={14} />}
							>
								{isSending ? "Sending..." : "Send"}
							</Button>
						</div>
					</div>
				</div>
			</form>
		</div>
	);
}
