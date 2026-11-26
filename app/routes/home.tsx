// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import {
	Button,
	Dialog,
	Empty,
	Input,
	Loader,
	Select,
	Text,
	useKumoToastManager,
} from "@cloudflare/kumo";
import { CopyIcon, EnvelopeIcon, KeyIcon, PlusIcon, SignOutIcon, TrashIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link as RouterLink } from "react-router";
import api from "~/services/api";
import {
	useCreateMailbox,
	useDeleteMailbox,
	useMailboxes,
} from "~/queries/mailboxes";
import { queryKeys } from "~/queries/keys";
import MailboxAvatar from "~/components/MailboxAvatar";
import { BackgroundVideo } from "~/components/BackgroundVideo";
import { CommandPalette } from "~/components/CommandPalette";

export function meta() {
	return [{ title: "Adhi Mail" }];
}

export default function HomeRoute() {
	const toastManager = useKumoToastManager();
	const { data: mailboxes = [], refetch: refetchMailboxes, isFetched: mailboxesFetched, error: mailboxesError } = useMailboxes();
	const createMailbox = useCreateMailbox();
	const deleteMailbox = useDeleteMailbox();

	useEffect(() => {
		if (mailboxesError && (mailboxesError as any).status === 401) {
			window.location.assign("/login");
		}
	}, [mailboxesError]);

	const { data: configData } = useQuery({
		queryKey: queryKeys.config,
		queryFn: () => api.getConfig(),
		staleTime: Infinity, // config rarely changes
	});

	const domains = configData?.domains ?? [];
	const emailAddresses = configData?.emailAddresses ?? [];

	const [isCreateOpen, setIsCreateOpen] = useState(false);
	const [newPrefix, setNewPrefix] = useState("");
	const [selectedDomain, setSelectedDomain] = useState("");
	const [newName, setNewName] = useState("");
	const [isCreating, setIsCreating] = useState(false);
	const [createError, setCreateError] = useState<string | null>(null);
	const [isDeleteOpen, setIsDeleteOpen] = useState(false);
	const [mailboxToDelete, setMailboxToDelete] = useState<{
		id: string;
		email: string;
	} | null>(null);
	const [isDeleting, setIsDeleting] = useState(false);
	const [isApiOpen, setIsApiOpen] = useState(false);
	const [apiKeys, setApiKeys] = useState<{ id: string; createdAt: string }[]>([]);
	const [newApiKey, setNewApiKey] = useState("");
	const [isApiBusy, setIsApiBusy] = useState(false);

	const loadApiKeys = async () => {
		const response = await fetch("/api/v1/api-keys");
		if (response.ok) {
			const data = await response.json() as { keys?: { id: string; createdAt: string }[] };
			setApiKeys(data.keys || []);
		}
	};

	useEffect(() => { void loadApiKeys(); }, []);

	const generateApiKey = async () => {
		setIsApiBusy(true);
		try {
			const response = await fetch("/api/v1/api-keys", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Personal CLI Key", scopes: ["*"] }),
			});
			const data = await response.json() as { key?: string; error?: string };
			if (!response.ok || !data.key) throw new Error(data.error || "Could not generate API key");
			setNewApiKey(data.key);
			await loadApiKeys();
		} catch (error) { toastManager.add({ title: error instanceof Error ? error.message : "Could not generate API key", variant: "error" }); }
		finally { setIsApiBusy(false); }
	};

	const revokeApiKey = async (id: string) => {
		if (!window.confirm("Revoke this personal API key? Any program using it will stop immediately.")) return;
		setIsApiBusy(true);
		try {
			const response = await fetch(`/api/v1/api-keys/${id}`, { method: "DELETE" });
			if (!response.ok) throw new Error("Could not revoke API key");
			setApiKeys((keys) => keys.filter((key) => key.id !== id));
		} catch (error) { toastManager.add({ title: error instanceof Error ? error.message : "Could not revoke API key", variant: "error" }); }
		finally { setIsApiBusy(false); }
	};

	// Set default domain when config loads
	useEffect(() => {
		if (domains.length > 0 && !selectedDomain) {
			setSelectedDomain(domains[0]);
		}
	}, [domains, selectedDomain]);

	// Auto-create mailboxes from config (run once when both data sources are ready)
	const autoCreateDone = useRef(false);
	useEffect(() => {
		if (autoCreateDone.current) return;
		if (emailAddresses.length === 0 || !mailboxesFetched) return;
		const existingEmails = new Set(
			mailboxes.map((m) => m.email.toLowerCase()),
		);
		const toCreate = emailAddresses.filter(
			(addr) => !existingEmails.has(addr.toLowerCase()),
		);
		if (toCreate.length === 0) {
			autoCreateDone.current = true;
			return;
		}
		autoCreateDone.current = true;
		let cancelled = false;
		Promise.all(
			toCreate.map((addr) => {
				const localPart = addr.split("@")[0] || addr;
				return api.createMailbox(addr, localPart).catch(() => {});
			}),
		).then(() => { if (!cancelled) refetchMailboxes(); });
		return () => { cancelled = true; };
	}, [emailAddresses, mailboxes, refetchMailboxes]);

	const handleCreate = async (e: FormEvent) => {
		e.preventDefault();
		setCreateError(null);
		if (!newPrefix || !selectedDomain) {
			setCreateError("Please fill in all fields");
			return;
		}
		const email = `${newPrefix}@${selectedDomain}`;
		const name = newName || newPrefix;
		setIsCreating(true);
		try {
			await createMailbox.mutateAsync({ email, name });
			toastManager.add({ title: "Mailbox created successfully!" });
			setIsCreateOpen(false);
			setNewPrefix("");
			setNewName("");
		} catch (err: unknown) {
			const message = (err instanceof Error ? err.message : null) || "Failed to create mailbox";
			setCreateError(message);
		} finally {
			setIsCreating(false);
		}
	};

	const handleDelete = async () => {
		if (!mailboxToDelete) return;
		setIsDeleting(true);
		try {
			await deleteMailbox.mutateAsync(mailboxToDelete.id);
			toastManager.add({ title: "Mailbox deleted" });
			setIsDeleteOpen(false);
			setMailboxToDelete(null);
		} catch {
			toastManager.add({ title: "Failed to delete mailbox", variant: "error" });
		} finally {
			setIsDeleting(false);
		}
	};

	const isConfigured = emailAddresses.length > 0;
	const accounts = isConfigured
		? emailAddresses.map((addr) => ({
				id: addr,
				email: addr,
				name: addr.split("@")[0] || addr,
			}))
		: mailboxes;

	const isLoading = !configData;
	const handleLogout = async () => {
		try { await fetch("/api/auth/logout", { method: "POST" }); }
		finally { window.location.assign("/login"); }
	};

	return (
		<div className="relative adhi-wash min-h-screen text-zinc-100 overflow-hidden">
			<BackgroundVideo variant="app" />
			<CommandPalette />
			<div className="relative z-10 mx-auto max-w-2xl px-4 py-8 md:px-6 md:py-16">
				<div className="mb-8">
					<div className="flex items-center justify-between">
						<div className="flex items-center gap-3">
							<img src="/adhi-logo.png" alt="Adhi Mail" className="adhi-brand-mark h-12 w-12 rounded-2xl object-cover" />
							<div><div className="text-xs font-bold uppercase tracking-[0.25em] text-kumo-subtle">Adhi Mail</div><h1 className="text-2xl font-bold text-kumo-default">Your inbox, your vibe.</h1></div>
						</div>
						<div className="flex items-center gap-2">
							{!isConfigured && <Button variant="primary" icon={<PlusIcon size={16} />} onClick={() => setIsCreateOpen(true)}>New Mailbox</Button>}
							<Button className="adhi-launcher-api-button" variant="secondary" icon={<KeyIcon size={16} />} onClick={() => { setIsApiOpen(true); void loadApiKeys(); }}>API Access</Button>
							<Button variant="ghost" icon={<SignOutIcon size={16} />} onClick={() => void handleLogout()}>Log out</Button>
						</div>
					</div>
				</div>

				{isLoading ? (
					<div className="flex justify-center py-20">
						<Loader size="lg" />
					</div>
				) : accounts.length > 0 ? (
					<div className="rounded-xl border border-kumo-line bg-kumo-base overflow-hidden">
						{accounts.map((account, idx) => (
							<RouterLink
								key={account.id}
								to={`/mailbox/${account.id}`}
								className={`group flex items-center gap-4 px-5 py-4 no-underline transition-colors hover:bg-kumo-tint ${
									idx > 0 ? "border-t border-kumo-line" : ""
								}`}
							>
								<MailboxAvatar mailbox={account} editable />
								<div className="min-w-0 flex-1">
									<div className="text-sm font-medium text-kumo-default truncate">
										{account.name}
									</div>
									<div className="text-sm text-kumo-subtle">
										{account.email}
									</div>
								</div>
								{!isConfigured && (
									<Button
										variant="ghost"
										size="sm"
										shape="square"
										icon={<TrashIcon size={16} />}
										aria-label={`Delete mailbox ${account.email}`}
										onClick={(e) => {
											e.preventDefault();
											e.stopPropagation();
											setMailboxToDelete({
												id: account.id,
												email: account.email,
											});
											setIsDeleteOpen(true);
										}}
									/>
								)}
							</RouterLink>
						))}
					</div>
				) : (
					<div className="rounded-xl border border-kumo-line bg-kumo-base py-16 px-6">
						<div className="flex flex-col items-center text-center">
							<div className="mb-4">
								<EnvelopeIcon
									size={48}
									weight="thin"
									className="text-kumo-subtle"
								/>
							</div>
							<h3 className="text-base font-semibold text-kumo-default mb-1.5">
								No mailboxes yet
							</h3>
							<p className="text-sm text-kumo-subtle max-w-sm mb-5">
								{isConfigured
									? "Your email routing is configured but no mailboxes have been created yet. They will appear here automatically."
									: "Create a mailbox to start sending and receiving emails with your domain."}
							</p>
							{!isConfigured && (
								<Button
									variant="primary"
									icon={<PlusIcon size={16} />}
									onClick={() => setIsCreateOpen(true)}
								>
									Create Mailbox
								</Button>
							)}
						</div>
					</div>
				)}
			</div>

			<Dialog.Root open={isApiOpen} onOpenChange={setIsApiOpen}>
				<Dialog size="lg" className="p-6">
					<Dialog.Title className="text-base font-semibold mb-2">Per-user API access</Dialog.Title>
					<Dialog.Description className="text-sm text-kumo-subtle mb-4">Generate a unique backend key for your account. It can create, list, send, and permanently delete mailboxes. Never put it in browser code.</Dialog.Description>
					{newApiKey && <div className="rounded-xl border border-white/20 bg-black/35 p-3 mb-4"><div className="text-xs font-semibold text-white">New key — shown only now</div><div className="flex gap-2 mt-2"><Input value={newApiKey} readOnly className="font-mono text-xs" /><Button className="adhi-copy-key" variant="secondary" size="sm" icon={<CopyIcon size={14} />} onClick={() => void navigator.clipboard?.writeText(newApiKey)}>Copy</Button></div></div>}
					<div className="adhi-api-key-list rounded-xl border border-white/15 bg-white/[0.04] p-3 mb-4">
						<div className="flex items-center justify-between gap-3 mb-3"><div><div className="text-sm font-semibold text-white">Your API keys</div><div className="text-xs text-kumo-subtle">{apiKeys.length ? `${apiKeys.length} active key${apiKeys.length === 1 ? "" : "s"}` : "No active keys"}</div></div><Button className="adhi-api-generate" variant="primary" loading={isApiBusy} onClick={() => void generateApiKey()}>Generate unique key</Button></div>
						{apiKeys.map((key) => <div key={key.id} className="flex items-center justify-between gap-3 border-t border-white/10 pt-2 text-xs"><span className="font-mono text-kumo-subtle">Created {new Date(key.createdAt).toLocaleString()}</span><Button className="adhi-api-revoke" variant="ghost" size="sm" icon={<TrashIcon size={14} />} disabled={isApiBusy} onClick={() => void revokeApiKey(key.id)}>Revoke</Button></div>)}
					</div>
					<Dialog.Close render={(props) => <Button {...props} className="adhi-dialog-close" variant="secondary">Close</Button>} />
				</Dialog>
			</Dialog.Root>

			{/* Create Dialog */}
			<Dialog.Root open={isCreateOpen} onOpenChange={setIsCreateOpen}>
				<Dialog size="sm" className="p-6">
					<Dialog.Title className="text-base font-semibold mb-5">
						Create New Mailbox
					</Dialog.Title>
					<form onSubmit={handleCreate} className="space-y-4">
						{createError && (
							<Text variant="error" size="sm">
								{createError}
							</Text>
						)}
						<div>
							<span className="text-sm font-medium text-kumo-default mb-1.5 block">
								Email Address
							</span>
							<div className="flex items-center gap-2">
								<div className="flex-1">
									<Input
										aria-label="Address prefix"
										placeholder="info"
										size="sm"
										value={newPrefix}
										onChange={(e) => setNewPrefix(e.target.value)}
										required
									/>
								</div>
								<span className="text-sm text-kumo-subtle">@</span>
								{domains.length > 1 ? (
									<div className="flex-1">
							<Select
								aria-label="Domain"
								value={selectedDomain}
								onValueChange={(value) => {
									if (value) setSelectedDomain(value);
								}}
							>
											{domains.map((d) => (
												<Select.Option key={d} value={d}>
													{d}
												</Select.Option>
											))}
										</Select>
									</div>
								) : (
									<span className="text-sm text-kumo-subtle">
										{selectedDomain || "no domain"}
									</span>
								)}
							</div>
						</div>
						<Input
							label="Display Name (optional)"
							placeholder="Info"
							size="sm"
							value={newName}
							onChange={(e) => setNewName(e.target.value)}
						/>
						<div className="flex justify-end gap-2 pt-2">
							<Dialog.Close
								render={(props) => (
									<Button {...props} className="adhi-dialog-close" variant="secondary" size="sm">
										Cancel
									</Button>
								)}
							/>
							<Button
								type="submit"
								variant="primary"
								size="sm"
								loading={isCreating}
								disabled={!selectedDomain}
							>
								Create
							</Button>
						</div>
					</form>
				</Dialog>
			</Dialog.Root>

			{/* Delete Dialog */}
			<Dialog.Root
				open={isDeleteOpen}
				onOpenChange={(open) => {
					setIsDeleteOpen(open);
					if (!open) setMailboxToDelete(null);
				}}
			>
				<Dialog size="sm" className="p-6">
					<Dialog.Title className="text-base font-semibold mb-2">
						Delete Mailbox
					</Dialog.Title>
					<Dialog.Description className="text-kumo-subtle text-sm mb-5">
						Are you sure you want to delete{" "}
						<strong className="text-kumo-default">
							{mailboxToDelete?.email}
						</strong>
						? This action cannot be undone.
					</Dialog.Description>
					<div className="flex justify-end gap-2">
						<Dialog.Close
							render={(props) => (
									<Button {...props} className="adhi-dialog-close" variant="secondary" size="sm">
									Cancel
								</Button>
							)}
						/>
						<Button
							variant="destructive"
							size="sm"
							loading={isDeleting}
							onClick={handleDelete}
						>
							Delete
						</Button>
					</div>
				</Dialog>
			</Dialog.Root>
		</div>
	);
}
