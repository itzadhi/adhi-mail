import { useKumoToastManager } from "@cloudflare/kumo";
import { ArrowBendUpLeftIcon, SparkleIcon, XIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useUIStore } from "~/hooks/useUIStore";
import api from "~/services/api";
import type { Email } from "~/types";

export function EmailAiInsights({ email }: { email: Email }) {
  const toast = useKumoToastManager();
  const { startCompose } = useUIStore();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<{
    summary: string;
    actionItems: string[];
    urgency: "low" | "medium" | "high";
    suggestedReplies: string[];
  } | null>(null);

  useEffect(() => {
    setData(null);
    setLoading(false);
  }, [email.id]);

  const summarize = async () => {
    setLoading(true);
    try {
      const res = await api.aiSummarize({
        subject: email.subject,
        sender: email.sender,
        body: email.bodyText || email.body || email.snippet || "",
      });
      setData(res);
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : "Could not summarize email",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  if (!data) {
    return (
      <div className="px-4 py-2 border-b border-white/10 bg-white/[0.02] flex items-center justify-between md:px-6">
        <span className="text-[11px] text-zinc-300">Instant AI triage &amp; reply suggestions</span>
        <button
          type="button"
          onClick={() => void summarize()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-600/20 hover:bg-violet-600/35 px-2.5 py-1 text-xs font-medium text-white transition-colors cursor-pointer disabled:opacity-50"
        >
          <SparkleIcon size={13} className="text-violet-300" />
          <span>{loading ? "Summarizing..." : "AI Summarize"}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="px-4 py-3 border-b border-violet-400/30 bg-violet-950/35 space-y-2 md:px-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <SparkleIcon size={14} className="text-violet-300 shrink-0" />
          <span className="text-xs font-semibold text-white">AI Summary</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase border ${
              data.urgency === "high"
                ? "border-red-400/40 bg-red-500/20 text-red-200"
                : data.urgency === "low"
                  ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                  : "border-amber-400/40 bg-amber-500/20 text-amber-200"
            }`}
          >
            {data.urgency}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setData(null)}
          className="text-zinc-300 hover:text-white p-0.5 cursor-pointer"
          aria-label="Dismiss AI summary"
        >
          <XIcon size={14} />
        </button>
      </div>

      <p className="text-xs leading-relaxed text-zinc-100">{data.summary}</p>

      {data.actionItems.length > 0 && (
        <ul className="list-disc pl-4 space-y-0.5 text-xs text-zinc-200">
          {data.actionItems.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      )}

      {data.suggestedReplies.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] text-zinc-300 mr-1">Smart reply:</span>
          {data.suggestedReplies.map((reply, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() =>
                startCompose({
                  mode: "reply",
                  originalEmail: email,
                  draftEmail: {
                    ...email,
                    id: "",
                    recipient: email.sender,
                    subject: email.subject.startsWith("Re: ") ? email.subject : `Re: ${email.subject}`,
                    body: `<p>${reply}</p>`,
                  },
                })
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] text-white cursor-pointer transition-colors"
            >
              <ArrowBendUpLeftIcon size={11} />
              <span className="truncate max-w-[240px]">{reply}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
