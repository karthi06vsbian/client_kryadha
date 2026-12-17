import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { base, request } from "@/api/axiosClient";
import { useProjects } from "@/context/Projects";
import {
  ClientProjectView,
  views,
  type View,
} from "../../../shared/ClientProject";
import { EmptyState, StatusBadge } from "@/components/ui/States";

export function ProjectDetailPage({
  initial = "Work status",
}: {
  initial?: View;
}) {
  const { projectId } = useParams();
  const { projects, refresh } = useProjects();
  const [params, setParams] = useSearchParams();
  const selected = params.get("project");
  const [tab, choose] = useState<View>(initial);
  const project = projectId
    ? projects.find((p) => p.id === projectId)
    : (projects.find((p) => p.id === selected) ?? projects[0]);
  if (!project)
    return (
      <EmptyState
        title="Project unavailable"
        description="Contact the administrator to check your project access."
        action={<Link to="/projects">View projects</Link>}
      />
    );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-xs text-accent-warm">
            {project.code}{" "}
          </span>
          <StatusBadge value={project.status} />
          <h1 className="mt-2 text-2xl font-bold">
            {projectId ? project.name : initial}
          </h1>
        </div>
        {!projectId && (
          <select
            aria-label="Project"
            className="max-w-full rounded-lg border border-border-strong bg-surface px-3 py-2"
            value={project.id}
            onChange={(e) => setParams({ project: e.target.value })}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {projectId && (
        <>
          <p className="text-text-secondary">{project.description}</p>
          <div className="flex flex-wrap gap-2">
            {views.map((v) => (
              <button
                key={v}
                className={
                  "rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer " +
                  (tab === v
                    ? "bg-accent-warm text-canvas"
                    : "bg-surface text-text-secondary")
                }
                onClick={() => choose(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </>
      )}
      <ClientProjectView
        key={project.accessId + tab}
        project={project}
        view={tab}
        base={base}
        request={request}
        refresh={refresh}
      />
    </div>
  );
}
