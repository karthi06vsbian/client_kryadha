import dynamic from "next/dynamic";
const EmployeeDocument = dynamic(() => import("./EmployeeDocument"), {
  ssr: false,
});
import { useState, type ReactNode } from "react";
import { api, nice, stamp, date, onTeam, progress } from "../lib/api";
import {
  Avatar,
  Modal,
  usePortal,
  type Dialog,
  History,
  Progress,
  Tabs,
  Table,
  Badge,
  Add,
} from "./ui";
import { People, TaskTable } from "./Pages";
import { Files, TaskDetail } from "./Task";
const titles: Record<string, string> = {
  member: "Member",
  team: "Team",
  credentials: "Manage access",
  permissions: "Role permissions",
  project: "Project",
  task: "Task",
  print: "Certificate",
  settings: "Organization",
  award: "Recognition",
  certificate: "Issue certificate",
  password: "Change password",
  profile: "Preferences",
  temporary: "Temporary password",
  logout: "Sign out?",
  person: "Member profile",
};
export function Forms({ m, close }: { m: Dialog; close: () => void }) {
  const { d, save, person, open, go, can } = usePortal(),
    { kind: k, id, refId } = m;
  const p = d.members.find((x) => x.id === id),
    t = d.teams.find((x) => x.id === id),
    pr = d.projects.find((x) => x.id === id),
    role = d.roles.find((x) => x.id === id),
    cert = d.certificates.find((x) => x.id === id),
    parent = d.tasks.find((x) => x.id === refId);
  const [error, say] = useState(""),
    [busy, setBusy] = useState(false),
    [tab, setTab] = useState("Overview");
  const [roleId, chooseRole] = useState(
    p?.roleId || d.roles.find((r) => r.name === "WORKER")?.id,
  );
  const [pid, chooseProject] = useState(parent?.projectId || 0),
    [tid, chooseTeam] = useState(parent?.teamId || 0);
  const people = (r?: string) =>
    d.members.filter(
      (u) =>
        u.active && (!r || d.roles.find((x) => x.id === u.roleId)?.name === r),
    );
  const options = (rows: { id: number; name: string }[]) =>
    rows.map((x) => (
      <option value={x.id} key={x.id}>
        {nice(x.name)}
      </option>
    ));
  const field = (
    name: string,
    label: string,
    value?: string | number,
    type = "text",
    required = true,
  ) => (
    <label>
      {label}
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={value}
        minLength={type === "password" && name !== "current" ? 12 : undefined}
        maxLength={type === "password" ? 72 : 170}
        autoComplete={type === "password" ? "new-password" : "off"}
      />
    </label>
  );
  const select = (
    name: string,
    label: string,
    items: ReactNode,
    value?: string | number,
    change?: (x: number) => void,
    optional = false,
  ) => (
    <label>
      {label}
      <select
        name={name}
        required={!optional}
        defaultValue={value || ""}
        onChange={(e) => change?.(+e.target.value)}
      >
        <option value="">{optional ? "None" : "Choose…"}</option>
        {items}
      </select>
    </label>
  );
  const choices = (items: string[]) =>
    items.map((v) => (
      <option value={v} key={v}>
        {nice(v)}
      </option>
    ));
  const area = (name: string, label: string, value?: string) => (
    <label className="wide">
      {label}
      <textarea name={name} defaultValue={value} maxLength={20000} />
    </label>
  );
  const check = (name: string, label: string, value = false) => (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={value} />
      {label}
    </label>
  );
  const edit = !!id;
  const teams = d.teams.filter((t) => t.status === "Active");
  const team = teams.find((x) => x.id === tid);
  if (k === "employeeDocument" && p && can("admin"))
    return (
      <Modal title={p.name + " · Workspace"} close={close}>
        <EmployeeDocument employee={p.id} />
      </Modal>
    );
  if (k === "taskDetail" && can("admin")) {
    // Admins have summary metadata only. Never fetch the private task document.
    const task = d.tasks.find((row) => row.id === id);
    return (
      <Modal title="Task summary" close={close}>
        <div className="pad">
          {task ? (
            <>
              <h2>{task.title}</h2>
              <Badge value={task.status} />
              <p>Due {date(task.deadline)}</p>
              <Progress n={task.progress} />
            </>
          ) : (
            <p>Task no longer available.</p>
          )}
        </div>
      </Modal>
    );
  }
  if (k === "taskDetail")
    return (
      <Modal title="Task details" close={close}>
        <TaskDetail id={id!} close={close} />
      </Modal>
    );
  if ((k === "teamDetail" && t) || (k === "projectDetail" && pr)) {
    const teamView = k === "teamDetail",
      tasks = d.tasks.filter((x) =>
        teamView ? x.teamId === id : x.projectId === id,
      ),
      links = d.links.filter((x) =>
        teamView ? x.teamId === id : x.projectId === id,
      ),
      related = d.teams.filter((t) => links.some((l) => l.teamId === t.id)),
      projects = d.projects.filter((p) =>
        links.some((l) => l.projectId === p.id),
      );
    const row = teamView ? t! : pr!;
    return (
      <Modal title={row.name} close={close}>
        <div className="pad">
          <Tabs
            tabs={
              teamView
                ? [
                    "Overview",
                    "Members",
                    "Projects",
                    "Tasks",
                    "Performance",
                    "Activity",
                  ]
                : [
                    "Overview",
                    "Teams",
                    "Tasks",
                    ...(!can("admin")
                      ? ["Files", "Deliverables", "Timeline"]
                      : []),
                    "Activity",
                  ]
            }
            value={tab}
            set={setTab}
          />
          {tab === "Overview" && (
            <>
              <Badge value={row.status} />
              <p>{row.description}</p>
              <p>
                Chief · {person(row.chiefId)}
                <br />
                Lead · {person(teamView ? t!.leaderId : pr!.leadId)}
              </p>
              {!teamView && (
                <>
                  <p>
                    {pr!.code} · {pr!.priority} · {date(pr!.start)} –{" "}
                    {date(pr!.deadline)}
                  </p>
                  <p>{pr!.requirements}</p>
                </>
              )}
              <Progress n={progress(tasks)} />
              <div className="actions">
                {teamView && can("admin") && (
                  <button className="outline" onClick={() => open("team", id)}>
                    Edit or archive team
                  </button>
                )}
                {!teamView && can("projects") && (
                  <button
                    className="outline"
                    onClick={() => open("project", id)}
                  >
                    Edit project
                  </button>
                )}
              </div>
            </>
          )}
          {tab === "Members" && (
            <>
              <People rows={d.members.filter((u) => onTeam(t!, u.id))} />
              {can("admin") && (
                <Add kind="member" label="Add worker" refId={id} />
              )}
            </>
          )}
          {tab === "Tasks" && <TaskTable tasks={tasks} mini />}
          {tab === "Performance" && can("admin") && (
            <Table
              heads={["Team", "Completed", "Open"]}
              rows={[
                [
                  row.name,
                  tasks.filter((task) => task.status === "Completed").length,
                  tasks.filter((task) => task.status !== "Completed").length,
                ],
              ]}
            />
          )}
          {tab === "Performance" && !can("admin") && (
            <Table
              heads={["Member", "Completed", "Open"]}
              rows={d.members
                .filter((u) => onTeam(t!, u.id))
                .map((u) => [
                  u.name,
                  ...[true, false].map(
                    (b) =>
                      tasks.filter(
                        (x) =>
                          x.assigneeId === u.id &&
                          (x.status === "Completed") === b,
                      ).length,
                  ),
                ])}
            />
          )}
          {tab === "Projects" && (
            <Table
              heads={["Project", "Deadline"]}
              rows={projects.map((x) => [
                <button
                  className="link"
                  onClick={() => open("projectDetail", x.id)}
                >
                  {x.name}
                </button>,
                date(x.deadline),
              ])}
            />
          )}
          {tab === "Teams" && (
            <Table
              heads={["Team", "Leader"]}
              rows={related.map((x) => [
                <button
                  className="link"
                  onClick={() => open("teamDetail", x.id)}
                >
                  {x.name}
                </button>,
                person(x.leaderId),
              ])}
            />
          )}
          {tab === "Activity" && (
            <History
              logs={(can("admin") ? d.logs : d.activity).filter(
                (l) =>
                  tasks.some((x) => x.id === l.taskId) ||
                  (teamView
                    ? l.teamId === id ||
                      (l.entity === "Team" && l.entityId === id)
                    : l.projectId === id),
              )}
            />
          )}
          {tab === "Files" && <Files projectId={id} editable={can("assign")} />}
          {tab === "Deliverables" && (
            <TaskTable
              mini
              tasks={tasks.filter((x) => x.status === "Completed")}
            />
          )}
          {tab === "Timeline" && (
            <Table
              heads={["Task", "Start", "Due"]}
              rows={tasks.map((x) => [
                x.title,
                date(x.start),
                date(x.deadline),
              ])}
            />
          )}
        </div>
      </Modal>
    );
  }
  if (k === "print" && cert)
    return (
      <Modal title="Certificate details" close={close}>
        <div className="certificate">
          <small>
            {d.org} · KR-{cert.id}
          </small>
          <h1>{cert.revoked ? "REVOKED" : cert.award}</h1>
          <p>Presented to</p>
          <h2>{person(cert.employeeId)}</h2>
          <p>{cert.reason}</p>
          <p>{d.projects.find((x) => x.id === cert.projectId)?.name}</p>
          <p>
            {person(cert.issuerId)} · {date(cert.createdAt)}
          </p>
          <small>{cert.verification}</small>
        </div>
        <footer>
          {!cert.revoked && (
            <button className="primary" onClick={() => window.print()}>
              Print / Save PDF
            </button>
          )}
          {can("admin") && (
            <button
              onClick={() => {
                if (confirm("Change certificate status?"))
                  void save(
                    "/certificates/" + id,
                    { revoked: !cert.revoked },
                    "PATCH",
                  ).catch(() => {});
              }}
            >
              {cert.revoked ? "Restore" : "Revoke"}
            </button>
          )}
        </footer>
      </Modal>
    );
  const projectRow = k === "project" ? pr : undefined;
  const manual = ["person", "temporary", "credentials"].includes(k);
  return (
    <Modal title={titles[k] || nice(k)} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            b: Record<string, unknown> = Object.fromEntries(f.entries());
          const send = (path: string, data: unknown = b) =>
            save(path + (edit ? "/" + id : ""), data, edit ? "PATCH" : "POST");
          say("");
          setBusy(true);
          try {
            switch (k) {
              case "member":
                if (
                  edit &&
                  !f.has("active") &&
                  p?.active &&
                  !confirm("Deactivate this account and revoke its sessions?")
                )
                  break;
                await send("/users", {
                  ...b,
                  active: f.has("active"),
                  teamId: b.teamId || null,
                });
                break;
              case "team":
                if (b.status === "Archived" && !confirm("Archive this team?"))
                  break;
                await send("/teams");
                break;
              case "project":
                await send("/projects", { ...b, teamIds: f.getAll("teams") });
                break;
              case "task":
                await send("/tasks", { ...b, parentId: refId });
                break;
              case "award":
                await send("/performance", {
                  ...b,
                  eligible: f.has("eligible"),
                  extraordinary: f.has("extraordinary"),
                });
                break;
              case "certificate":
                await send("/certificates", {
                  ...b,
                  projectId: b.projectId || null,
                });
                break;
              case "permissions":
                await send("/roles", {
                  permissions: [
                    ...Object.keys(b)
                      .filter((x) => x.startsWith("perm_"))
                      .map((x) => x.slice(5)),
                    ...(role?.name === "FOUNDER" ? ["global"] : []),
                  ],
                });
                break;
              case "settings":
                await send("/settings");
                break;
              case "profile":
                await save(
                  "/profile",
                  { ...b, alerts: f.has("alerts") },
                  "PATCH",
                );
                break;
              case "password":
                await api("/auth/password", b);
                location.replace("/admin");
                break;
              case "logout":
                await api("/auth/logout", {});
                location.replace("/admin");
                break;
            }
          } catch (e) {
            say((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="formGrid">
          {k === "member" && (
            <>
              {field("name", "Full name", p?.name)}
              {field("employeeId", "Employee ID", p?.employeeId)}
              {field("username", "Username", p?.username)}
              {field("email", "Email", p?.email, "email")}
              {field("phone", "Phone", p?.phone, "tel", false)}
              {field("designation", "Designation", p?.designation)}
              {field(
                "joined",
                "Joining date",
                (p?.joined || new Date().toISOString()).slice(0, 10),
                "date",
              )}
              {select("roleId", "Role", options(d.roles), roleId, chooseRole)}
              {d.roles.find((r) => r.id === roleId)?.name === "WORKER" ? (
                select(
                  "teamId",
                  "Team",
                  options(teams),
                  refId ||
                    d.teams.find((t) =>
                      t.teamMember_team.some((x) => x.userId === p?.id),
                    )?.id,
                  undefined,
                  true,
                )
              ) : (
                <small>Choose chiefs and leads in Teams.</small>
              )}
              {!p &&
                field(
                  "password",
                  "Temporary password · 12+ characters",
                  "",
                  "password",
                )}
              {check("active", "Active account", p?.active ?? true)}
              {p && (
                <button
                  type="button"
                  className="link"
                  onClick={() => open("credentials", id)}
                >
                  Manage credentials
                </button>
              )}
            </>
          )}
          {k === "credentials" && p && (
            <div className="wide">
              <h3>
                {p.name} · {p.username}
              </h3>
              <p>
                Last login {stamp(p.lastLogin)} · {p.failed} failed attempts
              </p>
              {["reset", "force", "unlock", "toggle"].map((mode, i) => (
                <button
                  key={mode}
                  type="button"
                  className="blockrow"
                  onClick={async () => {
                    if (
                      !confirm("Confirm this change? Active sessions will end.")
                    )
                      return;
                    try {
                      if (mode === "toggle")
                        await save(
                          "/users/" + id,
                          { active: !p.active },
                          "PATCH",
                        );
                      else
                        await save("/users/" + id + "/reset-password", {
                          mode,
                        });
                    } catch (e) {
                      say((e as Error).message);
                    }
                  }}
                >
                  {
                    [
                      "Generate temporary password",
                      "Force password change",
                      "Clear login lock",
                      p.active ? "Deactivate login" : "Reactivate login",
                    ][i]
                  }
                </button>
              ))}
            </div>
          )}
          {k === "temporary" && (
            <div className="wide">
              <p>
                Share privately after verifying the member’s identity. This
                password is displayed once.
              </p>
              <code>{m.value}</code>
            </div>
          )}
          {k === "team" && (
            <>
              {field("name", "Team name", t?.name)}
              {select(
                "status",
                "Status",
                choices(["Active", "Inactive", "Archived"]),
                t?.status || "Active",
              )}
              {select("chiefId", "Chief", options(people("CHIEF")), t?.chiefId)}
              {select(
                "leaderId",
                "Team leader",
                options(people("TEAM_LEADER")),
                t?.leaderId,
              )}
              {area("description", "Description", t?.description)}
              <small className="wide">
                Assign or transfer workers from Members → Edit.
              </small>
            </>
          )}
          {k === "person" && p && (
            <div className="wide">
              <Avatar p={p} />
              <h2>{p.name}</h2>
              <p>
                {p.employeeId} · {p.designation}
              </p>
              <p>
                {d.teams
                  .filter((t) => onTeam(t, p.id))
                  .map((t) => t.name)
                  .join(", ")}
              </p>
              <p>
                {p.email} {p.phone}
              </p>
              {can("admin") &&
                d.roles
                  .find((r) => r.id === p.roleId)
                  ?.permissions.includes("work") && (
                  <button
                    className="outline"
                    type="button"
                    onClick={() => open("employeeDocument", p.id)}
                  >
                    Workspace
                  </button>
                )}
              {can("admin") && (
                <button
                  type="button"
                  className="link"
                  onClick={() => open("member", p.id)}
                >
                  Edit member
                </button>
              )}
            </div>
          )}
          {k === "permissions" &&
            role &&
            d.limits[role.name]
              .filter((x) => x !== "global")
              .map((x) => (
                <div key={x}>
                  {check("perm_" + x, nice(x), role.permissions.includes(x))}
                </div>
              ))}
          {k === "project" && (
            <>
              {field("name", "Project name", pr?.name)}
              {field("code", "Project ID", pr?.code)}
              {field(
                "clientRef",
                "Client reference",
                pr?.clientRef || "",
                "text",
                false,
              )}
              {select(
                "status",
                "Status",
                choices([
                  "Planning",
                  "Active",
                  "On Hold",
                  "Review",
                  "Completed",
                  "Archived",
                ]),
                pr?.status || "Planning",
              )}
              {select(
                "chiefId",
                "Chief",
                options(people("CHIEF")),
                pr?.chiefId,
              )}
              {select(
                "leadId",
                "Project lead",
                options(people("TEAM_LEADER")),
                pr?.leadId,
              )}
              <div className="wide">
                <b>Assigned teams</b>
                {teams.map((t) => (
                  <label className="check" key={t.id}>
                    <input
                      type="checkbox"
                      name="teams"
                      value={t.id}
                      defaultChecked={d.links.some(
                        (l) => l.projectId === id && l.teamId === t.id,
                      )}
                    />
                    {t.name} · {person(t.chiefId)} / {person(t.leaderId)}
                  </label>
                ))}
              </div>
            </>
          )}
          {k === "task" && (
            <>
              {field("title", parent ? "Subtask title" : "Task title")}
              {select(
                "mode",
                "Workspace",
                choices(["DOCUMENT", "CODE"]),
                "DOCUMENT",
              )}
              {select(
                "projectId",
                "Project",
                options(
                  d.projects.filter(
                    (p) => !["Archived", "Completed"].includes(p.status),
                  ),
                ),
                pid,
                (x) => {
                  chooseProject(x);
                  chooseTeam(0);
                },
              )}
              <div key={pid}>
                {select(
                  "teamId",
                  "Team",
                  options(
                    teams.filter((t) =>
                      d.links.some(
                        (x) => x.projectId === pid && x.teamId === t.id,
                      ),
                    ),
                  ),
                  tid,
                  chooseTeam,
                )}
              </div>
              <div key={"assignee" + tid}>
                {select(
                  "assigneeId",
                  "Assign to",
                  options(
                    people().filter(
                      (u) =>
                        team &&
                        onTeam(team, u.id) &&
                        (u.id === team.chiefId
                          ? can("global")
                          : u.id === team.leaderId
                            ? can("supervise")
                            : true),
                    ),
                  ),
                )}
              </div>
            </>
          )}
          {["project", "task"].includes(k) && (
            <>
              {select(
                "priority",
                "Priority",
                choices(["Low", "Normal", "High", "Critical"]),
                projectRow?.priority || "Normal",
              )}
              {field(
                "start",
                "Start date",
                (projectRow?.start || new Date().toISOString()).slice(0, 10),
                "date",
              )}
              {field(
                "deadline",
                "Deadline",
                projectRow?.deadline.slice(0, 10),
                "date",
              )}
              {area("description", "Description", projectRow?.description)}
              {area("requirements", "Requirements", projectRow?.requirements)}
            </>
          )}
          {["award", "certificate"].includes(k) && (
            <>
              {select(
                "employeeId",
                "Member",
                options(people().filter((p) => p.id !== d.me.id)),
              )}
              {k === "award" ? (
                <>
                  {field("points", "Credits", 5, "number")}
                  {check("extraordinary", "Extraordinary")}
                  {check("eligible", "Certificate eligible")}
                </>
              ) : (
                <>
                  {field("award", "Award")}
                  {select(
                    "projectId",
                    "Project",
                    options(d.projects),
                    undefined,
                    undefined,
                    true,
                  )}
                </>
              )}
              {area("reason", "Reason")}
            </>
          )}
          {k === "settings" && field("name", "Organization", d.org)}
          {k === "profile" && (
            <>
              {field("phone", "Phone", d.me.phone, "tel", false)}
              {select(
                "theme",
                "Appearance",
                choices(["light", "dark", "system"]),
                d.me.theme,
              )}
              {check("alerts", "Show notification alerts", d.me.alerts)}
            </>
          )}
          {k === "password" && (
            <>
              {field("current", "Current password", "", "password")}
              {field(
                "password",
                "New password · 12+ characters",
                "",
                "password",
              )}
            </>
          )}
          {k === "logout" && (
            <p className="wide">Save your workspace before leaving.</p>
          )}
        </div>
        {error && (
          <p role="alert" className="feedback">
            {error}
          </p>
        )}
        <footer>
          <button type="button" onClick={close}>
            {manual ? "Done" : "Cancel"}
          </button>
          {!manual && (
            <button disabled={busy} className="primary">
              {busy ? "Saving…" : k === "logout" ? "Sign out" : "Save changes"}
            </button>
          )}
        </footer>
      </form>
    </Modal>
  );
}
