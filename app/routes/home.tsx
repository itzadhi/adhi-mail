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
  LockKeyIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  ShieldCheckIcon,
  SignOutIcon,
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
import { SecurityTab } from "~/components/console/SecurityTab";
import { queryKeys } from "~/queries/keys";
import {
  useCreateMailbox,
  useDeleteMailbox,
  useMailboxes,
} from "~/queries/mailboxes";
import api from "~/services/api";

export function meta() {
  return [{ title: "Adhi Mail" }];
}

type ConsoleTab = "mailboxes" | "aliases" | "rules" | "webhooks" | "keys" | "team" | "audit" | "security";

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
    { id: "team", label: "Team & Access", icon: <UsersIcon size={15} />, visible: isElevated },
    { id: "audit", label: "Audit Log", icon: <ShieldCheckIcon size={15} />, visible: isElevated },
    { id: "security", label: "Security", icon: <LockKeyIcon size={15} />, visible: true },
  ];

  const isLoading = !configData;

  return (
    <div className="relative adhi-wash min-h-screen text-zinc-100 overflow-x-hidden">
      <BackgroundVideo />
      <CommandPalette />

      {/* Top Navigation Shell */}
      <header className="relative z-10 border-b border-white/15 bg-zinc-950/70 backdrop-blur-xl sticky top-0">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/adhi-logo.png"
              alt="Adhi Mail"
              className="h-9 w-9 rounded-xl object-cover ring-1 ring-white/20 shrink-0"
            />
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-semibold tracking-tight text-white text-base">Adhi Mail</span>
              <span className="hidden sm:inline-block rounded-md bg-white/10 border border-white/15 px-2 py-0.5 text-[11px] font-mono text-zinc-200">
                {domains[0] || "itzadhi.in"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              aria-label="API Docs"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 hover:bg-white/15 px-2.5 sm:px-3 py-1.5 text-xs text-white no-underline transition-colors"
            >
              <BookOpenIcon size={14} className="text-violet-300" />
              <span className="hidden sm:inline">API Docs</span>
            </a>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("adhi:open-palette"))}
              className="hidden md:inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs text-white transition-colors cursor-pointer"
            >
              <MagnifyingGlassIcon size={14} className="text-zinc-200" />
              <span>Quick Jump</span>
              <kbd className="rounded bg-black/40 border border-white/15 px-1.5 py-0.5 text-[10px] font-mono text-zinc-200">
                ⌘K
              </kbd>
            </button>

            {currentUser && (
              <div className="hidden sm:flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span className="font-mono text-white">{currentUser.username}</span>
                <span className="rounded bg-violet-500/30 border border-violet-400/40 px-1.5 py-0.5 text-[10px] font-mono uppercase text-white">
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

        {/* Workspace Navigation Tabs (horizontally scrollable on mobile) */}
        <div className="mx-auto max-w-5xl px-3 sm:px-6 flex items-center gap-1 overflow-x-auto no-scrollbar snap-x border-t border-white/10">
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
                      : "border-transparent text-zinc-300 hover:text-white"
                  }`}
                >
                  <span className={isActive ? "text-violet-300" : "text-zinc-400"}>{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto max-w-5xl px-4 sm:px-6 py-8">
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
          <TeamTab mailboxes={mailboxes} />
        ) : activeTab === "audit" ? (
          <AuditTab />
        ) : activeTab === "security" ? (
          <SecurityTab />
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-white">Mailboxes</h1>
                <p className="text-sm text-zinc-200 mt-1">
                  Select a mailbox to open your inbox, threads, and filters.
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

            {accounts.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2">
                {accounts.map((account) => (
                  <div
                    key={account.id}
                    className="adhi-panel group rounded-2xl p-5 flex items-center justify-between gap-4 hover:border-violet-400/50 transition-colors"
                  >
                    <RouterLink
                      to={`/mailbox/${encodeURIComponent(account.id)}/emails/inbox`}
                      className="flex items-center gap-4 min-w-0 flex-1 no-underline"
                    >
                      <MailboxAvatar mailbox={account} editable />
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-semibold text-white truncate">
                          {account.name}
                        </div>
                        <div className="text-xs font-mono text-zinc-300 truncate mt-0.5">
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
                        className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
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
                          className="p-2 rounded-lg text-zinc-300 hover:text-red-300 hover:bg-red-500/20 transition-colors cursor-pointer"
                          aria-label={`Delete mailbox ${account.email}`}
                        >
                          <TrashIcon size={15} />
                        </button>
                      )}

                      <RouterLink
                        to={`/mailbox/${encodeURIComponent(account.id)}/emails/inbox`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3.5 py-2 text-xs font-medium text-white no-underline transition-colors ml-1"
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
                <EnvelopeIcon size={44} weight="thin" className="text-zinc-300 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-white mb-1">No mailboxes assigned</h3>
                <p className="text-sm text-zinc-300 max-w-sm mx-auto mb-5">
                  {isElevated
                    ? "Create your first mailbox to start sending and receiving mail."
                    : "Ask your workspace Owner or Admin to assign a mailbox to your account."}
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
          </div>
        )}
      </main>

      {/* Create Mailbox Dialog */}
      <Dialog.Root open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <Dialog size="sm" className="p-6">
          <Dialog.Title className="text-base font-semibold text-white mb-4">
            Create New Mailbox
          </Dialog.Title>
          <form onSubmit={handleCreate} className="space-y-4">
            {createError && (
              <Text variant="error" size="sm">
                {createError}
              </Text>
            )}
            <div>
              <span className="text-xs font-medium text-zinc-200 mb-1.5 block">Email Address</span>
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
                <span className="text-sm text-zinc-300">@</span>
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
                  <span className="text-sm font-mono text-zinc-200">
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
          <Dialog.Title className="text-base font-semibold text-white mb-2">
            Delete Mailbox
          </Dialog.Title>
          <Dialog.Description className="text-zinc-300 text-sm mb-5">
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
