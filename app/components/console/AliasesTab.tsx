import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import { AtIcon, ClockIcon, CopyIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import api from "~/services/api";
import type { AliasItem, Mailbox } from "~/types";

interface AliasesTabProps {
  mailboxes: Mailbox[];
  domains: string[];
}

export function AliasesTab({ mailboxes, domains }: AliasesTabProps) {
  const toast = useKumoToastManager();
  const [selectedMailboxId, setSelectedMailboxId] = useState(mailboxes[0]?.id || "");
  const [aliases, setAliases] = useState<AliasItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [prefix, setPrefix] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [ttlDays, setTtlDays] = useState("30");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!selectedMailboxId && mailboxes.length > 0) {
      setSelectedMailboxId(mailboxes[0].id);
    }
  }, [mailboxes, selectedMailboxId]);

  const loadAliases = async (mbId: string) => {
    if (!mbId) return;
    setLoading(true);
    try {
      const list = await api.listAliases(mbId);
      setAliases(list);
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to load aliases",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedMailboxId) void loadAliases(selectedMailboxId);
  }, [selectedMailboxId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMailboxId || !prefix.trim() || !name.trim()) return;
    setCreating(true);
    try {
      const days = parseInt(ttlDays, 10);
      const expiresAt =
        days > 0 ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString() : undefined;
      await api.createAlias(selectedMailboxId, {
        prefix: prefix.trim().toLowerCase(),
        domain: domains[0],
        name: name.trim(),
        description: description.trim() || undefined,
        expiresAt,
      });
      toast.add({ title: `Alias ${prefix.trim()}@${domains[0] || "itzadhi.in"} created` });
      setPrefix("");
      setName("");
      setDescription("");
      await loadAliases(selectedMailboxId);
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to create alias",
        variant: "error",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (aliasId: string) => {
    if (!selectedMailboxId || !window.confirm("Delete this project alias?")) return;
    try {
      await api.deleteAlias(selectedMailboxId, aliasId);
      setAliases((prev) => prev.filter((a) => a.id !== aliasId));
      toast.add({ title: "Alias deleted" });
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to delete alias",
        variant: "error",
      });
    }
  };

  if (mailboxes.length === 0) {
    return (
      <div className="adhi-panel rounded-2xl p-8 text-center text-sm text-zinc-400">
        Create a mailbox first to configure project aliases.
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Create Form */}
      <form
        onSubmit={handleCreate}
        className="adhi-panel rounded-2xl p-5 lg:col-span-5 space-y-4 h-fit"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <AtIcon size={16} className="text-violet-400" />
            New Project Alias
          </h2>
          <span className="text-[11px] font-mono text-zinc-400">@{domains[0] || "itzadhi.in"}</span>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-1.5">Target Mailbox</label>
          <select
            value={selectedMailboxId}
            onChange={(e) => setSelectedMailboxId(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-sm text-white"
          >
            {mailboxes.map((mb) => (
              <option key={mb.id} value={mb.id}>
                {mb.email}
              </option>
            ))}
          </select>
        </div>

        <Input
          label="Alias Prefix"
          placeholder="github-ci"
          value={prefix}
          onChange={(e) => setPrefix(e.target.value.replace(/[^a-z0-9-]/gi, ""))}
          required
        />

        <Input
          label="Project / Service Name"
          placeholder="GitHub Actions CI"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <Input
          label="Notes (optional)"
          placeholder="Routes CI alerts & preview URLs"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-1.5">Auto-Expiry TTL</label>
          <select
            value={ttlDays}
            onChange={(e) => setTtlDays(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-sm text-white"
          >
            <option value="1">24 Hours (Disposable)</option>
            <option value="7">7 Days</option>
            <option value="30">30 Days</option>
            <option value="90">90 Days</option>
            <option value="0">Never Expires</option>
          </select>
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={creating}
          icon={<PlusIcon size={15} />}
        >
          Create Alias
        </Button>
      </form>

      {/* List */}
      <div className="adhi-panel rounded-2xl p-5 lg:col-span-7">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Active Aliases</h2>
            <p className="text-xs text-zinc-400">
              Scoped addresses that route inbound mail directly into the target mailbox.
            </p>
          </div>
          <span className="text-xs font-mono text-zinc-400">{aliases.length} total</span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-500">Loading aliases...</div>
        ) : aliases.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-500 border border-dashed border-white/10 rounded-xl">
            No aliases configured for this mailbox yet.
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {aliases.map((alias) => (
              <div
                key={alias.id}
                className="py-3.5 flex items-center justify-between gap-4 group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-medium text-white truncate">
                      {alias.aliasEmail}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(alias.aliasEmail);
                        toast.add({ title: "Copied alias address" });
                      }}
                      className="text-zinc-500 hover:text-white p-1 rounded"
                      aria-label="Copy alias email"
                    >
                      <CopyIcon size={13} />
                    </button>
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-2 flex-wrap">
                    <span className="text-zinc-200">{alias.name}</span>
                    {alias.description && <span>· {alias.description}</span>}
                    {alias.expiresAt && (
                      <span className="inline-flex items-center gap-1 text-amber-300/90 font-mono text-[11px]">
                        <ClockIcon size={12} />
                        exp {new Date(alias.expiresAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  shape="square"
                  icon={<TrashIcon size={15} />}
                  onClick={() => void handleDelete(alias.id)}
                  aria-label="Delete alias"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
