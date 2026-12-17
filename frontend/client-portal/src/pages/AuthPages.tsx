import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import { extractApiErrorMessage } from "@/api/axiosClient";
import { AlertBanner } from "@/components/ui/States";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

import { useAuth } from "@/context/AuthContext";

export function LoginPage() {
  const { login, isLoading, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [clientId, setClientId] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isLoading) return null;
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(clientId, password);
      navigate("/dashboard");
    } catch (err) {
      setError(extractApiErrorMessage(err, "Unable to sign in"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas p-6">
      <section className="w-full max-w-md rounded-xl border border-border-subtle bg-surface p-8 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-accent-warm">
              KRYADHA
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary">
              Client Portal Sign In
            </h1>
          </div>
          <ThemeToggle compact />
        </div>
        <p className="mt-1 text-sm text-text-secondary">
          Access your projects, documents, messages, and meetings.
        </p>

        {error && (
          <div className="mt-4">
            <AlertBanner
              tone="error"
              message={error}
              onClose={() => setError(null)}
            />
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-text-secondary">
              Client ID
            </label>
            <input
              type="text"
              autoComplete="username"
              aria-label="Client ID"
              required
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Enter your client ID"
              className="mt-1.5 w-full rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-2.5 text-sm text-text-primary outline-none focus:border-accent-warm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary">
              Password
            </label>
            <input
              type="password"
              autoComplete="current-password"
              aria-label="Password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1.5 w-full rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-2.5 text-sm text-text-primary outline-none focus:border-accent-warm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-accent-warm px-4 py-2.5 text-sm font-semibold text-canvas transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <p className="mt-5 text-xs text-text-secondary">
          Need access or a password reset? Contact the portal administrator.
        </p>
        <a href="/admin" className="mt-4 block text-sm text-accent-warm">
          ← Team access
        </a>
      </section>
    </main>
  );
}
