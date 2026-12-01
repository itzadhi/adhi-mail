// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { DownloadSimpleIcon, FileIcon, ImageIcon, PaperclipIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { formatBytes, getAttachmentUrl, getNonInlineAttachments } from "~/lib/utils";
import type { Attachment } from "~/types";

interface EmailAttachmentListProps {
	mailboxId?: string;
	emailId: string;
	attachments?: Attachment[];
	onPreviewImage?: (url: string, filename: string) => void;
	className?: string;
	showHeading?: boolean;
}

function ImageAttachmentThumb({
	url,
	filename,
	size,
	onPreview,
}: {
	url: string;
	filename: string;
	size: number;
	onPreview?: (url: string, filename: string) => void;
}) {
	const [blobUrl, setBlobUrl] = useState<string | null>(null);

	useEffect(() => {
		let active = true;
		let createdUrl = "";
		fetch(url, { credentials: "include" })
			.then((res) => (res.ok ? res.blob() : null))
			.then((blob) => {
				if (!active || !blob) return;
				createdUrl = URL.createObjectURL(blob);
				setBlobUrl(createdUrl);
			})
			.catch(() => {});

		return () => {
			active = false;
			if (createdUrl) URL.revokeObjectURL(createdUrl);
		};
	}, [url]);

	return (
		<button
			type="button"
			onClick={() => onPreview?.(blobUrl || url, filename)}
			className="group relative flex flex-col overflow-hidden rounded-xl border border-white/15 bg-white/[0.04] hover:border-violet-400/50 transition-colors text-left cursor-pointer w-40"
		>
			<div className="h-24 w-full bg-black/40 flex items-center justify-center overflow-hidden">
				{blobUrl ? (
					<img
						src={blobUrl}
						alt={filename}
						className="h-full w-full object-cover group-hover:scale-105 transition-transform"
					/>
				) : (
					<ImageIcon size={24} className="text-zinc-400" />
				)}
			</div>
			<div className="px-2.5 py-1.5 w-full">
				<div className="text-xs font-medium text-white truncate">{filename}</div>
				<div className="text-[10px] font-mono text-zinc-300">{formatBytes(size)}</div>
			</div>
		</button>
	);
}

export default function EmailAttachmentList({
	mailboxId,
	emailId,
	attachments,
	onPreviewImage,
	className,
	showHeading = false,
}: EmailAttachmentListProps) {
	if (!mailboxId) return null;

	const files = getNonInlineAttachments(attachments);
	if (files.length === 0) return null;

	return (
		<div className={className}>
			{showHeading && (
				<div className="flex items-center gap-2 mb-2.5">
					<PaperclipIcon size={14} className="text-zinc-300" />
					<span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
						{files.length} Attachment{files.length !== 1 ? "s" : ""}
					</span>
				</div>
			)}
			<div className="flex flex-wrap gap-2.5">
				{files.map((attachment) => {
					const url = getAttachmentUrl(mailboxId, emailId, attachment.id);
					const isImage = attachment.mimetype?.startsWith("image/");

					if (isImage) {
						return (
							<ImageAttachmentThumb
								key={attachment.id}
								url={url}
								filename={attachment.filename}
								size={attachment.size}
								onPreview={onPreviewImage}
							/>
						);
					}

					return (
						<a
							key={attachment.id}
							href={url}
							target="_blank"
							rel="noopener noreferrer"
							className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 no-underline transition-colors hover:bg-white/10 text-sm"
						>
							<FileIcon size={16} className="text-violet-300 shrink-0" />
							<span className="text-white font-medium truncate max-w-[150px]">
								{attachment.filename}
							</span>
							<span className="text-xs font-mono text-zinc-300">
								{formatBytes(attachment.size)}
							</span>
							<DownloadSimpleIcon size={14} className="text-zinc-400" />
						</a>
					);
				})}
			</div>
		</div>
	);
}
