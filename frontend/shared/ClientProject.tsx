import { MeetingRoom, isRoom } from "./MeetingRoom";
import { useState, type FormEvent } from "react";

export type ClientProject = {
  id: string;
  accessId: number;
  name: string;
  code: string;
  description: string;
  start: string;
  deadline: string;
  status: string;
  progressPercentage: number;
  teams: {
    name: string;
    members: { name: string; role: string; designation: string }[];
  }[];
  tasks: {
    id: number;
    title: string;
    status: string;
    progress: number;
    deadline: string;
    updatedAt: string;
  }[];
  meetings: {
    id: number;
    title: string;
    purpose: string;
    start: string;
    end: string;
    link: string;
    status: string;
  }[];
  posts: {
    id: number;
    fromAdmin: boolean;
    body: string;
    fileName: string | null;
    kind: string;
    createdAt: string;
  }[];
};
export const views = [
  "Work status",
  "Team",
  "Meetings",
  "Messages",
  "Clarifications",
  "Documents",
] as const;
export type View = (typeof views)[number];
const kinds = {
  Messages: "MESSAGE",
  Clarifications: "CLARIFICATION",
  Documents: "DOCUMENT",
  "Work status": "UPDATE",
} as const;
const stamp = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });
export function ClientProjectView({
  project: p,
  view,
  admin = false,
  base,
  request,
  refresh,
}: {
  project: ClientProject;
  view: View;
  admin?: boolean;
  base: string;
  request: (path: string, body: unknown, method?: string) => Promise<unknown>;
  refresh: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [note, setNote] = useState("");
  const path = "/access/" + p.accessId;
  async function send(
    route: string,
    body: unknown,
    form?: HTMLFormElement,
    method = "POST",
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNote("");
    try {
      await request(path + route, body, method);
      form?.reset();
      setNote("Saved");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function schedule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    void send(
      "/meetings",
      {
        ...data,
        start: new Date(String(data.start)).toISOString(),
        end: new Date(String(data.end)).toISOString(),
      },
      form,
    );
  }
  const kind = view === "Team" || view === "Meetings" ? null : kinds[view];
  const posts = p.posts.filter((post) => post.kind === kind);
  return (
    <div className="cx">
      {error && <p role="alert">{error}</p>}
      {note && !error && <small role="status">{note}</small>}
      {view === "Work status" && (
        <>
          <div className="cx-box">
            <div className="cx-line">
              <strong>
                {p.status} · {p.progressPercentage}%
              </strong>
              <span>Due {date(p.deadline)}</span>
            </div>
            <progress value={p.progressPercentage} max={100} />
            <h3>Project tasks</h3>
            {p.tasks.length === 0 && <p>No tasks assigned yet.</p>}
            {p.tasks.map((t) => (
              <div className="cx-row" key={t.id}>
                <div className="cx-line">
                  <strong>{t.title}</strong>
                  <span>
                    {t.status} · {t.progress}%
                  </span>
                </div>
                <small>Due {date(t.deadline)}</small>
              </div>
            ))}
          </div>
          <h3>Project updates</h3>
        </>
      )}
      {view === "Team" && (
        <>
          {!p.teams.length && <p>No active team assigned yet.</p>}
          {p.teams.map((t) => (
            <div className="cx-box" key={t.name}>
              <h3>{t.name}</h3>
              {t.members.map((m, i) => (
                <div key={i} className="cx-row cx-line">
                  <div>
                    <strong>{m.name}</strong>
                    <small>{m.designation}</small>
                  </div>
                  <span>{m.role}</span>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      {view === "Meetings" && (
        <>
          <form className="cx-box" onSubmit={schedule}>
            <h3>{admin ? "Schedule meeting" : "Request meeting"}</h3>
            <label>
              Meeting title
              <input name="title" maxLength={170} required />
            </label>
            <label>
              Agenda
              <input name="purpose" maxLength={2000} />
            </label>
            <div className="cx-pair">
              <label>
                Starts
                <input type="datetime-local" name="start" required />
              </label>
              <label>
                Ends
                <input type="datetime-local" name="end" required />
              </label>
            </div>
            <small>
              Local time · {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </small>
            {admin && (
              <label>
                Optional external link · Leave blank for Jitsi Meet
                <input
                  type="url"
                  name="link"
                  pattern="https://.+"
                  placeholder="https://meet.google.com/…"
                />
              </label>
            )}
            <button className="cx-primary" disabled={busy}>
              {admin ? "Schedule meeting" : "Request meeting"}
            </button>
          </form>
          <h3>Meeting history</h3>
          {!p.meetings.length && <p>No meetings yet.</p>}
          {p.meetings.map((m) => {
            const change = (status: string, link?: string) =>
              send("/meetings/" + m.id, { status, link }, undefined, "PATCH");
            const open = ["CONFIRMED", "REQUESTED"].includes(m.status);
            return (
              <div className="cx-box" key={m.id}>
                <div className="cx-line">
                  <strong>{m.title}</strong>
                  <small>{m.status}</small>
                </div>
                <p>{m.purpose}</p>
                <small>
                  {stamp(m.start)} – {stamp(m.end)}
                </small>
                {m.status === "CONFIRMED" &&
                  m.link &&
                  Date.parse(m.end) > Date.now() && (
                    <MeetingRoom
                      key={m.link}
                      title={m.title}
                      link={m.link}
                      host={admin}
                    />
                  )}
                {admin && open && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (
                        isRoom(m.link) &&
                        !confirm(
                          "Replace this room for everyone? Anyone in the old room must rejoin.",
                        )
                      )
                        return;
                      void change(
                        "CONFIRMED",
                        String(new FormData(e.currentTarget).get("link")),
                      );
                    }}
                  >
                    <label>
                      Optional external link · Leave blank for Jitsi Meet
                      <input
                        type="url"
                        pattern="https://.+"
                        name="link"
                        defaultValue={isRoom(m.link) ? "" : m.link}
                        placeholder="https://…"
                      />
                    </label>
                    <button disabled={busy} className="cx-primary">
                      {m.status === "REQUESTED"
                        ? "Confirm meeting"
                        : isRoom(m.link)
                          ? "Replace room"
                          : "Update link"}
                    </button>
                    {m.status === "CONFIRMED" && (
                      <button
                        disabled={busy}
                        type="button"
                        onClick={() => change("COMPLETED")}
                      >
                        Mark completed
                      </button>
                    )}
                  </form>
                )}
                {open && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Cancel this meeting?"))
                        void change("CANCELLED");
                    }}
                  >
                    Cancel meeting
                  </button>
                )}
              </div>
            );
          })}
        </>
      )}
      {kind && (
        <>
          {(admin || kind !== "UPDATE") && (
            <form
              className="cx-box"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  data = new FormData(form);
                data.set("kind", kind);
                void send("/posts", data, form);
              }}
            >
              <label>
                {kind === "DOCUMENT"
                  ? "Document title"
                  : kind === "UPDATE"
                    ? "Update for this client"
                    : kind === "CLARIFICATION"
                      ? "Question or reply"
                      : "Message"}
                <textarea name="body" required maxLength={4000} rows={2} />
              </label>
              {kind === "DOCUMENT" && (
                <label>
                  File · 12 MB maximum
                  <input
                    type="file"
                    required
                    name="file"
                    accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png"
                  />
                </label>
              )}
              <button className="cx-primary" disabled={busy}>
                {kind === "DOCUMENT"
                  ? "Share document"
                  : kind === "UPDATE"
                    ? "Publish update"
                    : "Send"}
              </button>
            </form>
          )}
          {!posts.length && <p>No entries yet.</p>}
          {posts.map((post) => (
            <div key={post.id} className="cx-box">
              <div className="cx-line">
                <strong>{post.fromAdmin ? "Kryadha" : "Client"}</strong>
                <small>{stamp(post.createdAt)}</small>
              </div>
              <p>{post.body}</p>
              {post.fileName && (
                <a href={base + path + "/files/" + post.id}>
                  Download {post.fileName}
                </a>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
