import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import { CopyIcon, ShieldCheckIcon, UserPlusIcon, UsersIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import api from "~/services/api";
import type { AuditLogItem, Mailbox, WorkspaceUser } from "~/types";

export function TeamTab({ mailboxes = [] }: { mailboxes?: Mailbox[] }) {
  const toast = useKumoToastManager();
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [mode, setMode] = useState<"direct" | "invite">("direct");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<"admin" | "member" | "viewer" | "api_only">("member");
  const [selectedMailboxIds, setSelectedMailboxIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);

  useEffect(() => {
    if (selectedMailboxIds.length === 0 && mailboxes.length > 0) {
      setSelectedMailboxIds(mailboxes.map((m) => m.id));
    }
  }, [mailboxes]);

  const loadUsers = async () => {
    setLoading(true);
    try {
      setUsers(await api.listUsers());
    } catch {
      // Non-admins may get 403
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setInviteUrl(null);
    try {
      if (mode === "direct") {
        const local = email.trim().split("@")[0].replace(/[^a-z0-9._-]/gi, "").toLowerCase();
        await api.createUser({
          email: email.trim(),
          username: username.trim() || local,
          displayName: displayName.trim() || local,
          role,
          mailboxIds: selectedMailboxIds,
        });
        toast.add({ title: `Added ${email.trim()} (${role})` });
        setEmail("");
        setUsername("");
        setDisplayName("");
        await loadUsers();
      } else {
        const res = await api.inviteUser({ email: email.trim(), role });
        setInviteUrl(res.inviteUrl);
        toast.add({ title: `Invite link generated for ${email.trim()}` });
        setEmail("");
      }
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to grant access",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleMailboxForExistingUser = async (user: WorkspaceUser, mailboxId: string) => {
    const current = user.assignedMailboxes || [];
    const exists = current.some((a) => a.mailboxId === mailboxId && a.permission !== "deny");
    const nextAssignments = exists
      ? current
          .filter((a) => a.mailboxId !== mailboxId)
          .map((a) => ({
            mailboxId: a.mailboxId,
            permission: a.permission as "admin" | "read_write" | "read_only" | "deny",
          }))
      : [
          ...current.map((a) => ({
            mailboxId: a.mailboxId,
            permission: a.permission as "admin" | "read_write" | "read_only" | "deny",
          })),
          {
            mailboxId,
            permission: (user.role === "viewer" ? "read_only" : "read_write") as
              | "admin"
              | "read_write"
              | "read_only"
              | "deny",
          },
        ];

    try {
      await api.updateUserMailboxes(user.id, nextAssignments);
      toast.add({ title: `Updated mailbox access for ${user.username}` });
      await loadUsers();
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Could not update mailbox access",
        variant: "error",
      });
    }
  };

  const toggleSuspend = async (user: WorkspaceUser) => {
    const nextStatus = user.status === "active" ? "suspended" : "active";
    try {
      await api.updateUserStatus(user.id, nextStatus);
      toast.add({ title: `User ${user.username} ${nextStatus}` });
      await loadUsers();
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Action denied",
        variant: "error",
      });
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleSubmit}
        className="adhi-panel rounded-2xl p-5 lg:col-span-5 space-y-4 h-fit"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <UserPlusIcon size={16} className="text-violet-300" />
            Grant Workspace Access
          </h2>
          <div className="flex rounded-lg border border-white/15 bg-black/40 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("direct")}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                mode === "direct" ? "bg-violet-600 text-white" : "text-zinc-300 hover:text-white"
              }`}
            >
              Add Directly
            </button>
            <button
              type="button"
              onClick={() => setMode("invite")}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                mode === "invite" ? "bg-violet-600 text-white" : "text-zinc-300 hover:text-white"
              }`}
            >
              Invite Link
            </button>
          </div>
        </div>

        <p className="text-xs text-zinc-300 leading-relaxed">
          {mode === "direct"
            ? "Add a user immediately so they can sign in right away using their email OTP."
            : "Generate a one-time 7-day invite link they can open to create their account."}
        </p>

        {inviteUrl && (
          <div className="rounded-xl border border-violet-400/40 bg-violet-950/50 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-white">One-time Invite Link (7d TTL)</div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono text-white bg-black/50 px-2.5 py-1.5 rounded border border-white/15 truncate">
                {inviteUrl}
              </code>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<CopyIcon size={14} />}
                onClick={() => {
                  void navigator.clipboard?.writeText(inviteUrl);
                  toast.add({ title: "Copied invite link" });
                }}
              >
                Copy
              </Button>
            </div>
          </div>
        )}

        <Input
          label="Email Address"
          type="email"
          placeholder="teammate@gmail.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        {mode === "direct" && (
          <div className="grid grid-cols-2 gap-2.5">
            <Input
              label="Username"
              placeholder="alex"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <Input
              label="Display Name"
              placeholder="Alex"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-zinc-200 mb-1.5">Role</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as any)}
            className="w-full rounded-lg border border-white/20 bg-zinc-900 px-3 py-2 text-sm text-white"
          >
            <option value="member">Member (Read &amp; Send assigned mailboxes)</option>
            <option value="viewer">Viewer (Read-only assigned mailboxes)</option>
            <option value="admin">Admin (Manage all mailboxes &amp; users)</option>
            <option value="api_only">API-Only (Service token access)</option>
          </select>
        </div>

        {mode === "direct" && (role === "member" || role === "viewer") && mailboxes.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-zinc-200">Assign Mailboxes</div>
            <div className="space-y-1.5 rounded-xl border border-white/15 bg-black/30 p-3">
              {mailboxes.map((mb) => {
                const checked = selectedMailboxIds.includes(mb.id);
                return (
                  <label
                    key={mb.id}
                    className="flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedMailboxIds((prev) =>
                          checked ? prev.filter((id) => id !== mb.id) : [...prev, mb.id]
                        )
                      }
                      className="rounded border-white/30"
                    />
                    <span className="font-mono text-white">{mb.email}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={submitting}
          icon={<UserPlusIcon size={15} />}
        >
          {mode === "direct" ? "Add User" : "Generate Invite Link"}
        </Button>
      </form>

      <div className="adhi-panel rounded-2xl p-5 lg:col-span-7">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <UsersIcon size={16} className="text-zinc-300" />
            Workspace Identities
          </h2>
          <span className="text-xs font-mono text-zinc-300">{users.length} accounts</span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-300">Loading directory...</div>
        ) : users.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-300 border border-dashed border-white/15 rounded-xl">
            Directory visible to Admins and Owner.
          </div>
        ) : (
          <div className="divide-y divide-white/15">
            {users.map((u) => {
              const isOwner = u.role === "owner" || u.username === "itz.adhi206";
              const isScoped = u.role === "member" || u.role === "viewer";
              return (
                <div key={u.id} className="py-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-white">
                          {u.displayName || u.display_name || u.username}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase border ${
                            isOwner
                              ? "bg-amber-500/20 text-amber-200 border-amber-400/40"
                              : "bg-violet-500/25 text-violet-100 border-violet-400/40"
                          }`}
                        >
                          {u.role}
                        </span>
                        {u.status !== "active" && (
                          <span className="rounded bg-red-500/25 border border-red-400/40 px-1.5 py-0.5 text-[10px] font-mono text-red-100 uppercase">
                            {u.status}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-zinc-300 mt-0.5 truncate">
                        {u.email}
                      </div>
                    </div>
                    {isOwner ? (
                      <span className="text-[11px] font-mono text-zinc-300">Immutable</span>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => void toggleSuspend(u)}>
                        {u.status === "active" ? "Suspend" : "Activate"}
                      </Button>
                    )}
                  </div>

                  {isScoped && mailboxes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-zinc-300 mr-1">Mailboxes:</span>
                      {mailboxes.map((mb) => {
                        const assigned = (u.assignedMailboxes || []).some(
                          (a) => a.mailboxId === mb.id && a.permission !== "deny"
                        );
                        return (
                          <button
                            key={mb.id}
                            type="button"
                            onClick={() => void toggleMailboxForExistingUser(u, mb.id)}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-mono border cursor-pointer transition-colors ${
                              assigned
                                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-100"
                                : "bg-white/5 border-white/15 text-zinc-300 hover:text-white"
                            }`}
                          >
                            {assigned ? "✓ " : "+ "}
                            {mb.email}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function AuditTab() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    setLoading(true);
    api
      .listAuditLogs(100)
      .then(setLogs)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = logs.filter(
    (l) =>
      !filter ||
      l.action.toLowerCase().includes(filter.toLowerCase()) ||
      l.resourceType.toLowerCase().includes(filter.toLowerCase()) ||
      (l.ipAddress || "").includes(filter)
  );

  return (
    <div className="adhi-panel rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <ShieldCheckIcon size={16} className="text-emerald-300" />
            Security Audit Trail
          </h2>
          <p className="text-xs text-zinc-300">
            Privileged workspace actions, IP origins, and trace IDs.
          </p>
        </div>
        <input
          type="text"
          placeholder="Filter action or IP..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-white/20 bg-zinc-900 px-3 py-1.5 text-xs text-white w-full sm:w-64"
        />
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-zinc-300">Loading audit events...</div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-sm text-zinc-300 border border-dashed border-white/15 rounded-xl">
          No audit events recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/15 text-zinc-300 font-mono uppercase text-[10px]">
                <th className="py-2 pr-4">Timestamp</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Resource</th>
                <th className="py-2 pr-4">IP</th>
                <th className="py-2">Request ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 font-mono">
              {filtered.map((l) => (
                <tr key={l.id} className="hover:bg-white/[0.04]">
                  <td className="py-2.5 pr-4 text-zinc-300 whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-4">
                    <span className="rounded bg-violet-500/25 border border-violet-400/40 px-1.5 py-0.5 text-white">
                      {l.action}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-zinc-200">
                    {l.resourceType}
                    {l.resourceId ? `:${l.resourceId.slice(0, 8)}` : ""}
                  </td>
                  <td className="py-2.5 pr-4 text-zinc-300">{l.ipAddress || "edge"}</td>
                  <td className="py-2.5 text-zinc-400">{l.requestId?.slice(0, 12) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
