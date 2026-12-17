import { useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, StatusBadge } from "@/components/ui/States";
import { useProjects } from "@/context/Projects";

export function ProjectsPage() {
  const [search, setSearch] = useState("");
  const { projects: all } = useProjects();
  const projects = all.filter((p) =>
    (p.code + " " + p.name).toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Projects</h1>
          <p className="text-sm text-text-secondary">
            Track project progress, team members, documents, and clarifications.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code or name..."
            className="rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-warm"
          />
        </div>
      </div>

      {projects.length === 0 && (
        <EmptyState
          title="No projects available"
          description="Check your search or ask your administrator for project access."
        />
      )}

      {projects.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <Link
              key={p.id}
              to={`/projects/${p.id}`}
              className="group rounded-xl border border-border-subtle bg-surface p-5 transition hover:border-accent-warm/50"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-accent-warm">
                  {p.code}
                </span>
                <StatusBadge value={p.status} />
              </div>
              <h2 className="mt-2 text-lg font-bold text-text-primary group-hover:text-accent-warm">
                {p.name}
              </h2>
              <p className="mt-1 line-clamp-2 text-sm text-text-secondary">
                {p.description || "No description provided."}
              </p>
              <div className="mt-4">
                <div className="flex items-center justify-between font-mono text-xs text-text-muted">
                  <span>PROGRESS</span>
                  <span className="text-accent-cool-strong">
                    {p.progressPercentage}%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                  <div
                    className="h-full bg-accent-warm transition-all"
                    style={{ width: `${p.progressPercentage}%` }}
                  />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
