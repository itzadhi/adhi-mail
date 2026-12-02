import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  EnvelopeSimpleIcon,
  EyeIcon,
  EyeSlashIcon,
  KeyIcon,
  LockKeyIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { BackgroundVideo } from "~/components/BackgroundVideo";

export function meta() {
  return [{ title: "Sign in & Register · Adhi Mail" }];
}

type AuthMode = "signin" | "register" | "reset";
type SignInMethod = "password" | "otp";

function scorePassword(password: string) {
  let checks = 0;
  if (password.length >= 10) checks++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) checks++;
  if (/[0-9]/.test(password)) checks++;
  if (/[^a-zA-Z0-9]/.test(password)) checks++;
  return {
    checks,
    ok: password.length >= 10 && checks >= 3,
    label:
      checks <= 1
        ? "Weak"
        : checks === 2
          ? "Fair"
          : checks === 3
            ? "Strong"
            : "Very strong",
  };
}

export default function LoginRoute() {
  const toast = useKumoToastManager();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [signInMethod, setSignInMethod] = useState<SignInMethod>("password");

  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [handleStatus, setHandleStatus] = useState<{
    checking: boolean;
    available?: boolean;
    previewEmail?: string;
  }>({ checking: false });

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [step, setStep] = useState<"form" | "otp">("form");
  const [otpEmail, setOtpEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  const strength = useMemo(() => scorePassword(password), [password]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => setResendCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (mode !== "register") return;
    const clean = handle.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
    if (clean.length < 3) {
      setHandleStatus({ checking: false });
      return;
    }
    setHandleStatus({ checking: true });
    const timer = setTimeout(() => {
      fetch(`/api/v1/auth/check-handle?handle=${encodeURIComponent(clean)}`)
        .then((r) => r.json())
        .then((d: any) => {
          setHandleStatus({
            checking: false,
            available: Boolean(d.available),
            previewEmail: d.email,
          });
        })
        .catch(() => setHandleStatus({ checking: false }));
    }, 260);
    return () => clearTimeout(timer);
  }, [handle, mode]);

  const resetViewState = (nextMode: AuthMode) => {
    setMode(nextMode);
    setStep("form");
    setErrorMessage("");
    setCode("");
  };

  const handlePasswordLogin = async () => {
    setBusy(true);
    setErrorMessage("");
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) {
        if (data.code === "PASSWORD_NOT_SET") {
          setSignInMethod("otp");
          setEmail(identifier.includes("@") ? identifier : "");
        }
        throw new Error(data.error || "Sign in failed");
      }
      if (data.requiresOtp) {
        setOtpEmail(data.email || identifier.trim());
        setStep("otp");
        setResendCooldown(30);
        if (data.debugCode) setCode(data.debugCode);
        toast.add({ title: "Enter your 2FA verification code" });
        return;
      }
      window.location.assign("/");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async (targetEmail: string, purpose: "login" | "reset") => {
    setBusy(true);
    setErrorMessage("");
    try {
      const res = await fetch("/api/v1/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail.trim(), purpose }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) throw new Error(data.error || "Could not send code");
      setOtpEmail(targetEmail.trim());
      setStep("otp");
      setResendCooldown(30);
      if (data.debugCode) {
        setCode(data.debugCode);
        toast.add({ title: `Code generated: ${data.debugCode}` });
      } else {
        toast.add({ title: "Verification code sent to your email" });
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not send verification code");
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async () => {
    if (!strength.ok) {
      setErrorMessage("Use 10+ characters with uppercase, lowercase, and numbers or symbols.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }
    if (handleStatus.available === false) {
      setErrorMessage("Choose an available @itzadhi.in handle.");
      return;
    }
    setBusy(true);
    setErrorMessage("");
    try {
      const cleanHandle = handle.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
      const res = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          handle: cleanHandle,
          email: email.trim(),
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) throw new Error(data.error || "Could not create account");
      setOtpEmail(email.trim());
      setStep("otp");
      setResendCooldown(30);
      if (data.debugCode) {
        setCode(data.debugCode);
        toast.add({ title: `Code generated: ${data.debugCode}` });
      } else {
        toast.add({ title: "Verification code sent to confirm your email" });
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setBusy(true);
    setErrorMessage("");
    try {
      if (mode === "reset") {
        if (!strength.ok) throw new Error("Choose a stronger password (10+ chars).");
        if (password !== confirmPassword) throw new Error("Passwords do not match.");
        const res = await fetch("/api/v1/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: otpEmail, code: code.trim(), newPassword: password }),
        });
        const data = (await res.json().catch(() => ({}))) as any;
        if (!res.ok) throw new Error(data.error || "Password reset failed");
        toast.add({ title: "Password updated! Signing you in..." });
        window.location.assign("/");
        return;
      }

      const res = await fetch("/api/v1/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: otpEmail,
          code: code.trim(),
          displayName: displayName.trim() || undefined,
          username: handle.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) throw new Error(data.error || "Invalid verification code");
      window.location.assign("/");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center px-4 py-6 sm:py-10 overflow-x-hidden">
      <BackgroundVideo />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/20 bg-zinc-950/80 p-5 sm:p-8 shadow-2xl backdrop-blur-xl">
        {/* Header & Mode Switcher */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/adhi-logo.png"
              alt="Adhi Mail"
              className="h-11 w-11 rounded-xl object-cover ring-1 ring-white/20 shrink-0"
            />
            <div>
              <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-white">Adhi Mail</h1>
              <p className="text-xs text-zinc-300 flex items-center gap-1">
                <ShieldCheckIcon size={12} className="text-emerald-400" />
                <span>End-to-edge protected</span>
              </p>
            </div>
          </div>

          <div className="flex rounded-xl border border-white/15 bg-black/50 p-1 text-xs">
            <button
              type="button"
              onClick={() => resetViewState("signin")}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
                mode === "signin" ? "bg-violet-600 text-white" : "text-zinc-300 hover:text-white"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => resetViewState("register")}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
                mode === "register" ? "bg-violet-600 text-white" : "text-zinc-300 hover:text-white"
              }`}
            >
              Create Account
            </button>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-400/40 bg-red-950/75 px-3.5 py-2.5 text-xs sm:text-sm text-red-100"
          >
            {errorMessage}
          </div>
        )}

        {step === "otp" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleVerifyOtp();
            }}
            className="space-y-4"
          >
            <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs text-zinc-200">
              {mode === "register"
                ? `Verify your recovery email to activate @itzadhi.in mailbox. Code sent to `
                : `Enter the 6-digit security code sent to `}
              <strong className="text-white break-all">{otpEmail}</strong>
            </div>

            <Input
              label="6-Digit Security Code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="text-center font-mono text-lg tracking-[0.4em]"
              required
            />

            {mode === "reset" && (
              <>
                <Input
                  label="New Password (min 10 chars)"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  required
                />
                <Input
                  label="Confirm Password"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  required
                />
              </>
            )}

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={busy}
              icon={<LockKeyIcon size={17} />}
            >
              {mode === "reset"
                ? "Reset Password & Sign In"
                : mode === "register"
                  ? "Verify & Create Mailbox"
                  : "Verify & Sign In"}
            </Button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setStep("form");
                  setCode("");
                  setErrorMessage("");
                }}
                className="inline-flex items-center gap-1 text-zinc-300 hover:text-white cursor-pointer"
              >
                <ArrowLeftIcon size={13} /> Back
              </button>
              <button
                type="button"
                disabled={resendCooldown > 0 || busy}
                onClick={() => void handleRequestOtp(otpEmail, mode === "reset" ? "reset" : "login")}
                className="text-violet-300 hover:text-violet-200 disabled:text-zinc-500 cursor-pointer"
              >
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend code"}
              </button>
            </div>
          </form>
        ) : mode === "signin" ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSignInMethod("password");
                  setErrorMessage("");
                }}
                className={`flex-1 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                  signInMethod === "password" ? "bg-white/15 text-white" : "text-zinc-300"
                }`}
              >
                Password Sign-In
              </button>
              <button
                type="button"
                onClick={() => {
                  setSignInMethod("otp");
                  setErrorMessage("");
                }}
                className={`flex-1 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                  signInMethod === "otp" ? "bg-white/15 text-white" : "text-zinc-300"
                }`}
              >
                Email Code (OTP)
              </button>
            </div>

            {signInMethod === "password" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handlePasswordLogin();
                }}
                className="space-y-4"
              >
                <Input
                  label="Email or Workspace Handle"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="adhi or name@gmail.com"
                  required
                />

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-zinc-200">Password</label>
                    <button
                      type="button"
                      onClick={() => resetViewState("reset")}
                      className="text-[11px] text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      Forgot / Set password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      required
                      className="w-full rounded-lg border border-white/20 bg-zinc-900/90 px-3 py-2 pr-10 text-base sm:text-sm text-white focus:border-violet-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-300 hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeSlashIcon size={16} /> : <EyeIcon size={16} />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  loading={busy}
                  icon={<LockKeyIcon size={17} />}
                >
                  Sign In
                </Button>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRequestOtp(email, "login");
                }}
                className="space-y-4"
              >
                <p className="text-xs text-zinc-300">
                  Receive a 6-digit single-use sign-in code at your registered email address.
                </p>
                <Input
                  label="Email Address"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  required
                />
                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  loading={busy}
                  icon={<EnvelopeSimpleIcon size={17} />}
                >
                  Send Sign-In Code
                </Button>
              </form>
            )}
          </div>
        ) : mode === "register" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRegister();
            }}
            className="space-y-3.5"
          >
            <Input
              label="Full Name"
              type="text"
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Adhi / Loghit"
              required
            />

            <div>
              <label className="block text-xs font-medium text-zinc-200 mb-1">
                Choose your Adhi Mail Address
              </label>
              <div className="flex items-center rounded-lg border border-white/20 bg-zinc-900/90 overflow-hidden focus-within:border-violet-400">
                <input
                  type="text"
                  value={handle}
                  onChange={(e) =>
                    setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""))
                  }
                  placeholder="username"
                  minLength={3}
                  maxLength={28}
                  required
                  className="flex-1 min-w-0 bg-transparent px-3 py-2 text-base sm:text-sm text-white focus:outline-none"
                />
                <span className="px-2.5 py-2 text-xs font-mono text-violet-300 bg-white/5 border-l border-white/10 shrink-0">
                  @itzadhi.in
                </span>
              </div>
              {handle.length >= 3 && (
                <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                  {handleStatus.checking ? (
                    <span className="text-zinc-300">Checking availability...</span>
                  ) : handleStatus.available ? (
                    <span className="text-emerald-300 flex items-center gap-1">
                      <CheckCircleIcon size={13} /> {handleStatus.previewEmail} is available
                    </span>
                  ) : handleStatus.available === false ? (
                    <span className="text-red-300 flex items-center gap-1">
                      <XCircleIcon size={13} /> {handleStatus.previewEmail} is taken
                    </span>
                  ) : null}
                </div>
              )}
            </div>

            <Input
              label="Recovery / Verification Email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              required
            />

            <div>
              <label className="block text-xs font-medium text-zinc-200 mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 10 chars, upper/lower/number/symbol"
                  minLength={10}
                  required
                  className="w-full rounded-lg border border-white/20 bg-zinc-900/90 px-3 py-2 pr-10 text-base sm:text-sm text-white focus:border-violet-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-300 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeSlashIcon size={16} /> : <EyeIcon size={16} />}
                </button>
              </div>
              {password.length > 0 && (
                <div className="mt-1.5 space-y-1">
                  <div className="grid grid-cols-4 gap-1 h-1">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className={`rounded-full ${
                          strength.checks >= idx
                            ? strength.ok
                              ? "bg-emerald-400"
                              : "bg-amber-400"
                            : "bg-white/10"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-zinc-300">
                    Strength: <span className="font-medium text-white">{strength.label}</span>
                  </p>
                </div>
              )}
            </div>

            <Input
              label="Confirm Password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              required
            />

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={busy}
              icon={<UserPlusIcon size={17} />}
            >
              Create Account &amp; Verify Email
            </Button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRequestOtp(email, "reset");
            }}
            className="space-y-4"
          >
            <p className="text-xs text-zinc-300">
              Enter your registered email address to verify your identity and set a new password.
            </p>
            <Input
              label="Registered Email Address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              required
            />
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={busy}
              icon={<KeyIcon size={17} />}
            >
              Send Password Reset Code
            </Button>
            <button
              type="button"
              onClick={() => resetViewState("signin")}
              className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white cursor-pointer"
            >
              <ArrowLeftIcon size={13} /> Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
