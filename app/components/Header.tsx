// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Button, Input, Tooltip } from "@cloudflare/kumo";
import { ListIcon, MagnifyingGlassIcon, PencilSimpleIcon, SparkleIcon, XIcon } from "@phosphor-icons/react";
import { type KeyboardEvent, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useUIStore } from "~/hooks/useUIStore";
import { useMailbox } from "~/queries/mailboxes";
import MailboxAvatar from "~/components/MailboxAvatar";

export default function Header() {
	const [searchQuery, setSearchQuery] = useState("");
	const [isSearchExpanded, setIsSearchExpanded] = useState(false);
	const { mailboxId } = useParams<{ mailboxId: string }>();
	const { data: mailbox } = useMailbox(mailboxId);
	const navigate = useNavigate();
	const location = useLocation();
	const [searchParams] = useSearchParams();
	const { toggleSidebar, isAgentPanelOpen, toggleAgentPanel, startCompose } = useUIStore();

	// Global "/" shortcut to focus search
	useEffect(() => {
		const onKey = (e: globalThis.KeyboardEvent) => {
			if (
				e.key === "/" &&
				!e.metaKey &&
				!e.ctrlKey &&
				!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
			) {
				e.preventDefault();
				const el = document.querySelector<HTMLInputElement>('input[aria-label="Search emails"]');
				el?.focus();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	// Sync search input with URL query param so it stays populated
	const urlQuery = searchParams.get("q") || "";
	useEffect(() => {
		if (location.pathname.includes("/search") && urlQuery) {
			setSearchQuery(urlQuery);
		}
	}, [urlQuery, location.pathname]);

	const performSearch = () => {
		if (mailboxId && searchQuery.trim()) {
			const q = searchQuery.trim();
			navigate(`/mailbox/${mailboxId}/search?q=${encodeURIComponent(q)}`);
			setIsSearchExpanded(false);
		}
	};

	const clearSearch = () => {
		setSearchQuery("");
		if (location.pathname.includes("/search") && mailboxId) {
			navigate(`/mailbox/${mailboxId}/emails/inbox`);
		}
	};

	const handleKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Enter") {
			performSearch();
		}
		if (e.key === "Escape") {
			if (searchQuery) {
				clearSearch();
			} else {
				setIsSearchExpanded(false);
			}
		}
	};

	return (
		<header className="adhi-header flex items-center gap-2 px-3 py-2.5 bg-kumo-base/90 border-b border-kumo-line sticky top-0 z-10 md:px-5 md:gap-4 backdrop-blur">
			{/* Hamburger menu - mobile only */}
			<Button
				variant="ghost"
				shape="square"
				size="sm"
				icon={<ListIcon size={20} />}
				onClick={toggleSidebar}
				aria-label="Toggle sidebar"
				className="md:hidden shrink-0"
			/>

			{/* Search - full on desktop, collapsible on mobile */}
			<div
				className={`flex-1 max-w-lg transition-all flex items-center gap-1 ${
					isSearchExpanded ? "flex" : "hidden md:flex"
				}`}
			>
				<div className="flex-1 relative flex items-center">
					<Input
						className="w-full"
						aria-label="Search emails"
						placeholder="Search emails... (try from:name, is:unread, has:attachment)"
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						onKeyDown={handleKeyDown}
					/>
					{searchQuery && (
						<button
							type="button"
							onClick={clearSearch}
							className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-kumo-subtle hover:text-kumo-default hover:bg-kumo-tint transition-colors"
							aria-label="Clear search"
						>
							<XIcon size={14} />
						</button>
					)}
				</div>
				<Tooltip content="Search" side="bottom" asChild>
					<Button
						variant="ghost"
						shape="square"
						icon={<MagnifyingGlassIcon size={20} />}
						onClick={performSearch}
						aria-label="Search"
					/>
				</Tooltip>
			</div>

			{/* Search toggle button - mobile only, hidden when search is expanded */}
			{isSearchExpanded ? (
				<Button
					variant="ghost"
					shape="square"
					size="sm"
					icon={<XIcon size={18} />}
					onClick={() => setIsSearchExpanded(false)}
					aria-label="Close search"
					className="md:hidden shrink-0"
				/>
			) : (
				<Button
					variant="ghost"
					shape="square"
					size="sm"
					icon={<MagnifyingGlassIcon size={20} />}
					onClick={() => setIsSearchExpanded(true)}
					aria-label="Search"
					className="md:hidden shrink-0"
				/>
			)}

			<div className="flex items-center gap-1.5 sm:gap-2 ml-auto shrink-0">
				<Button
					variant="ghost"
					shape="square"
					size="sm"
					icon={<PencilSimpleIcon size={18} />}
					onClick={() => startCompose()}
					aria-label="Compose"
					className="md:hidden shrink-0"
				/>
				<button
					type="button"
					onClick={toggleAgentPanel}
					aria-pressed={isAgentPanelOpen}
					className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
						isAgentPanelOpen
							? "border-violet-400/60 bg-violet-600/30 text-white"
							: "border-white/15 bg-white/10 hover:bg-white/15 text-zinc-200"
					}`}
				>
					<SparkleIcon size={14} className="text-violet-300" />
					<span className="hidden sm:inline">AI Assistant</span>
				</button>
				<button
					type="button"
					onClick={() => window.dispatchEvent(new CustomEvent("adhi:open-palette"))}
					className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 hover:bg-white/15 px-2.5 py-1 text-xs text-zinc-200 transition-colors cursor-pointer"
				>
					<span>Commands</span>
					<kbd className="rounded bg-black/40 border border-white/15 px-1 py-0.5 text-[10px] font-mono text-zinc-200">⌘K</kbd>
				</button>
				<div className="hidden md:flex items-center gap-2 mr-1"><MailboxAvatar mailbox={mailbox} size="sm" editable /><span className="text-sm font-semibold text-kumo-default">{mailbox?.settings?.fromName || mailbox?.name}</span></div>
			</div>
		</header>
	);
}
