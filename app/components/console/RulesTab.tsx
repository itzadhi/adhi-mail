import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import { LightningIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import api from "~/services/api";
import type { Mailbox, RuleAction, RuleCondition, RuleItem } from "~/types";

interface RulesTabProps {
  mailboxes: Mailbox[];
}

export function RulesTab({ mailboxes }: RulesTabProps) {
  const toast = useKumoToastManager();
  const [selectedMailboxId, setSelectedMailboxId] = useState(mailboxes[0]?.id || "");
  const [rules, setRules] = useState<RuleItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [name, setName] = useState("");
  const [field, setField] = useState<RuleCondition["field"]>("sender");
  const [operator, setOperator] = useState<RuleCondition["operator"]>("contains");
  const [value, setValue] = useState("");
  const [actionType, setActionType] = useState<RuleAction["type"]>("label");
  const [actionTarget, setActionTarget] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!selectedMailboxId && mailboxes.length > 0) {
      setSelectedMailboxId(mailboxes[0].id);
    }
  }, [mailboxes, selectedMailboxId]);

  const loadRules = async (mbId: string) => {
    if (!mbId) return;
    setLoading(true);
    try {
      setRules(await api.listRules(mbId));
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to load rules",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedMailboxId) void loadRules(selectedMailboxId);
  }, [selectedMailboxId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMailboxId || !name.trim() || !value.trim()) return;
    setCreating(true);
    try {
      const action: RuleAction = { type: actionType };
      if (actionType === "label") action.label = actionTarget || "triaged";
      if (actionType === "forward") action.forwardTo = actionTarget;
      if (actionType === "webhook") action.webhookUrl = actionTarget;
      if (actionType === "auto_reply") action.replyBody = actionTarget;

      await api.createRule(selectedMailboxId, {
        name: name.trim(),
        priority: 10,
        conditions: [{ field, operator, value: value.trim() }],
        actions: [action],
      });
      toast.add({ title: "Automation rule created" });
      setName("");
      setValue("");
      setActionTarget("");
      await loadRules(selectedMailboxId);
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to create rule",
        variant: "error",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (ruleId: string) => {
    if (!selectedMailboxId || !window.confirm("Delete this automation rule?")) return;
    try {
      await api.deleteRule(selectedMailboxId, ruleId);
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      toast.add({ title: "Rule deleted" });
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Failed to delete rule",
        variant: "error",
      });
    }
  };

  if (mailboxes.length === 0) {
    return (
      <div className="adhi-panel rounded-2xl p-8 text-center text-sm text-zinc-400">
        Create a mailbox first to configure inbound automation rules.
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleCreate}
        className="adhi-panel rounded-2xl p-5 lg:col-span-5 space-y-4 h-fit"
      >
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <LightningIcon size={16} className="text-amber-400" />
          New Automation Rule
        </h2>

        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-1.5">Mailbox</label>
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
          label="Rule Name"
          placeholder="Auto-label GitHub CI alerts"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">When Field</label>
            <select
              value={field}
              onChange={(e) => setField(e.target.value as RuleCondition["field"])}
              className="w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-2 text-sm text-white"
            >
              <option value="sender">Sender</option>
              <option value="subject">Subject</option>
              <option value="recipient">Recipient</option>
              <option value="body">Body</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Operator</label>
            <select
              value={operator}
              onChange={(e) => setOperator(e.target.value as RuleCondition["operator"])}
              className="w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-2 text-sm text-white"
            >
              <option value="contains">Contains</option>
              <option value="equals">Equals</option>
              <option value="starts_with">Starts with</option>
              <option value="ends_with">Ends with</option>
              <option value="regex">Regex</option>
            </select>
          </div>
        </div>

        <Input
          label="Match Value"
          placeholder="notifications@github.com"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          required
        />

        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-1.5">Action</label>
          <select
            value={actionType}
            onChange={(e) => setActionType(e.target.value as RuleAction["type"])}
            className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-sm text-white"
          >
            <option value="label">Apply Label</option>
            <option value="archive">Archive Automatically</option>
            <option value="mark_read">Mark as Read</option>
            <option value="mark_starred">Star Message</option>
            <option value="forward">Forward to Email</option>
            <option value="webhook">Trigger Webhook URL</option>
          </select>
        </div>

        {(actionType === "label" || actionType === "forward" || actionType === "webhook") && (
          <Input
            label={
              actionType === "label"
                ? "Label Name"
                : actionType === "forward"
                  ? "Forward Address"
                  : "Webhook Endpoint URL"
            }
            placeholder={
              actionType === "label"
                ? "ci-cd"
                : actionType === "forward"
                  ? "team@example.com"
                  : "https://hooks.example.com/mail"
            }
            value={actionTarget}
            onChange={(e) => setActionTarget(e.target.value)}
            required
          />
        )}

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={creating}
          icon={<PlusIcon size={15} />}
        >
          Save Rule
        </Button>
      </form>

      <div className="adhi-panel rounded-2xl p-5 lg:col-span-7">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Configured Rules</h2>
            <p className="text-xs text-zinc-400">
              Evaluated synchronously in priority order during inbound queue ingestion.
            </p>
          </div>
          <span className="text-xs font-mono text-zinc-400">{rules.length} active</span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-zinc-500">Loading rules...</div>
        ) : rules.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-500 border border-dashed border-white/10 rounded-xl">
            No rules configured yet.
          </div>
        ) : (
          <div className="space-y-3">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex items-start justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">{rule.name}</span>
                    <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                      ACTIVE
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-zinc-300">
                    <span className="text-zinc-500">IF</span>
                    {rule.conditions.map((c, idx) => (
                      <span key={idx} className="rounded bg-white/5 px-2 py-0.5 border border-white/10">
                        {c.field} {c.operator} &quot;{c.value}&quot;
                      </span>
                    ))}
                    <span className="text-zinc-500">THEN</span>
                    {rule.actions.map((a, idx) => (
                      <span
                        key={idx}
                        className="rounded bg-violet-500/15 text-violet-200 px-2 py-0.5 border border-violet-500/30"
                      >
                        {a.type}
                        {a.label ? `: ${a.label}` : a.forwardTo ? `: ${a.forwardTo}` : ""}
                      </span>
                    ))}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  shape="square"
                  icon={<TrashIcon size={15} />}
                  onClick={() => void handleDelete(rule.id)}
                  aria-label="Delete rule"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
