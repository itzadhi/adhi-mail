import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import {
  CopyIcon,
  KeyIcon,
  PlusIcon,
  PulseIcon,
  TrashIcon,
  WebhooksLogoIcon,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import api from "~/services/api";
import type { ApiKeyItem, WebhookDelivery, WebhookItem } from "~/types";

export function WebhooksTab() {
  const toast = useKumoToastManager();
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [creating, setCreating] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [selectedDeliveries, setSelectedDeliveries] = useState<{
    webhookName: string;
    items: WebhookDelivery[];
  } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setWebhooks(await api.listWebhooks());
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to load webhooks",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    setCreating(true);
    try {
      const created = await api.createWebhook({
        name: name.trim(),
        url: url.trim(),
        events: ["message.received", "dev.alert"],
      });
      if (created.secret) setCreatedSecret(created.secret);
      toast.add({ title: "Webhook endpoint created" });
      setName("");
      setUrl("");
      await load();
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Could not create webhook",
        variant: "error",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this webhook endpoint?")) return;
    try {
      await api.deleteWebhook(id);
      setWebhooks((prev) => prev.filter((w) => w.id !== id));
      toast.add({ title: "Webhook deleted" });
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to delete webhook",
        variant: "error",
      });
    }
  };

  const inspectDeliveries = async (wh: WebhookItem) => {
    try {
      const items = await api.listWebhookDeliveries(wh.id);
      setSelectedDeliveries({ webhookName: wh.name, items });
    } catch {
      toast.add({ title: "Failed to load deliveries", variant: "error" });
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleCreate}
        className="adhi-panel rounded-2xl p-5 lg:col-span-5 space-y-4 h-fit"
      >
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <WebhooksLogoIcon size={16} className="text-violet-400" />
          Register Webhook Endpoint
        </h2>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Payloads are signed with HMAC-SHA256 (`X-Adhi-Signature`) and retried automatically via
          Cloudflare Queues.
        </p>

        {createdSecret && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-emerald-300">
              Signing secret — shown once
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono text-white bg-black/40 px-2.5 py-1.5 rounded border border-white/10 truncate">
                {createdSecret}
              </code>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<CopyIcon size={14} />}
                onClick={() => {
                  void navigator.clipboard?.writeText(createdSecret);
                  toast.add({ title: "Copied signing secret" });
                }}
              >
                Copy
              </Button>
            </div>
          </div>
        )}

        <Input
          label="Webhook Name"
          placeholder="CI Deploy Notifier"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <Input
          label="Destination HTTPS URL"
          type="url"
          placeholder="https://api.example.com/webhooks/adhimail"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
        />

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={creating}
          icon={<PlusIcon size={15} />}
        >
          Add Webhook
        </Button>
      </form>

      <div className="adhi-panel rounded-2xl p-5 lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Registered Webhooks</h2>
          <span className="text-xs font-mono text-zinc-400">{webhooks.length} endpoints</span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-500">Loading webhooks...</div>
        ) : webhooks.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-500 border border-dashed border-white/10 rounded-xl">
            No webhooks configured.
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {webhooks.map((wh) => (
              <div key={wh.id} className="py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">{wh.name}</span>
                    <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                      {wh.isActive ? "ACTIVE" : "PAUSED"}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-zinc-400 truncate mt-0.5">{wh.url}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<PulseIcon size={14} />}
                    onClick={() => void inspectDeliveries(wh)}
                  >
                    Logs
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    shape="square"
                    icon={<TrashIcon size={15} />}
                    onClick={() => void handleDelete(wh.id)}
                    aria-label="Delete webhook"
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {selectedDeliveries && (
          <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-white">
                Recent deliveries · {selectedDeliveries.webhookName}
              </span>
              <button
                type="button"
                className="text-xs text-zinc-400 hover:text-white"
                onClick={() => setSelectedDeliveries(null)}
              >
                Close
              </button>
            </div>
            {selectedDeliveries.items.length === 0 ? (
              <div className="text-xs text-zinc-500 py-2">No delivery attempts recorded yet.</div>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {selectedDeliveries.items.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between text-xs font-mono py-1 border-t border-white/5"
                  >
                    <span className="text-zinc-300">{d.eventType}</span>
                    <span className={d.status === "delivered" ? "text-emerald-400" : "text-amber-300"}>
                      HTTP {d.responseStatus || "—"} ({d.status})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function ApiKeysTab() {
  const toast = useKumoToastManager();
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("CLI & Automation Key");
  const [scopePreset, setScopePreset] = useState("full");
  const [expiresInDays, setExpiresInDays] = useState("90");
  const [creating, setCreating] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setKeys(await api.listApiKeys());
    } catch {
      // Handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const scopes =
        scopePreset === "full"
          ? ["*"]
          : scopePreset === "read_send"
            ? ["mailboxes:read", "mailboxes:send"]
            : ["mailboxes:read"];
      const res = await api.createApiKey({
        name: name.trim() || "API Key",
        scopes,
        expiresInDays: parseInt(expiresInDays, 10) || 90,
      });
      if (res.key) setRevealedKey(res.key);
      toast.add({ title: "API key created" });
      await load();
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to create API key",
        variant: "error",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!window.confirm("Revoke this API key? Requests using it will fail immediately.")) return;
    try {
      await api.revokeApiKey(id);
      setKeys((prev) => prev.filter((k) => k.id !== id));
      toast.add({ title: "API key revoked" });
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to revoke API key",
        variant: "error",
      });
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleCreate}
        className="adhi-panel rounded-2xl p-5 lg:col-span-5 space-y-4 h-fit"
      >
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <KeyIcon size={16} className="text-violet-400" />
          Mint Scoped API Key
        </h2>
        <p className="text-xs text-zinc-400">
          Keys are hashed with SHA-256 at rest and usable with the `adhimail` CLI or REST API.
        </p>

        {revealedKey && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-emerald-300">
              Secret API Key — shown only once
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono text-white bg-black/40 px-2.5 py-1.5 rounded border border-white/10 truncate">
                {revealedKey}
              </code>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<CopyIcon size={14} />}
                onClick={() => {
                  void navigator.clipboard?.writeText(revealedKey);
                  toast.add({ title: "Copied API key" });
                }}
              >
                Copy
              </Button>
            </div>
          </div>
        )}

        <Input
          label="Key Label"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Scopes</label>
            <select
              value={scopePreset}
              onChange={(e) => setScopePreset(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-2 text-sm text-white"
            >
              <option value="full">Full Access (*)</option>
              <option value="read_send">Read + Send</option>
              <option value="read">Read Only</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Expiry</label>
            <select
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-2 text-sm text-white"
            >
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="365">1 year</option>
            </select>
          </div>
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={creating}
          icon={<PlusIcon size={15} />}
        >
          Generate API Key
        </Button>
      </form>

      <div className="adhi-panel rounded-2xl p-5 lg:col-span-7">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-white">Active API Keys</h2>
          <span className="text-xs font-mono text-zinc-400">{keys.length} keys</span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-500">Loading keys...</div>
        ) : keys.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-500 border border-dashed border-white/10 rounded-xl">
            No API keys minted yet.
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {keys.map((k) => (
              <div key={k.id} className="py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-white">{k.name}</span>
                    <code className="rounded bg-white/5 border border-white/10 px-1.5 py-0.5 text-[11px] font-mono text-zinc-300">
                      {k.prefix}••••
                    </code>
                  </div>
                  <div className="text-xs text-zinc-400 mt-1 flex flex-wrap items-center gap-2 font-mono">
                    <span>scopes: {k.scopes.join(", ")}</span>
                    <span>·</span>
                    <span>created {new Date(k.createdAt).toLocaleDateString()}</span>
                    {k.lastUsedAt && (
                      <>
                        <span>·</span>
                        <span className="text-emerald-400">
                          used {new Date(k.lastUsedAt).toLocaleDateString()}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  shape="square"
                  icon={<TrashIcon size={15} />}
                  onClick={() => void handleRevoke(k.id)}
                  aria-label="Revoke API key"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
