import { useState, type FormEvent } from "react";
import { authApi } from "@/api/auth.api";
import { extractApiErrorMessage } from "@/api/axiosClient";
import { AlertBanner, StatusBadge } from "@/components/ui/States";
import { useAuth } from "@/context/AuthContext";

export function SettingsPage() {
  const { user, logoutAll } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await authApi.changePassword({ currentPassword, newPassword });

      setCurrentPassword("");
      setNewPassword("");
      setMessage("Password updated and other active sessions revoked.");
    } catch (err) {
      setError(extractApiErrorMessage(err));
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="border-b border-border-subtle pb-4">
        <h1 className="text-2xl font-bold text-text-primary">
          Account & Security Settings
        </h1>
      </div>

      {message && (
        <AlertBanner
          tone="success"
          message={message}
          onClose={() => setMessage(null)}
        />
      )}
      {error && (
        <AlertBanner
          tone="error"
          message={error}
          onClose={() => setError(null)}
        />
      )}

      <section className="rounded-xl border border-border-subtle bg-surface p-5 space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-text-primary">{user?.name}</span>
          {user && <StatusBadge value="Client" />}
        </div>
        <p className="font-mono text-xs text-text-secondary">{user?.login}</p>
        {user?.company && (
          <p className="font-mono text-xs text-accent-warm">
            Organisation: {user.company}
          </p>
        )}
      </section>

      <section className="rounded-xl border border-border-subtle bg-surface p-5">
        <h2 className="text-base font-bold text-text-primary">
          Change Password
        </h2>
        <form
          onSubmit={(e) => void handleChangePassword(e)}
          className="mt-4 space-y-3"
        >
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="w-full rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-sm text-text-primary"
          />
          <input
            type="password"
            required
            minLength={12}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (12+ characters)"
            className="w-full rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-sm text-text-primary"
          />
          <button
            type="submit"
            className="rounded-lg bg-accent-warm px-4 py-2 text-xs font-semibold text-canvas cursor-pointer"
          >
            Update Password
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-red-500/30 bg-surface p-5">
        <h2 className="text-base font-bold text-text-primary">
          Session Security
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          Revoke all active sessions across every browser and device.
        </p>
        <button
          type="button"
          onClick={() => void logoutAll()}
          className="mt-3 rounded-lg border border-red-500/40 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:bg-red-950/30 dark:text-red-200 dark:hover:bg-red-900/40 cursor-pointer"
        >
          Sign Out From All Devices
        </button>
      </section>
    </div>
  );
}
