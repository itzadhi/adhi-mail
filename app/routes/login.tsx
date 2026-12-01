import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import {
  EnvelopeSimpleIcon,
  LockKeyIcon,
  ShieldCheckIcon,
  TerminalWindowIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { BackgroundVideo } from "~/components/BackgroundVideo";

export function meta() {
  return [{ title: "Sign in · Adhi Mail" }];
}

export default function LoginRoute() {
  const toast = useKumoToastManager();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const requestCode = async () => {
    setBusy(true);
    setErrorMessage("");
    try {
      const response = await fetch("/api/v1/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        debugCode?: string;
      };
      if (!response.ok) throw new Error(data.error || "Could not send verification code");
      setStep("code");
      if (data.debugCode) {
        setCode(data.debugCode);
        toast.add({ title: `Code generated: ${data.debugCode}` });
      } else {
        toast.add({ title: "Verification code sent to email" });
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not send code");
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    setBusy(true);
    setErrorMessage("");
    try {
      const response = await fetch("/api/v1/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Invalid verification code");
      window.location.assign("/");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Invalid code");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-12 overflow-hidden">
      <BackgroundVideo variant="landing" />

      <div className="relative z-10 w-full max-w-md">
        {/* Top pill */}
        <div className="mb-4 flex items-center justify-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-zinc-950/75 px-3.5 py-1.5 text-xs font-mono text-zinc-300 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>edge-mail · itzadhi.in</span>
          </div>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-white/15 bg-zinc-950/80 p-7 shadow-2xl backdrop-blur-xl sm:p-8">
          <div className="mb-6 flex items-center gap-3.5">
            <img
              src="/adhi-logo.png"
              alt="Adhi Mail"
              className="h-12 w-12 rounded-xl object-cover ring-1 ring-white/15"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight text-white">Adhi Mail</h1>
                <span className="rounded bg-violet-500/15 border border-violet-500/30 px-1.5 py-0.5 text-[10px] font-mono font-medium text-violet-300">
                  v1
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Developer Email Infrastructure &amp; Triage
              </p>
            </div>
          </div>

          <p className="mb-6 text-sm leading-relaxed text-zinc-300">
            Access is restricted to invited workspace members and Cloudflare Zero Trust identities.
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-500/30 bg-red-950/60 px-4 py-3 text-sm text-red-200"
            >
              {errorMessage}
            </div>
          )}

          {step === "email" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void requestCode();
              }}
              className="space-y-4"
            >
              <Input
                label="Workspace Email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="itz.adhi206@gmail.com"
                required
              />
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                loading={busy}
                icon={<EnvelopeSimpleIcon size={17} />}
              >
                Continue with verification code
              </Button>
            </form>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void verifyCode();
              }}
              className="space-y-4"
            >
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs text-zinc-300">
                One-time verification code sent to{" "}
                <span className="font-mono font-semibold text-white">{email}</span>
              </div>
              <Input
                label="6-Digit Code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                className="font-mono tracking-widest"
                required
              />
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                loading={busy}
                icon={<LockKeyIcon size={17} />}
              >
                Verify &amp; Enter Workspace
              </Button>
              <button
                type="button"
                className="w-full py-2 text-xs text-zinc-400 hover:text-white transition-colors"
                onClick={() => {
                  setErrorMessage("");
                  setStep("email");
                }}
              >
                ← Use a different email address
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-white/10 flex items-center justify-between text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheckIcon size={14} className="text-emerald-400" />
              Default-deny RBAC
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono">
              <TerminalWindowIcon size={14} className="text-violet-400" />
              CLI &amp; OpenAPI 3.1
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
