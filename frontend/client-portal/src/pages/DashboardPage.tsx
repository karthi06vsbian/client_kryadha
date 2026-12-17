import { Link } from "react-router-dom";
import { EmptyState, StatusBadge } from "@/components/ui/States";
import { useAuth } from "@/context/AuthContext";
import { useProjects } from "@/context/Projects";

export function DashboardPage() {
  const { user } = useAuth();
  const { projects: projectList, refresh: load } = useProjects();
  const tasks = projectList.flatMap((p) => p.tasks);
  const meetings = projectList
    .flatMap((p) => p.meetings.map((m) => ({ ...m, project: p })))
    .filter((m) => m.status === "CONFIRMED" && Date.parse(m.end) > Date.now())
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const summaryEntries = Object.entries({
    projects: projectList.length,
    completedTasks: tasks.filter((t) => t.status === "Completed").length,
    totalTasks: tasks.length,
    upcomingMeetings: meetings.length,
  });
  const updates = projectList
    .flatMap((p) =>
      p.posts
        .filter((t) => t.kind === "UPDATE")
        .map((t) => ({ ...t, project: p.name })),
    )
    .sort((a, b) => b.id - a.id)
    .slice(0, 6);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-accent-warm">
            Client Workspace
          </p>
          <h1 className="mt-1 text-2xl font-bold text-text-primary">
            Welcome, {user?.name}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-2 text-xs font-medium text-text-secondary hover:text-text-primary cursor-pointer"
        >
          Refresh
        </button>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {summaryEntries.slice(0, 8).map(([key, value]) => (
          <div
            key={key}
            className="rounded-xl border border-border-subtle bg-surface p-4"
          >
            <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
              {key.replace(/([A-Z])/g, " $1")}
            </p>
            <p className="mt-2 font-heading text-2xl font-bold text-text-primary">
              {value}
            </p>
          </div>
        ))}
      </section>

      {meetings.length > 0 && (
        <section className="cx">
          <div className="cx-box">
            <h3>Next meeting</h3>
            <strong>
              {meetings[0].title} · {meetings[0].project.name}
            </strong>
            <small>{new Date(meetings[0].start).toLocaleString()}</small>
            <Link to={"/meetings?project=" + meetings[0].project.id}>
              View meetings
            </Link>
          </div>
        </section>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border-subtle bg-surface p-5">
          <div className="flex items-center justify-between border-b border-border-subtle pb-3">
            <h2 className="text-base font-bold text-text-primary">Projects</h2>
            <Link
              to="/projects"
              className="font-mono text-xs text-accent-warm hover:underline"
            >
              View all
            </Link>
          </div>
          {projectList.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No projects yet"
                description="Assigned or organisation projects will appear here."
              />
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {projectList.map((project) => (
                <li
                  key={project.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-elevated p-3.5"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/projects/${project.id}`}
                      className="truncate text-sm font-semibold text-text-primary hover:text-accent-warm"
                    >
                      {project.name}
                    </Link>
                    <p className="font-mono text-xs text-text-muted">
                      {project.code}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-accent-cool-strong">
                      {project.progressPercentage}%
                    </span>
                    <StatusBadge value={project.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-border-subtle bg-surface p-5">
          <div className="flex items-center justify-between border-b border-border-subtle pb-3">
            <h2 className="text-base font-bold text-text-primary">
              Recent Progress Updates
            </h2>
          </div>
          {updates.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No progress history"
                description="Updates from your project team will appear here."
              />
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {updates.map((item) => (
                <li
                  key={item.id}
                  className="rounded-lg border border-border-subtle bg-surface-elevated p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-text-primary">{item.body}</span>
                    <span className="font-mono text-xs text-accent-warm">
                      {item.project}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-text-muted">
                    {new Date(item.createdAt).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
