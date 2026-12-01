import { useKumoToastManager } from "@cloudflare/kumo";
import {
  ArrowSquareOutIcon,
  CheckIcon,
  CodeIcon,
  CopyIcon,
  KeyIcon,
  LinkIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import type { Email } from "~/types";

export function DevBadge({ email }: { email: Email }) {
  const type = email.devType;
  const meta = email.devMetadata;
  if (!type && !meta?.otpCode && !meta?.magicLink) return null;

  const statusColor =
    meta?.status === "failed" || meta?.status === "triggered"
      ? "bg-red-500/15 text-red-300 border-red-500/30"
      : meta?.status === "success" || meta?.status === "passed" || meta?.status === "resolved"
        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
        : "bg-violet-500/15 text-violet-300 border-violet-500/30";

  return (
    <div className="inline-flex items-center gap-1 shrink-0">
      {type && (
        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase ${statusColor}`}>
          {type}
          {meta?.prNumber ? ` #${meta.prNumber}` : meta?.issueNumber ? ` #${meta.issueNumber}` : ""}
        </span>
      )}
      {meta?.otpCode && (
        <span className="rounded border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-mono text-amber-200">
          OTP
        </span>
      )}
    </div>
  );
}

export function DevNotificationBar({ email }: { email: Email }) {
  const toast = useKumoToastManager();
  const [copiedOtp, setCopiedOtp] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const meta = email.devMetadata;
  const hasDevInfo =
    Boolean(email.devType) ||
    Boolean(meta?.otpCode) ||
    Boolean(meta?.magicLink) ||
    Boolean(meta?.url) ||
    Boolean(meta?.stackTrace) ||
    Boolean(email.bodyTruncated);

  if (!hasDevInfo) return null;

  const copyOtp = () => {
    if (!meta?.otpCode) return;
    void navigator.clipboard?.writeText(meta.otpCode);
    setCopiedOtp(true);
    toast.add({ title: `Copied OTP ${meta.otpCode}` });
    setTimeout(() => setCopiedOtp(false), 2000);
  };

  const copyMagicLink = () => {
    if (!meta?.magicLink) return;
    void navigator.clipboard?.writeText(meta.magicLink);
    setCopiedLink(true);
    toast.add({ title: "Copied verification link" });
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="px-4 py-3 border-b border-white/10 bg-white/[0.03] space-y-2.5 md:px-6">
      <div className="flex flex-wrap items-center gap-2">
        {email.devType && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/15 px-2.5 py-1 text-xs font-mono text-violet-200 uppercase">
            <CodeIcon size={13} />
            {email.devType}
            {meta?.repo ? ` · ${meta.repo}` : ""}
            {meta?.status ? ` · ${meta.status}` : ""}
          </span>
        )}

        {meta?.otpCode && (
          <button
            type="button"
            onClick={copyOtp}
            className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1 text-xs font-mono text-amber-200 transition-colors cursor-pointer"
          >
            <KeyIcon size={13} />
            <span>OTP: {meta.otpCode}</span>
            {copiedOtp ? <CheckIcon size={13} className="text-emerald-400" /> : <CopyIcon size={13} />}
          </button>
        )}

        {meta?.magicLink && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={copyMagicLink}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1 text-xs text-zinc-200 transition-colors cursor-pointer"
            >
              <LinkIcon size={13} />
              <span>{copiedLink ? "Copied Link" : "Copy Magic Link"}</span>
            </button>
            <a
              href={meta.magicLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-2 py-1 text-xs text-zinc-200 no-underline"
              aria-label="Open magic link"
            >
              <ArrowSquareOutIcon size={13} />
            </a>
          </div>
        )}

        {meta?.url && (
          <a
            href={meta.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1 text-xs text-zinc-200 no-underline"
          >
            <span>Open {meta.prNumber ? `PR #${meta.prNumber}` : meta.issueNumber ? `Issue #${meta.issueNumber}` : "Event"}</span>
            <ArrowSquareOutIcon size={13} />
          </a>
        )}
      </div>

      {meta?.stackTrace && (
        <pre className="rounded-xl border border-red-500/25 bg-black/50 p-3 text-[11px] font-mono text-red-200 overflow-x-auto max-h-36">
          {meta.stackTrace}
        </pre>
      )}

      {email.bodyTruncated && (
        <div className="flex items-center gap-2 text-xs text-amber-300">
          <WarningIcon size={14} />
          <span>Message body exceeded 1 MB and was truncated for storage efficiency.</span>
        </div>
      )}
    </div>
  );
}
