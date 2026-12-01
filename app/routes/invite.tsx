import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import { CheckCircleIcon, EnvelopeSimpleIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { BackgroundVideo } from "~/components/BackgroundVideo";

export function meta() {
  return [{ title: "Accept Invite · Adhi Mail" }];
}

export default function InviteRoute() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const toast = useKumoToastManager();

  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setError("Missing invite token.");
      setLoading(false);
      return;
    }
    fetch(`/api/v1/users/invite/preview?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          email?: string;
          role?: string;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || "Invite is invalid or expired");
        setEmail(data.email || "");
        setRole(data.role || "member");
        const local = (data.email || "").split("@")[0] || "";
        setUsername(local.replace(/[^a-z0-9._-]/gi, "").toLowerCase());
        setDisplayName(local);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Invite is invalid or expired");
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/v1/users/invite/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, username: username.trim(), displayName: displayName.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not accept invite");
      toast.add({ title: "Welcome to Adhi Mail!" });
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to accept invite");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-12 overflow-hidden">
      <BackgroundVideo />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/20 bg-zinc-950/75 p-7 shadow-2xl backdrop-blur-xl sm:p-8">
        <div className="mb-6 flex items-center gap-3.5">
          <img
            src="/adhi-logo.png"
            alt="Adhi Mail"
            className="h-12 w-12 rounded-xl object-cover ring-1 ring-white/20"
          />
          <div>
            <h1 className="text-xl font-semibold text-white">Join Adhi Mail</h1>
            <p className="text-xs text-zinc-300 mt-0.5">Workspace Invitation</p>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-zinc-300">Verifying invite link...</div>
        ) : error ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-red-400/40 bg-red-950/75 px-4 py-3 text-sm text-red-100">
              {error}
            </div>
            <Button variant="secondary" className="w-full" onClick={() => window.location.assign("/login")}>
              Go to Sign In
            </Button>
          </div>
        ) : (
          <form onSubmit={handleAccept} className="space-y-4">
            <div className="rounded-xl border border-white/15 bg-white/10 p-3.5 text-xs text-zinc-200 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-mono text-white">
                <EnvelopeSimpleIcon size={15} className="text-violet-300" />
                {email}
              </span>
              <span className="rounded bg-violet-500/30 border border-violet-400/40 px-2 py-0.5 font-mono uppercase text-[10px] text-white">
                {role}
              </span>
            </div>

            <Input
              label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
              placeholder="alex"
              required
            />

            <Input
              label="Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Alex"
              required
            />

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={submitting}
              icon={<CheckCircleIcon size={17} />}
            >
              Accept Invite &amp; Enter
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
