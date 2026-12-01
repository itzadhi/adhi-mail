// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { useEffect, useRef } from "react";
import { Outlet, useParams } from "react-router";
import AgentSidebar from "~/components/AgentSidebar";
import ComposeEmail from "~/components/ComposeEmail";
import Header from "~/components/Header";
import Sidebar from "~/components/Sidebar";
import { BackgroundVideo } from "~/components/BackgroundVideo";
import { CommandPalette } from "~/components/CommandPalette";
import { useMailbox } from "~/queries/mailboxes";
import { useUIStore } from "~/hooks/useUIStore";

export default function MailboxRoute() {
	const { mailboxId } = useParams<{ mailboxId: string }>();
	// Prefetch mailbox data for child components
	const { data: mailbox, error: mailboxError } = useMailbox(mailboxId);

	useEffect(() => {
		if (mailboxError && (mailboxError as any).status === 401) {
			window.location.assign("/login");
		}
	}, [mailboxError]);

	useEffect(() => {
		document.documentElement.dataset.adhiTheme = mailbox?.settings?.theme || "adhi";
		return () => { delete document.documentElement.dataset.adhiTheme; };
	}, [mailbox?.settings?.theme]);
	const prevMailboxIdRef = useRef<string | undefined>(undefined);
	const {
		isSidebarOpen,
		closeSidebar,
		closePanel,
		closeComposeModal,
		openComposeModal,
	} = useUIStore();

	useEffect(() => {
		if (
			prevMailboxIdRef.current &&
			mailboxId &&
			prevMailboxIdRef.current !== mailboxId
		) {
			closePanel();
			closeComposeModal();
			closeSidebar();
		}

		prevMailboxIdRef.current = mailboxId;
	}, [mailboxId, closeComposeModal, closePanel, closeSidebar]);

	return (
		<div className="relative adhi-wash flex h-screen overflow-hidden text-zinc-100">
			{/* Subtle blurred looping background video behind panels */}
			<BackgroundVideo variant="app" />

			{/* Command Palette (Cmd+K / Ctrl+K) */}
			<CommandPalette onCompose={openComposeModal} />

			{/* Mobile sidebar overlay backdrop */}
			{isSidebarOpen && (
				<div
					className="fixed inset-0 z-30 bg-black/50 md:hidden"
					onClick={closeSidebar}
					onKeyDown={(e) => e.key === "Escape" && closeSidebar()}
					role="button"
					tabIndex={-1}
					aria-label="Close sidebar"
				/>
			)}

			{/* Sidebar: hidden on mobile by default, shown as overlay when open */}
			<div
				className={`fixed inset-y-0 left-0 z-40 w-64 transform transition-transform duration-200 ease-in-out md:relative md:translate-x-0 md:z-10 ${
					isSidebarOpen ? "translate-x-0" : "-translate-x-full"
				}`}
			>
				<Sidebar />
			</div>

			{/* Main content */}
			<div className="relative z-10 flex-1 flex flex-col min-w-0 bg-zinc-950/55 backdrop-blur-md">
				<Header />
				<main className="flex-1 overflow-hidden">
					<Outlet />
				</main>
			</div>

			{/* Adhi agent stays available in the mailbox workspace. */}
			<div className="relative z-10 adhi-agent-panel hidden lg:flex w-[380px] shrink-0 border-l border-white/10 flex-col bg-zinc-950/70 backdrop-blur-md overflow-hidden">
				<AgentSidebar />
			</div>

			<ComposeEmail />
		</div>
	);
}
