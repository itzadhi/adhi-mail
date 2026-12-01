import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import { EnvelopeSimpleIcon, LockKeyIcon, UserPlusIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { BackgroundVideo } from "~/components/BackgroundVideo";

export function meta() {
  return [{ title: "Sign in or Register · Adhi Mail" }];
}

export default function LoginRoute() {
  const toast = useKumoToastManager();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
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
        body: JSON.stringify({
          email,
          displayName: displayName.trim() || undefined,
        }),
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
        toast.add({ title: "Verification code sent to your email" });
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
        body: JSON.stringify({
          email,
          code,
          displayName: displayName.trim() || undefined,
        }),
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
      <BackgroundVideo />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/20 bg-zinc-950/75 p-7 shadow-2xl backdrop-blur-xl sm:p-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <img
              src="/adhi-logo.png"
              alt="Adhi Mail"
              className="h-12 w-12 rounded-xl object-cover ring-1 ring-white/20"
            />
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-white">Adhi Mail</h1>
              <p className="text-xs text-zinc-300 mt-0.5">
                {mode === "register" ? "Create your workspace account" : "Sign in or register"}
              </p>
            </div>
          </div>

          <div className="flex rounded-lg border border-white/15 bg-black/40 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setErrorMessage("");
              }}
              className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                mode === "signin" ? "bg-violet-600 text-white" : "text-zinc-300 hover:text-white"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setErrorMessage("");
              }}
              className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                mode === "register" ? "bg-violet-600 text-white" : "text-zinc-300 hover:text-white"
              }`}
            >
              Register
            </button>
          </div>
        </div>

        <p className="mb-6 text-sm leading-relaxed text-zinc-200">
          {mode === "register"
            ? "Register with your email address. We'll automatically provision your @itzadhi.in mailbox."
            : "Enter your email address to sign in — new accounts are registered automatically."}
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-400/40 bg-red-950/75 px-4 py-3 text-sm text-red-100"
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
            {mode === "register" && (
              <Input
                label="Full Name"
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Loghit"
                required
              />
            )}
            <Input
              label="Email Address"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@gmail.com"
              required
            />
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={busy}
              icon={mode === "register" ? <UserPlusIcon size={17} /> : <EnvelopeSimpleIcon size={17} />}
            >
              {mode === "register" ? "Register & Send Code" : "Send Verification Code"}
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
            <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs text-zinc-100">
              Verification code sent to{" "}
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
              className="w-full py-2 text-xs text-zinc-300 hover:text-white transition-colors"
              onClick={() => {
                setErrorMessage("");
                setStep("email");
              }}
            >
              ← Use a different email address
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
