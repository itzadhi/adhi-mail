import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import { EnvelopeSimpleIcon, LockKeyIcon } from "@phosphor-icons/react";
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
			const data = (await response.json().catch(() => ({}))) as { error?: string; debugCode?: string };
			if (!response.ok) throw new Error(data.error || "Could not send verification code");
			setStep("code");
			if (data.debugCode) {
				setCode(data.debugCode);
				toast.add({ title: `Code generated: ${data.debugCode}` });
			} else {
				toast.add({ title: "Verification code sent" });
			}
		} catch (error) {
			setErrorMessage(error instanceof Error ? error.message : "Could not send code");
		} finally { setBusy(false); }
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
		} finally { setBusy(false); }
	};

	return (
		<div className="relative flex min-h-screen items-center justify-center px-4 py-10 overflow-hidden">
			<BackgroundVideo variant="landing" />
			<div className="w-full max-w-md rounded-3xl border border-white/15 bg-zinc-950/80 p-7 shadow-2xl backdrop-blur-xl sm:p-9 z-10">
				<div className="mb-8 flex items-center gap-3">
					<img src="/adhi-logo.png" alt="Adhi Mail" className="h-14 w-14 rounded-2xl object-cover ring-1 ring-white/10" />
					<div>
						<div className="text-xs uppercase tracking-[0.3em] text-purple-400 font-semibold">Adhi Mail</div>
						<h1 className="text-2xl font-bold text-white">Developer Inbox</h1>
					</div>
				</div>
				<p className="mb-6 text-sm leading-6 text-zinc-300">Sign in with an email verification code (OTP) from your workspace domain.</p>
				{errorMessage && <div role="alert" className="mb-5 rounded-2xl border border-red-500/30 bg-red-950/60 px-4 py-3 text-sm leading-5 text-red-200">{errorMessage}</div>}
				{step === "email" ? (
					<form onSubmit={(event) => { event.preventDefault(); void requestCode(); }} className="space-y-4">
						<Input label="Email address" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="itz.adhi206@gmail.com" required />
						<Button type="submit" variant="primary" className="w-full" loading={busy} icon={<EnvelopeSimpleIcon size={17} />}>Send verification code</Button>
					</form>
				) : (
					<form onSubmit={(event) => { event.preventDefault(); void verifyCode(); }} className="space-y-4">
						<div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-zinc-300">Code sent to <span className="font-semibold text-white">{email}</span></div>
						<Input label="Verification code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" required />
						<Button type="submit" variant="primary" className="w-full" loading={busy} icon={<LockKeyIcon size={17} />}>Verify and sign in</Button>
						<button type="button" className="w-full py-2 text-sm text-zinc-400 hover:text-white transition-colors" onClick={() => { setErrorMessage(""); setStep("email"); }}>Use a different email</button>
					</form>
				)}
			</div>
		</div>
	);
}
