import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, host } from "../lib/api";
import { usePortal, Modal, Badge, Tabs } from "./ui";
import {
  ClientProjectView,
  views,
  type ClientProject,
  type View,
} from "../../shared/ClientProject";

type Account = {
  id: number;
  login: string;
  name: string;
  company: string;
  active: boolean;
  access: { projectId: number }[];
};
export function Clients() {
  const { d } = usePortal();
  const [selected, pick] = useState<number>(),
    [editing, edit] = useState<Account | null>(),
    [busy, setBusy] = useState(false),
    [error, say] = useState("");
  const accounts = useQuery({
    queryKey: ["clients"],
    queryFn: () => api<Account[]>("/clients"),
  });
  const clients = accounts.data ?? [];
  const current = clients.find((c) => c.id === selected) ?? clients[0];
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const projects = form.getAll("projects").map(Number);
    if (!projects.length) return say("Choose at least one project.");
    say("");
    setBusy(true);
    try {
      const result = await api<{ id: number }>(
        editing ? "/clients/" + editing.id : "/clients",
        {
          name: form.get("name"),
          login: form.get("login"),
          company: form.get("company"),
          password: form.get("password") || undefined,
          active: form.has("active"),
          projects,
        },
        editing ? "PATCH" : "POST",
      );
      await accounts.refetch();
      pick(editing?.id ?? result.id);
      edit(undefined);
    } catch (err) {
      say((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="between heading">
        <div>
          <div className="eyebrow">{d.org}</div>
          <h1>Clients</h1>
        </div>
        <button
          className="primary"
          onClick={() => {
            say("");
            edit(null);
          }}
        >
          Add client
        </button>
      </div>
      {accounts.error && <p role="alert">{accounts.error.message}</p>}
      <section className="cx">
        <div className="cx-line">
          <strong>Client access</strong>
          <a href="/client" target="_blank" rel="noopener">
            Open Client Portal ↗
          </a>
        </div>
        {!d.projects.length && (
          <p>
            Create a project from the Founder account before assigning a client.
          </p>
        )}
        {!current && !accounts.isLoading && (
          <p>Add a client and select the projects they can see.</p>
        )}
        {current && (
          <>
            <label>
              Client account
              <select
                value={current.id}
                onChange={(e) => pick(Number(e.target.value))}
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company} · {c.name} ({c.login})
                  </option>
                ))}
              </select>
            </label>
            <div className="cx-line">
              <div>
                <strong>
                  {current.name} · {current.login}
                </strong>{" "}
                <Badge value={current.active ? "Active" : "Inactive"} />
                <small>
                  {current.company} · {current.access.length}{" "}
                  {current.access.length === 1 ? "project" : "projects"}
                </small>
              </div>
              <button
                onClick={() => {
                  say("");
                  edit(current);
                }}
              >
                Edit access & password
              </button>
            </div>
          </>
        )}
      </section>
      {current && (
        <ClientDesk
          key={
            current.id + ":" + current.access.map((a) => a.projectId).join(",")
          }
          id={current.id}
        />
      )}
      {editing !== undefined && (
        <Modal
          title={editing ? "Edit client" : "Add client"}
          close={() => edit(undefined)}
        >
          <form onSubmit={submit}>
            <div className="formGrid">
              <label>
                Client name
                <input
                  name="name"
                  required
                  maxLength={170}
                  defaultValue={editing?.name}
                />
              </label>
              <label>
                Company
                <input
                  name="company"
                  required
                  maxLength={170}
                  defaultValue={editing?.company}
                />
              </label>
              <label>
                Client ID
                <input
                  name="login"
                  required
                  autoComplete="off"
                  maxLength={100}
                  placeholder="ID or work email"
                  defaultValue={editing?.login}
                />
              </label>
              <label>
                {editing ? "Reset password" : "Password"}
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={72}
                  required={!editing}
                  placeholder={
                    editing ? "Leave blank to keep" : "12+ characters"
                  }
                />
              </label>
              <label className="check wide">
                <input
                  type="checkbox"
                  name="active"
                  defaultChecked={editing?.active ?? true}
                />{" "}
                Allow sign in
              </label>
              <div className="wide">
                <h3>Project access</h3>
                <p>
                  Clients see the project description, team names, task titles,
                  deadlines and progress. Only files shared here are visible.
                </p>
                {d.projects.map((p) => (
                  <label key={p.id} className="check">
                    <input
                      type="checkbox"
                      name="projects"
                      value={p.id}
                      defaultChecked={editing?.access.some(
                        (a) => a.projectId === p.id,
                      )}
                    />
                    {p.code} · {p.name}
                  </label>
                ))}
              </div>
              {error && (
                <p className="wide feedback" role="alert">
                  {error}
                </p>
              )}
            </div>
            <footer>
              <button type="button" onClick={() => edit(undefined)}>
                Cancel
              </button>
              <button className="primary" disabled={busy || !d.projects.length}>
                {editing ? "Save access" : "Create client"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
function ClientDesk({ id }: { id: number }) {
  const [projectId, select] = useState(""),
    [tab, choose] = useState<View>("Work status");
  const query = useQuery({
    queryKey: ["client-projects", id],
    queryFn: () => api<ClientProject[]>("/clients/" + id + "/projects"),
    refetchInterval: 15000,
  });
  const projects = query.data ?? [],
    project = projects.find((p) => p.id === projectId) ?? projects[0];
  if (query.error) return <p role="alert">{query.error.message}</p>;
  if (!project) return null;
  return (
    <section>
      <label>
        Shared project
        <select value={project.id} onChange={(e) => select(e.target.value)}>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} · {p.name}
            </option>
          ))}
        </select>
      </label>
      <Tabs tabs={[...views]} value={tab} set={(v) => choose(v as View)} />
      <ClientProjectView
        key={project.accessId + tab}
        project={project}
        view={tab}
        admin
        base={host + "/api/clients"}
        request={(path, body, method) => api("/clients" + path, body, method)}
        refresh={() => query.refetch()}
      />
    </section>
  );
}
