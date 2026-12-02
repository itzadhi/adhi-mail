import { Button, Input, useKumoToastManager } from "@cloudflare/kumo";
import { KeyIcon, LockKeyIcon, ShieldCheckIcon, SignOutIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import api from "~/services/api";

export function SecurityTab() {
  const toast = useKumoToastManager();
  const [loading, setLoading] = useState(true);
  const [hasPassword, setHasPassword] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [userEmail, setUserEmail] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [toggling2fa, setToggling2fa] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getAuthProfile();
      setUserEmail(res.user.email);
      setHasPassword(Boolean(res.security?.hasPassword));
      setTwoFactorEnabled(Boolean(res.security?.twoFactorEnabled));
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 10) {
      toast.add({ title: "Password must be at least 10 characters", variant: "error" });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.add({ title: "Passwords do not match", variant: "error" });
      return;
    }
    setSavingPassword(true);
    try {
      await api.changePassword({
        currentPassword: hasPassword ? currentPassword : undefined,
        newPassword,
      });
      toast.add({ title: hasPassword ? "Password updated & prior sessions revoked" : "Password configured" });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await load();
    } catch (err) {
      toast.add({ title: err instanceof Error ? err.message : "Failed to update password", variant: "error" });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleToggle2fa = async () => {
    setToggling2fa(true);
    try {
      const res = await api.toggle2fa(!twoFactorEnabled);
      setTwoFactorEnabled(res.twoFactorEnabled);
      toast.add({
        title: res.twoFactorEnabled ? "2-step verification enabled" : "2-step verification disabled",
      });
    } catch (err) {
      toast.add({ title: err instanceof Error ? err.message : "Failed to update 2FA", variant: "error" });
    } finally {
      setToggling2fa(false);
    }
  };

  const handleLogoutAll = async () => {
    setRevokingSessions(true);
    try {
      await api.logoutAll();
      toast.add({ title: "All active sessions revoked" });
      window.location.assign("/login");
    } catch (err) {
      toast.add({ title: err instanceof Error ? err.message : "Failed to revoke sessions", variant: "error" });
      setRevokingSessions(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-zinc-300 py-8 text-center">Loading security settings...</p>;
  }

  return (
    <div className="space-y-4">
      {/* Account Summary */}
      <div className="rounded-xl border border-white/15 bg-zinc-950/70 p-4 sm:p-5 backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center text-emerald-300 shrink-0">
            <ShieldCheckIcon size={20} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white">Account Security</h2>
            <p className="text-xs text-zinc-300 truncate">{userEmail}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`rounded-md px-2 py-1 border font-mono ${
              hasPassword
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                : "border-amber-400/35 bg-amber-500/15 text-amber-200"
            }`}
          >
            {hasPassword ? "Password Set" : "OTP-Only Login"}
          </span>
          <span
            className={`rounded-md px-2 py-1 border font-mono ${
              twoFactorEnabled
                ? "border-violet-400/40 bg-violet-500/20 text-violet-200"
                : "border-white/15 bg-white/5 text-zinc-300"
            }`}
          >
            2FA {twoFactorEnabled ? "ON" : "OFF"}
          </span>
        </div>
      </div>

      {/* Password Form */}
      <div className="rounded-xl border border-white/15 bg-zinc-950/70 p-4 sm:p-5 backdrop-blur-md">
        <div className="flex items-center gap-2 mb-3">
          <KeyIcon size={16} className="text-violet-300" />
          <h3 className="text-sm font-semibold text-white">
            {hasPassword ? "Change Password" : "Set Account Password"}
          </h3>
        </div>
        <form onSubmit={handlePasswordSubmit} className="grid gap-3 sm:grid-cols-2">
          {hasPassword && (
            <div className="sm:col-span-2">
              <Input
                label="Current Password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
          )}
          <Input
            label="New Password (10+ chars)"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Upper, lower, digit or symbol"
            required
          />
          <Input
            label="Confirm New Password"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
          <div className="sm:col-span-2 flex justify-end pt-1">
            <Button type="submit" variant="primary" size="sm" loading={savingPassword}>
              {hasPassword ? "Update Password" : "Save Password"}
            </Button>
          </div>
        </form>
      </div>

      {/* 2FA & Global Session Revocation */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-white/15 bg-zinc-950/70 p-4 sm:p-5 backdrop-blur-md flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <LockKeyIcon size={16} className="text-violet-300" />
              <h3 className="text-sm font-semibold text-white">2-Step Verification (Email OTP)</h3>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Require a single-use 6-digit email verification code whenever signing in with your password.
            </p>
          </div>
          <Button
            type="button"
            variant={twoFactorEnabled ? "secondary" : "primary"}
            size="sm"
            loading={toggling2fa}
            disabled={!hasPassword && !twoFactorEnabled}
            onClick={handleToggle2fa}
          >
            {twoFactorEnabled ? "Disable 2FA" : "Enable 2FA"}
          </Button>
        </div>

        <div className="rounded-xl border border-red-400/25 bg-zinc-950/70 p-4 sm:p-5 backdrop-blur-md flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <SignOutIcon size={16} className="text-red-300" />
              <h3 className="text-sm font-semibold text-white">Revoke All Sessions</h3>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Immediately invalidate every signed-in browser session cookie across mobile and desktop devices.
            </p>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            loading={revokingSessions}
            onClick={handleLogoutAll}
          >
            Sign Out All Devices
          </Button>
        </div>
      </div>
    </div>
  );
}
