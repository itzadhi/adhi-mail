import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import { CopyIcon, ShieldCheckIcon, UserPlusIcon, UsersIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import api from "~/services/api";
import type { AuditLogItem, WorkspaceUser } from "~/types";

export function TeamTab() {
  const toast = useKumoToastManager();
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member" | "viewer" | "api_only">("member");
  const [inviting, setInviting] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);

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

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const res = await api.inviteUser({ email: inviteEmail.trim(), role: inviteRole });
      setInviteUrl(res.inviteUrl);
      toast.add({ title: `Invite generated for ${inviteEmail.trim()}` });
      setInviteEmail("");
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to invite user",
        variant: "error",
      });
    } finally {
      setInviting(false);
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
        onSubmit={handleInvite}
        className="adhi-panel rounded-2xl p-5 lg:col-span-5 space-y-4 h-fit"
      >
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <UserPlusIcon size={16} className="text-violet-400" />
          Invite Team Member
        </h2>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Workspace enforces default-deny access. Only invited identities or the permanent Owner (`itz.adhi206`) can authenticate.
        </p>

        {inviteUrl && (
          <div className="rounded-xl border border-violet-500/30 bg-violet-950/30 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-violet-200">
              One-time Invite Link (7d TTL)
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono text-white bg-black/40 px-2.5 py-1.5 rounded border border-white/10 truncate">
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
          placeholder="engineer@example.com"
          value={inviteEmail}
          onChange={(e) => setInviteEmail(e.target.value)}
          required
        />

        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-1.5">Role</label>
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as any)}
            className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-sm text-white"
          >
            <option value="member">Member (Read/Send assigned mailboxes)</option>
            <option value="viewer">Viewer (Read-only)</option>
            <option value="admin">Admin (Manage workspace except Owner)</option>
            <option value="api_only">API-Only (Service key, no UI login)</option>
          </select>
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={inviting}
          icon={<UserPlusIcon size={15} />}
        >
          Generate Invite Token
        </Button>
      </form>

      <div className="adhi-panel rounded-2xl p-5 lg:col-span-7">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <UsersIcon size={16} className="text-zinc-400" />
            Workspace Identities
          </h2>
          <span className="text-xs font-mono text-zinc-400">{users.length} accounts</span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-500">Loading directory...</div>
        ) : users.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-500 border border-dashed border-white/10 rounded-xl">
            Directory visible to Admins and Owner.
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {users.map((u) => {
              const isOwner = u.role === "owner" || u.username === "itz.adhi206";
              return (
                <div key={u.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {u.displayName || u.display_name || u.username}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase border ${
                          isOwner
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                            : "bg-violet-500/15 text-violet-300 border-violet-500/30"
                        }`}
                      >
                        {u.role}
                      </span>
                      {u.status !== "active" && (
                        <span className="rounded bg-red-500/15 border border-red-500/30 px-1.5 py-0.5 text-[10px] font-mono text-red-300 uppercase">
                          {u.status}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-zinc-400 mt-0.5 truncate">
                      {u.email}
                    </div>
                  </div>
                  {isOwner ? (
                    <span className="text-[11px] font-mono text-zinc-500">Immutable</span>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void toggleSuspend(u)}
                    >
                      {u.status === "active" ? "Suspend" : "Activate"}
                    </Button>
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
            <ShieldCheckIcon size={16} className="text-emerald-400" />
            Security Audit Trail
          </h2>
          <p className="text-xs text-zinc-400">
            Immutable log of privileged workspace actions, IP origins, and trace IDs.
          </p>
        </div>
        <input
          type="text"
          placeholder="Filter action or IP..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white w-full sm:w-64"
        />
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-zinc-500">Loading audit events...</div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-sm text-zinc-500 border border-dashed border-white/10 rounded-xl">
          No audit events recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-zinc-400 font-mono uppercase text-[10px]">
                <th className="py-2 pr-4">Timestamp</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Resource</th>
                <th className="py-2 pr-4">IP</th>
                <th className="py-2">Request ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-mono">
              {filtered.map((l) => (
                <tr key={l.id} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-4 text-zinc-400 whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-4">
                    <span className="rounded bg-violet-500/15 border border-violet-500/25 px-1.5 py-0.5 text-violet-200">
                      {l.action}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-zinc-300">
                    {l.resourceType}
                    {l.resourceId ? `:${l.resourceId.slice(0, 8)}` : ""}
                  </td>
                  <td className="py-2.5 pr-4 text-zinc-400">{l.ipAddress || "edge"}</td>
                  <td className="py-2.5 text-zinc-500">{l.requestId?.slice(0, 12) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
