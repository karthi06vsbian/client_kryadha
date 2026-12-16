import { useState, useEffect } from "react";
import { api, type Detail, host, stamp, date, onTeam } from "../lib/api";
import { usePortal, History, Progress, Add, Badge } from "./ui";
import { useQuery } from "@tanstack/react-query";
export function Files({
  taskId,
  projectId,
  editable,
}: {
  taskId?: number;
  projectId?: number;
  editable: boolean;
}) {
  const { d, reload } = usePortal(),
    [status, set] = useState("");
  const files = d.files.filter((f) =>
    taskId ? f.taskId === taskId : f.projectId === projectId,
  );
  return (
    <div className="blockrow">
      <h3>Attachments</h3>
      {files.map((f) => (
        <a className="link block" key={f.id} href={host + "/api/files/" + f.id}>
          {f.name}
        </a>
      ))}
      {!files.length && <p>No files yet</p>}
      {editable && (
        <label className="outline">
          Upload file · 12 MB max
          <input
            type="file"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const data = new FormData();
              data.append("file", file);
              data.append(
                taskId ? "taskId" : "projectId",
                String(taskId || projectId),
              );
              try {
                set("Uploading…");
                await api("/files", data);
                reload();
                set("Uploaded");
              } catch (e) {
                set((e as Error).message);
              }
            }}
          />
        </label>
      )}
      <small>{status}</small>
    </div>
  );
}
export function useDetail(id: number) {
  const q = useQuery({
    queryKey: ["task", id],
    queryFn: () => api<Detail>("/tasks/" + id),
  });
  useEffect(() => {
    const sync = () => {
      void q.refetch();
    };
    window.addEventListener("sync-task", sync);
    return () => window.removeEventListener("sync-task", sync);
  }, [q.refetch]);
  return q;
}
export function TaskDetail({ id, close }: { id: number; close: () => void }) {
  const { d, go, person, open, can, reload } = usePortal(),
    { data: t, refetch, error } = useDetail(id);
  const [msg, set] = useState(""),
    [info, say] = useState(""),
    [version, show] = useState<string>(),
    [busy, lock] = useState(false);
  if (can("admin"))
    return (
      <div className="pad">
        {d.tasks.find((t) => t.id === id)?.title} · See team overview for
        status.
      </div>
    );
  if (!t) return <p className="pad">{error?.message || "Loading…"}</p>;
  const targetRole = d.roles.find(
    (r) => r.id === d.members.find((m) => m.id === t.assigneeId)?.roleId,
  )?.name;
  const manages =
    can("global") ||
    targetRole === "WORKER" ||
    (d.me.role === "CHIEF" && targetRole === "TEAM_LEADER");
  const mine = t.assigneeId === d.me.id,
    path = "/tasks/" + id,
    sub = t.submissions.find((s) => s.status === "Pending"),
    team = d.teams.find((x) => x.id === t.teamId);
  const send = async (url: string, body: unknown, method = "POST") => {
    try {
      lock(true);
      await api(path + url, body, method);
      await refetch();
      reload();
      say("Saved");
      set("");
    } catch (e) {
      say((e as Error).message);
    } finally {
      lock(false);
    }
  };
  const remaining = Math.ceil((Date.parse(t.deadline) - Date.now()) / 3600000);
  return (
    <div className="pad">
      <Badge value={t.status} />
      <h2>{t.title}</h2>
      <p>
        {team?.name} · {person(t.assigneeId)} · Assigned by{" "}
        {person(t.creatorId)}
      </p>
      <p>
        {t.priority} priority · Due {stamp(t.deadline)}{" "}
        {t.status !== "Completed" &&
          (remaining < 0 ? "· Overdue" : "· " + remaining + "h left")}
      </p>
      <Progress n={t.progress} />
      <p>{t.description}</p>
      <p>{t.requirements}</p>
      <div className="actions">
        {mine && can("work") && (
          <button
            className="primary"
            onClick={async () => {
              if (t.status === "Assigned")
                await send(
                  "",
                  { status: "In Progress", progress: t.progress },
                  "PATCH",
                );
              close();
              go("/workspace/" + id);
            }}
          >
            {t.status === "Assigned" ? "Start task" : "Open workspace"}
          </button>
        )}
        {manages && can("assign") && t.status !== "Completed" && (
          <Add kind="task" refId={id} label="Subtask" />
        )}
      </div>
      {manages &&
        can("assign") &&
        !["Completed", "Under Review"].includes(t.status) &&
        team && (
          <form
            className="filters"
            onSubmit={(e) => {
              e.preventDefault();
              void send(
                "",
                Object.fromEntries(new FormData(e.currentTarget)),
                "PATCH",
              );
            }}
          >
            <select required name="assigneeId" defaultValue="">
              <option value="">Reassign…</option>
              {d.members
                .filter(
                  (p) =>
                    p.active &&
                    p.id !== t.assigneeId &&
                    onTeam(team, p.id) &&
                    (p.id !== team.chiefId || can("global")) &&
                    (p.id !== team.leaderId || can("supervise")),
                )
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
            <input required name="reason" placeholder="Reason" />
            <button className="outline">Transfer</button>
          </form>
        )}
      <Files taskId={id} editable={mine || can("review")} />
      {t.document && (
        <>
          <h3>Latest workspace · v{t.document.revision}</h3>
          <ReadOnly
            content={version ?? t.document.content}
            code={t.mode === "CODE"}
          />
        </>
      )}
      {t.submissions.map((s) => (
        <div key={s.id} className="blockrow">
          <b>
            {s.status} · {person(s.authorId)}
          </b>
          <p>{s.message}</p>
          {s.feedback && <p>Feedback · {s.feedback}</p>}
          <button
            className="link"
            onClick={async () => {
              try {
                show(
                  (
                    await api<{ content: string }>(
                      path + "/versions/" + s.versionId,
                    )
                  ).content,
                );
                say("Showing snapshot above");
              } catch (e) {
                say((e as Error).message);
              }
            }}
          >
            View submission
          </button>
        </div>
      ))}
      {t.corrections.map((c) => (
        <p className="feedback" key={c.id}>
          Correction · {c.status} · {c.message}
        </p>
      ))}
      <h3>Discussion</h3>
      {t.comments.map((c) => (
        <p key={c.id}>
          <b>{person(c.authorId)}</b> · {c.message}
        </p>
      ))}
      <textarea
        placeholder="Comment, feedback or correction…"
        value={msg}
        onChange={(e) => set(e.target.value)}
      />
      <div className="actions">
        <button
          disabled={!msg || busy}
          className="outline"
          onClick={() => send("/comments", { message: msg })}
        >
          Comment
        </button>
        {mine && (
          <button
            disabled={!msg || busy}
            onClick={() =>
              send("/comments", { message: "Clarification requested · " + msg })
            }
          >
            Ask for clarification
          </button>
        )}
        {can("supervise") && !mine && t.status !== "Completed" && (
          <button
            disabled={!msg || busy}
            onClick={() => send("/corrections", { message: msg })}
          >
            Send correction
          </button>
        )}
        {manages &&
          can("review") &&
          !mine &&
          sub &&
          [true, false].map((v) => (
            <button
              key={String(v)}
              disabled={!msg || busy}
              className={v ? "primary" : "outline"}
              onClick={() => {
                if (
                  confirm(
                    v ? "Approve this submission?" : "Return for revision?",
                  )
                )
                  void send("/review", {
                    approved: v,
                    feedback: msg,
                    submissionId: sub.id,
                  });
              }}
            >
              {v ? "Approve" : "Request revision"}
            </button>
          ))}
      </div>
      <p role="status">{info}</p>
      <details>
        <summary>Assignment history</summary>
        {t.assignments.map((x) => (
          <p key={x.id}>
            {stamp(x.createdAt)} · {person(x.actorId)} → {person(x.assigneeId)}{" "}
            · {x.reason}
          </p>
        ))}
      </details>
      <details>
        <summary>Activity</summary>
        <History logs={t.activity} />
      </details>
    </div>
  );
}
export function ReadOnly({
  code,
  content,
}: {
  code: boolean;
  content: string;
}) {
  return code ? (
    <pre>{content}</pre>
  ) : (
    <div
      className="rich preview"
      dangerouslySetInnerHTML={{ __html: content }}
    />
  );
}
