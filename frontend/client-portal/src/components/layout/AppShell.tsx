import { useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useAuth } from "@/context/AuthContext";

import { views } from "../../../../shared/ClientProject";
export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();

  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!user) return null;

  const navItems = [
    { to: "/dashboard", label: "Dashboard" },
    { to: "/projects", label: "Projects" },
    ...views.map((label) => ({
      label,
      to: "/" + label.toLowerCase().replace(" ", "-"),
    })),
    { to: "/settings", label: "Settings" },
  ];
  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="min-h-screen bg-canvas text-text-primary lg:flex">
      <aside
        className={`${
          mobileOpen ? "block" : "hidden"
        } w-full shrink-0 border-b border-border-subtle bg-surface lg:block lg:w-64 lg:border-b-0 lg:border-r`}
      >
        <div className="flex h-16 items-center justify-between border-b border-border-subtle px-5">
          <div>
            <span className="font-heading text-base font-extrabold tracking-wide text-text-primary">
              KRYADHA
            </span>
            <p className="font-mono text-[10px] uppercase tracking-widest text-accent-warm">
              Client Portal
            </p>
          </div>
        </div>

        <div className="border-b border-border-subtle px-5 py-3.5">
          <p className="truncate text-sm font-semibold text-text-primary">
            {user.name}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-accent-warm">
            {user.login}
          </p>
          {user.company && (
            <p className="mt-0.5 truncate font-mono text-[11px] text-text-muted">
              {user.company}
            </p>
          )}
        </div>

        <nav className="space-y-1 p-3">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? "bg-surface-elevated text-accent-warm border border-border-strong"
                    : "text-text-secondary hover:bg-surface-elevated/60 hover:text-text-primary"
                }`
              }
            >
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="space-y-2 border-t border-border-subtle p-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] text-text-muted">Theme</span>
            <ThemeToggle />
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-left text-xs font-medium text-text-secondary transition hover:border-red-500/40 hover:text-red-500 dark:hover:text-red-300 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-border-subtle bg-surface px-4 lg:hidden">
          <span className="font-heading text-sm font-bold text-text-primary">
            KRYADHA Portal
          </span>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="rounded border border-border-strong px-2.5 py-1 font-mono text-xs text-text-secondary cursor-pointer"
            >
              {mobileOpen ? "Close" : "Menu"}
            </button>
          </div>
        </header>
        <main className="flex-1 p-5 sm:p-7">{children}</main>
      </div>
    </div>
  );
}
