import type { Mailbox } from "~/types";
import { type ChangeEvent, useRef, useState } from "react";

interface MailboxAvatarProps {
	mailbox?: Pick<Mailbox, "email" | "name" | "settings"> | null;
	size?: "sm" | "md" | "lg";
	className?: string;
	editable?: boolean;
	onUpdated?: (avatarUrl: string) => void;
}

const sizes = {
	sm: "h-8 w-8 text-xs",
	md: "h-10 w-10 text-sm",
	lg: "h-16 w-16 text-xl",
};

export default function MailboxAvatar({ mailbox, size = "md", className = "", editable = false, onUpdated }: MailboxAvatarProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [preview, setPreview] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const label = mailbox?.settings?.fromName || mailbox?.name || mailbox?.email || "A";
	const avatarUrl = preview || mailbox?.settings?.avatarUrl || "/adhi-logo.png";
	const handleChoose = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file || !mailbox?.email) return;
		if (!file.type.startsWith("image/")) return;
		if (file.size > 80_000) return;
		const reader = new FileReader();
		reader.onload = async () => {
			const dataUrl = typeof reader.result === "string" ? reader.result : "";
			if (!dataUrl) return;
			setPreview(dataUrl);
			setBusy(true);
			try {
				const response = await fetch(`/api/v1/mailboxes/${encodeURIComponent(mailbox.email)}`, {
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ settings: { avatarUrl: dataUrl } }),
				});
				if (!response.ok) throw new Error("Avatar update failed");
				onUpdated?.(dataUrl);
			} catch {
				setPreview(null);
			} finally {
				setBusy(false);
			}
		};
		reader.readAsDataURL(file);
	};
	const avatar = (
		<img
			src={avatarUrl}
			alt={`${label} avatar`}
			onError={(event) => {
				event.currentTarget.onerror = null;
				event.currentTarget.src = "/adhi-logo.png";
			}}
			className={`${sizes[size]} rounded-2xl object-cover shadow-sm ring-2 ring-white/70 ${className}`}
		/>
	);
	if (editable) return (
		<div className="relative inline-flex shrink-0" title={busy ? "Saving profile picture…" : "Change profile picture"}>
			<button type="button" className="adhi-avatar-picker rounded-2xl" onClick={() => inputRef.current?.click()} disabled={busy} aria-label="Change profile picture">
				{avatar}
			</button>
			<input ref={inputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={handleChoose} />
		</div>
	);
	return avatarUrl ? (
		avatar
	) : (
		<div className={`${sizes[size]} adhi-avatar flex items-center justify-center rounded-2xl font-bold shadow-sm ring-2 ring-white/70 ${className}`}>
			{label.charAt(0).toUpperCase()}
		</div>
	);
}
