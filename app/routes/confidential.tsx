import { Button, Input } from "@cloudflare/kumo";
import { LockKeyIcon, ShieldCheckIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { BackgroundVideo } from "~/components/BackgroundVideo";

interface ConfidentialData {
  locked: boolean;
  subject: string;
  sender: string;
  senderName: string;
  html?: string;
  text?: string;
  expiresAt: string;
}

export function meta() {
  return [{ title: "Confidential Message · Adhi Mail" }];
}

export default function ConfidentialRoute() {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ConfidentialData | null>(null);
  const [passcode, setPasscode] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    fetch(`/api/v1/confidential/${encodeURIComponent(id)}`)
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as any;
        if (!res.ok) throw new Error(json.error || "Message unavailable or expired");
        setData(json as ConfidentialData);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load message"))
      .finally(() => setLoading(false));
  }, [id]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !passcode.trim()) return;
    setUnlocking(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/confidential/${encodeURIComponent(id)}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const json = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) throw new Error(json.error || "Incorrect passcode");
      setData(json as ConfidentialData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to unlock");
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      <BackgroundVideo />
      <div className="relative z-10 w-full max-w-2xl rounded-2xl border border-white/20 bg-zinc-950/85 p-5 sm:p-8 shadow-2xl backdrop-blur-xl text-white">
        <div className="flex items-center gap-3 pb-4 mb-5 border-b border-white/15">
          <div className="h-10 w-10 rounded-xl bg-violet-600/25 border border-violet-400/40 flex items-center justify-center text-violet-300 shrink-0">
            <LockKeyIcon size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold truncate">
              {data?.subject || "Confidential Email"}
            </h1>
            <p className="text-xs text-zinc-300 truncate">
              {data
                ? `From ${data.senderName} (${data.sender}) · Expires ${new Date(data.expiresAt).toLocaleString()}`
                : "Adhi Mail Confidential Viewer"}
            </p>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-zinc-300 py-8 text-center">Loading encrypted envelope...</p>
        ) : error && !data ? (
          <div className="rounded-xl border border-red-400/40 bg-red-950/60 p-4 flex items-center gap-3 text-sm text-red-100">
            <WarningCircleIcon size={20} className="shrink-0 text-red-300" />
            <span>{error}</span>
          </div>
        ) : data?.locked ? (
          <form onSubmit={handleUnlock} className="space-y-4">
            <p className="text-sm text-zinc-200">
              Enter the passcode shared by the sender to view this self-destructing message.
            </p>
            {error && (
              <div className="rounded-lg border border-red-400/40 bg-red-950/60 px-3 py-2 text-xs text-red-100">
                {error}
              </div>
            )}
            <Input
              label="Passcode"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter passcode"
              required
            />
            <Button type="submit" variant="primary" loading={unlocking} className="w-full sm:w-auto">
              Unlock Message
            </Button>
          </form>
        ) : data ? (
          <div className="space-y-4 select-none">
            <div className="rounded-xl border border-violet-400/30 bg-violet-950/35 px-3.5 py-2.5 flex items-center gap-2 text-xs text-violet-200">
              <ShieldCheckIcon size={16} className="shrink-0" />
              <span>Confidential mode active · Copying, forwarding, and printing are restricted.</span>
            </div>
            <iframe
              sandbox=""
              title={data.subject}
              srcDoc={`<!doctype html><html><head><style>body{margin:0;padding:16px;font-family:system-ui,-apple-system,sans-serif;background:#0e0e14;color:#f4f4f5;line-height:1.6;word-break:break-word}a{color:#c4b5fd}</style></head><body>${data.html || data.text || ""}</body></html>`}
              className="w-full min-h-[280px] rounded-xl border border-white/15 bg-[#0e0e14]"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
