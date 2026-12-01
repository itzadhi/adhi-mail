import {
  Button,
  Dialog,
  Input,
  Loader,
  Select,
  Text,
  useKumoToastManager,
} from "@cloudflare/kumo";
import {
  ArrowRightIcon,
  AtIcon,
  BookOpenIcon,
  CopyIcon,
  EnvelopeIcon,
  KeyIcon,
  LightningIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  ShieldCheckIcon,
  SignOutIcon,
  TerminalWindowIcon,
  TrashIcon,
  TrayIcon,
  UsersIcon,
  WebhooksLogoIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router";
import { BackgroundVideo } from "~/components/BackgroundVideo";
import { CommandPalette } from "~/components/CommandPalette";
import MailboxAvatar from "~/components/MailboxAvatar";
import { AliasesTab } from "~/components/console/AliasesTab";
import { RulesTab } from "~/components/console/RulesTab";
import { ApiKeysTab, WebhooksTab } from "~/components/console/DeveloperTab";
import { AuditTab, TeamTab } from "~/components/console/AccessAuditTab";
import { queryKeys } from "~/queries/keys";
import {
  useCreateMailbox,
  useDeleteMailbox,
  useMailboxes,
} from "~/queries/mailboxes";
import api from "~/services/api";

export function meta() {
  return [{ title: "Workspace · Adhi Mail" }];
}

type ConsoleTab = "mailboxes" | "aliases" | "rules" | "webhooks" | "keys" | "team" | "audit";

export default function HomeRoute() {
  const toastManager = useKumoToastManager();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get("tab") as ConsoleTab) || "mailboxes";

  const {
    data: mailboxes = [],
    refetch: refetchMailboxes,
    isFetched: mailboxesFetched,
    error: mailboxesError,
  } = useMailboxes();
  const createMailbox = useCreateMailbox();
  const deleteMailbox = useDeleteMailbox();

  useEffect(() => {
    if (mailboxesError && (mailboxesError as { status?: number }).status === 401) {
      window.location.assign("/login");
    }
  }, [mailboxesError]);

  const { data: configData } = useQuery({
    queryKey: queryKeys.config,
    queryFn: () => api.getConfig(),
    staleTime: Infinity,
  });

  const { data: currentUser } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => api.getMe(),
    retry: false,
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
  const [mailboxToDelete, setMailboxToDelete] = useState<{ id: string; email: string } | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (domains.length > 0 && !selectedDomain) {
      setSelectedDomain(domains[0]);
    }
  }, [domains, selectedDomain]);

  const autoCreateDone = useRef(false);
  useEffect(() => {
    if (autoCreateDone.current) return;
    if (emailAddresses.length === 0 || !mailboxesFetched) return;
    const existingEmails = new Set(mailboxes.map((m) => m.email.toLowerCase()));
    const toCreate = emailAddresses.filter((addr) => !existingEmails.has(addr.toLowerCase()));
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
      })
    ).then(() => {
      if (!cancelled) void refetchMailboxes();
    });
    return () => {
      cancelled = true;
    };
  }, [emailAddresses, mailboxes, mailboxesFetched, refetchMailboxes]);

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
      toastManager.add({ title: `Mailbox ${email} created` });
      setIsCreateOpen(false);
      setNewPrefix("");
      setNewName("");
    } catch (err: unknown) {
      setCreateError((err instanceof Error ? err.message : null) || "Failed to create mailbox");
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

  const handleLogout = async () => {
    try {
      await api.logout();
    } finally {
      window.location.assign("/login");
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

  const isElevated = !currentUser || currentUser.role === "owner" || currentUser.role === "admin";
  const canManageMail = !currentUser || currentUser.role !== "viewer";

  const tabs: { id: ConsoleTab; label: string; icon: React.ReactNode; visible: boolean }[] = [
    { id: "mailboxes", label: "Mailboxes", icon: <TrayIcon size={15} />, visible: true },
    { id: "aliases", label: "Aliases", icon: <AtIcon size={15} />, visible: canManageMail },
    { id: "rules", label: "Rules", icon: <LightningIcon size={15} />, visible: canManageMail },
    { id: "webhooks", label: "Webhooks", icon: <WebhooksLogoIcon size={15} />, visible: isElevated },
    { id: "keys", label: "API Keys", icon: <KeyIcon size={15} />, visible: canManageMail },
    { id: "team", label: "Team & RBAC", icon: <UsersIcon size={15} />, visible: isElevated },
    { id: "audit", label: "Audit Log", icon: <ShieldCheckIcon size={15} />, visible: isElevated },
  ];

  const isLoading = !configData;

  return (
    <div className="relative adhi-wash min-h-screen text-zinc-100 overflow-x-hidden">
      <BackgroundVideo variant="app" />
      <CommandPalette />

      {/* Top Navigation Shell */}
      <header className="relative z-10 border-b border-white/10 bg-zinc-950/75 backdrop-blur-xl sticky top-0">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/adhi-logo.png"
              alt="Adhi Mail"
              className="h-9 w-9 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold tracking-tight text-white">Adhi Mail</span>
                <span className="hidden sm:inline-block rounded-md bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] font-mono text-zinc-300">
                  {domains[0] || "itzadhi.in"}
                </span>
              </div>
              <div className="text-[11px] text-zinc-400 truncate hidden sm:block">
                Cloudflare Workers · D1 + KV Edge Platform
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("adhi:open-palette"))}
              className="hidden md:inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-3 py-1.5 text-xs text-zinc-300 transition-colors cursor-pointer"
            >
              <MagnifyingGlassIcon size={14} className="text-zinc-400" />
              <span>Command Palette</span>
              <kbd className="rounded bg-white/5 border border-white/10 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                ⌘K
              </kbd>
            </button>

            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-3 py-1.5 text-xs text-zinc-300 no-underline transition-colors"
            >
              <BookOpenIcon size={14} className="text-violet-400" />
              <span>API Docs</span>
            </a>

            {currentUser && (
              <div className="hidden lg:flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span className="font-mono text-zinc-200">{currentUser.username}</span>
                <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-mono uppercase text-violet-200">
                  {currentUser.role}
                </span>
              </div>
            )}

            <Button
              variant="ghost"
              size="sm"
              icon={<SignOutIcon size={15} />}
              onClick={() => void handleLogout()}
            >
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>

        {/* Sub-navigation tabs */}
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex items-center gap-1 overflow-x-auto border-t border-white/[0.06]">
          {tabs
            .filter((t) => t.visible)
            .map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    setSearchParams(tab.id === "mailboxes" ? {} : { tab: tab.id })
                  }
                  className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? "border-violet-400 text-white"
                      : "border-transparent text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <span className={isActive ? "text-violet-400" : "text-zinc-500"}>{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 py-8">
        {isLoading ? (
          <div className="flex justify-center py-24">
            <Loader size="lg" />
          </div>
        ) : activeTab === "aliases" ? (
          <AliasesTab mailboxes={mailboxes} domains={domains} />
        ) : activeTab === "rules" ? (
          <RulesTab mailboxes={mailboxes} />
        ) : activeTab === "webhooks" ? (
          <WebhooksTab />
        ) : activeTab === "keys" ? (
          <ApiKeysTab />
        ) : activeTab === "team" ? (
          <TeamTab />
        ) : activeTab === "audit" ? (
          <AuditTab />
        ) : (
          <div className="space-y-6">
            {/* Hero & Telemetry Bar */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-white">
                  Developer Mail Workspace
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Open an inbox for keyboard-first triage, CI/CD parsing, and real-time threads.
                </p>
              </div>
              {!isConfigured && isElevated && (
                <Button
                  variant="primary"
                  icon={<PlusIcon size={15} />}
                  onClick={() => setIsCreateOpen(true)}
                >
                  New Mailbox
                </Button>
              )}
            </div>

            {/* Infrastructure Status Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="adhi-panel rounded-xl p-4">
                <div className="text-[11px] font-mono uppercase text-zinc-400">Mailboxes</div>
                <div className="text-2xl font-semibold text-white mt-1 font-mono">
                  {accounts.length}
                </div>
                <div className="text-xs text-zinc-500 mt-0.5">Active workspaces</div>
              </div>
              <div className="adhi-panel rounded-xl p-4">
                <div className="text-[11px] font-mono uppercase text-zinc-400">Routing Domain</div>
                <div className="text-lg font-semibold text-white mt-1 font-mono truncate">
                  {domains[0] || "itzadhi.in"}
                </div>
                <div className="text-xs text-emerald-400 mt-0.5">Edge Email Routing</div>
              </div>
              <div className="adhi-panel rounded-xl p-4">
                <div className="text-[11px] font-mono uppercase text-zinc-400">Storage Engine</div>
                <div className="text-lg font-semibold text-white mt-1 font-mono">D1 + KV</div>
                <div className="text-xs text-zinc-500 mt-0.5">Zero-R2 · FTS5 Indexed</div>
              </div>
              <div className="adhi-panel rounded-xl p-4">
                <div className="text-[11px] font-mono uppercase text-zinc-400">Access Policy</div>
                <div className="text-lg font-semibold text-white mt-1 font-mono">
                  {currentUser?.role?.toUpperCase() || "OWNER"}
                </div>
                <div className="text-xs text-zinc-500 mt-0.5">Default-deny RBAC</div>
              </div>
            </div>

            {/* Mailboxes Grid */}
            {accounts.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2">
                {accounts.map((account) => (
                  <div
                    key={account.id}
                    className="adhi-panel group rounded-2xl p-5 flex items-center justify-between gap-4 hover:border-violet-500/40 transition-colors"
                  >
                    <RouterLink
                      to={`/mailbox/${encodeURIComponent(account.id)}/emails/inbox`}
                      className="flex items-center gap-4 min-w-0 flex-1 no-underline"
                    >
                      <MailboxAvatar mailbox={account} editable />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-semibold text-white truncate">
                            {account.name}
                          </span>
                          <span className="rounded bg-emerald-500/15 border border-emerald-500/25 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                            READY
                          </span>
                        </div>
                        <div className="text-xs font-mono text-zinc-400 truncate mt-0.5">
                          {account.email}
                        </div>
                      </div>
                    </RouterLink>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(account.email);
                          toastManager.add({ title: `Copied ${account.email}` });
                        }}
                        className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                        aria-label="Copy mailbox address"
                      >
                        <CopyIcon size={15} />
                      </button>

                      {!isConfigured && isElevated && (
                        <button
                          type="button"
                          onClick={() => {
                            setMailboxToDelete({ id: account.id, email: account.email });
                            setIsDeleteOpen(true);
                          }}
                          className="p-2 rounded-lg text-zinc-400 hover:text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer"
                          aria-label={`Delete mailbox ${account.email}`}
                        >
                          <TrashIcon size={15} />
                        </button>
                      )}

                      <RouterLink
                        to={`/mailbox/${encodeURIComponent(account.id)}/emails/inbox`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 text-xs font-medium text-white no-underline transition-colors ml-1"
                      >
                        <span>Open</span>
                        <ArrowRightIcon size={13} />
                      </RouterLink>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="adhi-panel rounded-2xl py-16 px-6 text-center">
                <EnvelopeIcon size={44} weight="thin" className="text-zinc-500 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-white mb-1">No mailboxes yet</h3>
                <p className="text-sm text-zinc-400 max-w-sm mx-auto mb-5">
                  Create your first developer mailbox to start triaging emails, CI alerts, and OTPs.
                </p>
                {!isConfigured && isElevated && (
                  <Button
                    variant="primary"
                    icon={<PlusIcon size={15} />}
                    onClick={() => setIsCreateOpen(true)}
                  >
                    Create Mailbox
                  </Button>
                )}
              </div>
            )}

            {/* Quick CLI & API Snippets */}
            <div className="adhi-panel rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <TerminalWindowIcon size={20} className="text-violet-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-white">Adhi Mail CLI &amp; API</div>
                  <div className="text-xs text-zinc-400 mt-0.5">
                    Stream live mail, run collection tests, and verify RBAC permissions directly from
                    your terminal.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 bg-black/50 border border-white/10 rounded-xl px-3.5 py-2 font-mono text-xs text-zinc-200 shrink-0">
                <span className="text-zinc-500">$</span>
                <span>npx adhimail search &quot;OTP&quot;</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText('npx adhimail search "OTP"');
                    toastManager.add({ title: "Copied CLI command" });
                  }}
                  className="text-zinc-400 hover:text-white ml-2 cursor-pointer"
                  aria-label="Copy CLI command"
                >
                  <CopyIcon size={14} />
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Create Mailbox Dialog */}
      <Dialog.Root open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <Dialog size="sm" className="p-6">
          <Dialog.Title className="text-base font-semibold mb-4">Create New Mailbox</Dialog.Title>
          <form onSubmit={handleCreate} className="space-y-4">
            {createError && (
              <Text variant="error" size="sm">
                {createError}
              </Text>
            )}
            <div>
              <span className="text-xs font-medium text-zinc-300 mb-1.5 block">Email Address</span>
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <Input
                    aria-label="Address prefix"
                    placeholder="dev"
                    size="sm"
                    value={newPrefix}
                    onChange={(e) => setNewPrefix(e.target.value)}
                    required
                  />
                </div>
                <span className="text-sm text-zinc-400">@</span>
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
                  <span className="text-sm font-mono text-zinc-300">
                    {selectedDomain || "itzadhi.in"}
                  </span>
                )}
              </div>
            </div>
            <Input
              label="Display Name"
              placeholder="Adhi Dev"
              size="sm"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Dialog.Close
                render={(props) => (
                  <Button {...props} variant="secondary" size="sm">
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

      {/* Delete Mailbox Dialog */}
      <Dialog.Root
        open={isDeleteOpen}
        onOpenChange={(open) => {
          setIsDeleteOpen(open);
          if (!open) setMailboxToDelete(null);
        }}
      >
        <Dialog size="sm" className="p-6">
          <Dialog.Title className="text-base font-semibold mb-2">Delete Mailbox</Dialog.Title>
          <Dialog.Description className="text-zinc-400 text-sm mb-5">
            Are you sure you want to delete{" "}
            <strong className="text-white">{mailboxToDelete?.email}</strong>? This removes all
            associated threads and rules.
          </Dialog.Description>
          <div className="flex justify-end gap-2">
            <Dialog.Close
              render={(props) => (
                <Button {...props} variant="secondary" size="sm">
                  Cancel
                </Button>
              )}
            />
            <Button variant="destructive" size="sm" loading={isDeleting} onClick={handleDelete}>
              Delete
            </Button>
          </div>
        </Dialog>
      </Dialog.Root>
    </div>
  );
}
