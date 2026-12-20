import { Meetings } from "./Meetings";
import { Clients } from "./Clients";
import { DriveSettings } from "./Drive";
import { useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Users,
  Network,
  UserCheck,
  UserMinus,
  FolderKanban,
  Clock,
  ClipboardCheck,
  Activity,
  ChevronRight,
  Plus,
  Medal,
  ShieldCheck,
  Search,
} from "lucide-react";
import {
  usePortal,
  Add,
  Avatar,
  Badge,
  Table,
  History,
  Empty,
  Progress,
  Tabs,
} from "./ui";
import {
  date,
  stamp,
  nice,
  overdue,
  onTeam,
  progress,
  api,
  type Task,
  type Team,
  type Person,
  type Schedule,
} from "../lib/api";
export function Pages({ page, title }: { page: string; title: string }) {
  const { d, open, can } = usePortal();
  const admin = can("admin");
  if (page === "meetings") return <Meetings />;
  if (admin && page === "clients") return <Clients />;
  return (
    <>
      {page === "dashboard" ? (
        <Dashboard />
      ) : (
        <>
          <div className="between heading">
            <div>
              <div className="eyebrow">{d.org}</div>
              <h1>{title}</h1>
            </div>
            {admin && page === "members" && (
              <Add kind="member" label="Add member" />
            )}
            {admin && page === "teams" && (
              <Add kind="team" label="Create team" />
            )}
            {can("projects") && page === "projects" && (
              <Add kind="project" label="New project" />
            )}
            {can("assign") && page === "tasks" && (
              <Add kind="task" label="New task" />
            )}
            {can("award") && page === "performance" && (
              <Add kind="award" label="Give recognition" />
            )}
            {can("award") && page === "certificates" && (
              <Add kind="certificate" label="Issue certificate" />
            )}
          </div>
          {["members", "organization", "credentials"].includes(page) && (
            <Directory mode={page} />
          )}
          {page === "teams" && <Teams />}
          {page === "projects" && (
            <div className="cards">
              {d.projects.map((p) => (
                <button
                  className="card"
                  key={p.id}
                  onClick={() => open("projectDetail", p.id)}
                >
                  <div className="between">
                    <small>{p.code}</small>
                    <Badge value={p.status} />
                  </div>
                  <h2>{p.name}</h2>
                  <p>
                    {d.teams
                      .filter((t) =>
                        d.links.some(
                          (l) => l.projectId === p.id && l.teamId === t.id,
                        ),
                      )
                      .map((t) => t.name)
                      .join(" · ")}
                  </p>
                  <Progress
                    n={progress(d.tasks.filter((t) => t.projectId === p.id))}
                  />
                  <small>
                    Due {date(p.deadline)} · {p.priority}
                  </small>
                </button>
              ))}
              {!d.projects.length && <Empty />}
            </div>
          )}
          {["tasks", "workspace", "reviews"].includes(page) && (
            <TaskTable
              tasks={d.tasks.filter((t) =>
                page === "workspace"
                  ? t.assigneeId === d.me.id
                  : page === "reviews"
                    ? t.status === "Under Review"
                    : true,
              )}
            />
          )}
          {page === "activity" && (
            <section>
              <History logs={d.logs} />
            </section>
          )}
          {page === "schedule" && <Scheduler />}
          {page === "roles" && (
            <section>
              <Table
                heads={["Role", "Members", "Allowed operations", ""]}
                rows={d.roles.map((r) => [
                  nice(r.name),
                  d.members.filter((m) => m.roleId === r.id).length,
                  r.permissions.map(nice).join(" · ") || "Basic access",
                  r.name !== "ADMIN" && (
                    <button
                      className="link"
                      onClick={() => open("permissions", r.id)}
                    >
                      Manage
                    </button>
                  ),
                ])}
              />
            </section>
          )}
          {page === "settings" && admin && <DriveSettings />}
          {page === "settings" && (
            <section>
              <h2>{d.org}</h2>
              <p>
                Automatic account lock after five failed sign-ins. Reset
                passwords require a change at next login.
              </p>
              <button className="outline" onClick={() => open("settings")}>
                Edit organization
              </button>
            </section>
          )}
          {[
            "certificates",
            "performance",
            "supervision",
            "notifications",
            "profile",
          ].includes(page) && <Personal page={page} />}
        </>
      )}
    </>
  );
}
function Dashboard() {
  const { d, can, go, open, person } = usePortal(),
    admin = can("admin"),
    staff = d.members,
    active = staff.filter((p) => p.active).length,
    worker = d.me.role === "WORKER",
    tasks = d.tasks;
  const stats = admin
    ? ([
        ["Total members", staff.length, Users, "members"],
        ["Active accounts", active, UserCheck, "members"],
        ["Inactive", staff.length - active, UserMinus, "credentials"],
        [
          "Teams",
          d.teams.filter((t) => t.status === "Active").length,
          Network,
          "teams",
        ],
      ] as const)
    : ([
        [
          "In progress",
          tasks.filter((t) => t.status === "In Progress").length,
          Activity,
          "tasks",
        ],
        [
          "Under review",
          tasks.filter((t) => t.status === "Under Review").length,
          ClipboardCheck,
          can("review") ? "reviews" : "tasks",
        ],
        ["Overdue", tasks.filter(overdue).length, Clock, "tasks"],
        [
          "Done this month",
          tasks.filter(
            (t) =>
              t.completedAt &&
              t.completedAt.slice(0, 7) ===
                new Date().toISOString().slice(0, 7),
          ).length,
          UserCheck,
          "tasks",
        ],
      ] as const);
  const alerts = staff.filter(
    (p) =>
      p.resetRequested ||
      (p.lockedUntil && Date.parse(p.lockedUntil) > Date.now()),
  );
  return (
    <>
      <div className="between heading">
        <div>
          <div className="eyebrow">
            {new Date().toLocaleDateString("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </div>
          <h1>
            {admin ? "Administration" : "Welcome, " + d.me.name.split(" ")[0]}
          </h1>
          <p>
            {admin
              ? "Manage people, access and team structure."
              : worker
                ? "Your research queue and upcoming deadlines."
                : staff.length +
                  " members  ·  " +
                  d.teams.length +
                  " teams  ·  " +
                  d.projects.filter((p) => p.status === "Active").length +
                  " active projects" +
                  (can("supervise")
                    ? "  ·  " +
                      d.presence.filter((p) => p.status === "Active").length +
                      " active now"
                    : "")}
          </p>
        </div>
        {admin ? (
          <Add kind="member" label="Add member" />
        ) : can("projects") ? (
          <Add kind="project" label="New project" />
        ) : can("assign") ? (
          <Add kind="task" label="New task" />
        ) : can("work") ? (
          <button className="primary" onClick={() => go("workspace")}>
            Workspace <ArrowUpRight />
          </button>
        ) : null}
      </div>
      {alerts.length > 0 && (
        <button className="feedback" onClick={() => go("credentials")}>
          {alerts.length} accounts need attention <ChevronRight />
        </button>
      )}
      <div className="stats">
        {stats.map(([label, n, Icon, to]) => (
          <button key={label} className="metric" onClick={() => go(to)}>
            <span>
              <Icon />
              {label}
            </span>
            <strong>{n}</strong>
            <ArrowUpRight className="arrow" />
          </button>
        ))}
      </div>
      {admin ? (
        <>
          <div className="duo">
            <section>
              <header>
                <h2>Recently added</h2>
                <button className="link" onClick={() => go("members")}>
                  All members <ChevronRight />
                </button>
              </header>
              <People
                rows={[...staff].sort((a, b) => b.id - a.id).slice(0, 5)}
                compact
              />
            </section>
            <section>
              <header>
                <h2>Role distribution</h2>
                <button title="Manage permissions" onClick={() => go("roles")}>
                  <ArrowUpRight />
                </button>
              </header>
              <div className="stackbar">
                {d.roles.map((r, i) => (
                  <span
                    key={r.id}
                    style={{
                      background: colors[i],
                      flex: staff.filter((p) => p.roleId === r.id).length,
                    }}
                  />
                ))}
              </div>
              {d.roles.map((r, i) => (
                <div key={r.id} className="roleRow">
                  <i style={{ background: colors[i] }} />
                  {nice(r.name)}
                  <b>{staff.filter((p) => p.roleId === r.id).length}</b>
                </div>
              ))}
            </section>
          </div>
          <div className="duo">
            <section>
              <header>
                <h2>Teams</h2>
                <button className="link" onClick={() => go("teams")}>
                  Manage <ChevronRight />
                </button>
              </header>
              {d.teams
                .filter((t) => t.status === "Active")
                .slice(0, 5)
                .map((t) => (
                  <button
                    key={t.id}
                    className="feed"
                    onClick={() => open("teamDetail", t.id)}
                  >
                    <span className="tileicon">
                      <Network />
                    </span>
                    <span>
                      {t.name}
                      <small>Lead · {person(t.leaderId)}</small>
                    </span>
                    <small>{t.teamMember_team.length + 2} members</small>
                    <ChevronRight />
                  </button>
                ))}
              {!d.teams.length && <Empty />}
            </section>
            <section>
              <h2>Recent sign-ins</h2>
              {d.logs
                .filter((l) => l.action === "Signed in")
                .slice(0, 4)
                .map((l) => (
                  <div className="feed" key={l.id}>
                    <ShieldCheck />
                    <span>
                      {person(l.actorId)}
                      <small>{stamp(l.createdAt)}</small>
                    </span>
                  </div>
                ))}
            </section>
          </div>
        </>
      ) : (
        <>
          {worker ? (
            <section>
              <header>
                <h2>Today’s work</h2>
                <Badge value={d.performance[0]?.grade} />
              </header>
              <TaskTable
                mini
                tasks={tasks.filter(
                  (t) =>
                    Date.parse(t.start) <= Date.now() &&
                    t.status !== "Completed",
                )}
              />
              <button className="link" onClick={() => go("schedule")}>
                <CalendarDays /> Weekly availability
              </button>
            </section>
          ) : (
            <Teams />
          )}
          <div className="duo">
            <section>
              <h2>Priority & deadlines</h2>
              <TaskTable
                mini
                tasks={tasks
                  .filter((t) => t.status !== "Completed")
                  .slice(0, 6)}
              />
            </section>
            <section>
              <h2>Project progress</h2>
              {d.projects
                .filter((p) => p.status !== "Archived")
                .map((p) => (
                  <button
                    className="blockrow"
                    key={p.id}
                    onClick={() => open("projectDetail", p.id)}
                  >
                    {p.name}
                    <Progress
                      n={progress(tasks.filter((t) => t.projectId === p.id))}
                    />
                  </button>
                ))}
              {!d.projects.length && <Empty />}
            </section>
          </div>
          <div className="duo">
            <section>
              <h2>Recent submissions</h2>
              {d.submissions.slice(0, 5).map((s) => (
                <button
                  className="feed"
                  key={s.id}
                  onClick={() => open("taskDetail", s.taskId)}
                >
                  <span>
                    {d.tasks.find((t) => t.id === s.taskId)?.title}
                    <small>{person(s.authorId)}</small>
                  </span>
                  <Badge value={s.status} />
                </button>
              ))}
              {!d.submissions.length && <Empty />}
            </section>
            <section>
              <h2>Performance</h2>
              {d.performance.slice(0, 5).map((p) => (
                <div key={p.userId} className="feed">
                  <span>{person(p.userId)}</span>
                  <Badge value={p.grade} />
                </div>
              ))}
            </section>
          </div>
          <Contributions />
          <GitHubRepos />
          <section>
            <h2>Recent activity</h2>
            <History logs={d.activity.slice(0, 6)} />
          </section>
        </>
      )}
    </>
  );
}
const colors = ["#273548", "#5378ee", "#38a496", "#88b9e8", "#bcc8e6"];
export function People({
  rows,
  compact = false,
  credentials = false,
}: {
  rows: Person[];
  compact?: boolean;
  credentials?: boolean;
}) {
  const { d, can, open, person } = usePortal(),
    admin = can("admin");
  return (
    <Table
      heads={[
        "Member",
        ...(admin && !credentials && !compact ? ["Workspace"] : []),
        "Role",
        ...(compact
          ? []
          : credentials
            ? ["Last login", "Failed", "Access"]
            : [
                "Team",
                "Lead",
                ...(admin ? ["Email", "Phone", "Last login"] : []),
              ]),
        "Status",
        ...(admin && !compact ? ["Actions"] : []),
      ]}
      rows={rows.map((p) => {
        const teams = d.teams.filter((t) => onTeam(t, p.id));
        return [
          <button className="who" onClick={() => open("person", p.id)}>
            <Avatar p={p} />
            <span>
              {p.name}
              <small>{p.employeeId}</small>
            </span>
          </button>,
          ...(admin && !credentials && !compact
            ? [
                d.roles
                  .find((r) => r.id === p.roleId)
                  ?.permissions.includes("work") ? (
                  <button
                    className="link"
                    onClick={() => open("employeeDocument", p.id)}
                  >
                    Workspace
                  </button>
                ) : (
                  "—"
                ),
              ]
            : []),
          nice(d.roles.find((r) => r.id === p.roleId)!.name),
          ...(compact
            ? []
            : credentials
              ? [
                  stamp(p.lastLogin),
                  p.failed,
                  p.resetRequested
                    ? "Reset requested"
                    : p.lockedUntil && Date.parse(p.lockedUntil) > Date.now()
                      ? "Locked"
                      : p.force
                        ? "Must change"
                        : "Standard",
                ]
              : [
                  teams.map((t) => t.name).join(", ") || "—",
                  teams.map((t) => person(t.leaderId)).join(", ") || "—",
                  ...(admin
                    ? [p.email, p.phone || "—", stamp(p.lastLogin)]
                    : []),
                ]),
          <Badge value={p.active ? "Active" : "Inactive"} />,
          ...(admin && !compact
            ? [
                <button
                  className="link"
                  onClick={() =>
                    open(credentials ? "credentials" : "member", p.id)
                  }
                >
                  {credentials ? "Manage" : "Edit"}
                </button>,
              ]
            : []),
        ];
      })}
    />
  );
}
function Directory({ mode }: { mode: string }) {
  const { d } = usePortal();
  const [q, set] = useState(""),
    [role, filter] = useState(""),
    [team, pick] = useState(""),
    [state, status] = useState(""),
    [tab, view] = useState("List");
  const rows = d.members.filter((p) => {
    const teams = d.teams.filter((t) => onTeam(t, p.id));
    return (
      (!role || p.roleId === +role) &&
      (!team || teams.some((t) => t.id === +team)) &&
      (!state || p.active === (state === "Active")) &&
      [p.employeeId, p.email, p.name, p.username, ...teams.map((t) => t.name)]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase())
    );
  });
  return (
    <section>
      {mode === "organization" && (
        <Tabs tabs={["List", "Team", "Hierarchy"]} value={tab} set={view} />
      )}
      <div className="filters">
        <input
          placeholder="Search members or teams"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <select aria-label="Role" onChange={(e) => filter(e.target.value)}>
          <option value="">All roles</option>
          {d.roles.map((r) => (
            <option key={r.id} value={r.id}>
              {nice(r.name)}
            </option>
          ))}
        </select>
        <select aria-label="Team" onChange={(e) => pick(e.target.value)}>
          <option value="">All teams</option>
          {d.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select aria-label="Status" onChange={(e) => status(e.target.value)}>
          <option value="">All statuses</option>
          <option>Active</option>
          <option>Inactive</option>
        </select>
        <small>{rows.length} members</small>
      </div>
      {tab === "List" ? (
        <People rows={rows} credentials={mode === "credentials"} />
      ) : tab === "Team" ? (
        <Teams members={rows} />
      ) : (
        d.roles
          .filter((r) => r.name !== "ADMIN")
          .map((r) => (
            <div className="branch" key={r.id}>
              <h3>{nice(r.name)}</h3>
              {rows
                .filter((p) => p.roleId === r.id)
                .map((p) => (
                  <p key={p.id}>
                    {p.name} ·{" "}
                    {d.teams
                      .filter((t) => onTeam(t, p.id))
                      .map((t) => t.name)
                      .join(", ") || d.org}
                  </p>
                ))}
            </div>
          ))
      )}
    </section>
  );
}
function Teams({ members }: { members?: Person[] }) {
  const { d, open, person } = usePortal();
  return (
    <div className="cards">
      {d.teams
        .filter((t) => !members || members.some((m) => onTeam(t, m.id)))
        .map((t) => {
          const tasks = d.tasks.filter((x) => x.teamId === t.id),
            projects = d.projects.filter((p) =>
              d.links.some((l) => l.teamId === t.id && l.projectId === p.id),
            );
          return (
            <button
              key={t.id}
              className="card"
              onClick={() => open("teamDetail", t.id)}
            >
              <div className="between">
                <span className="tileicon">
                  <Network />
                </span>
                <Badge value={t.status} />
              </div>
              <h2>{t.name}</h2>
              <small>
                {person(t.leaderId)} · {t.teamMember_team.length + 2} members
              </small>
              <p>
                {projects.map((p) => p.name).join(" · ") ||
                  "No projects assigned"}
              </p>
              <Progress n={progress(tasks)} />
              <small>
                {tasks.length} tasks · Next deadline{" "}
                {date(tasks.find((t) => t.status !== "Completed")?.deadline)}
              </small>
            </button>
          );
        })}
      {!d.teams.length && <Empty text="No teams assigned" />}
    </div>
  );
}
export function TaskTable({
  tasks,
  mini = false,
}: {
  tasks: Task[];
  mini?: boolean;
}) {
  const { d, open, person, go, can } = usePortal(),
    [q, set] = useState(""),
    [status, filter] = useState("");
  const rows = tasks.filter(
    (t) =>
      (!status || (status === "Overdue" ? overdue(t) : t.status === status)) &&
      t.title.toLowerCase().includes(q.toLowerCase()),
  );
  const content = (
    <>
      {!mini && (
        <div className="filters">
          <input
            placeholder="Find a task"
            onChange={(e) => set(e.target.value)}
          />
          <select
            aria-label="Task status"
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All statuses</option>
            {[...new Set([...tasks.map((t) => t.status), "Overdue"])].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </div>
      )}
      <Table
        heads={[
          "Task",
          ...(!mini ? ["Assigned to", "Progress"] : []),
          "Deadline",
          "Status",
          "",
        ]}
        rows={rows.map((t) => [
          <button
            className="titleLink"
            onClick={() => open("taskDetail", t.id)}
          >
            {t.title}
            <small>
              {d.projects.find((p) => p.id === t.projectId)?.name}
              {t.priority && " · " + t.priority}
            </small>
          </button>,
          ...(!mini ? [person(t.assigneeId), <Progress n={t.progress} />] : []),
          <span className={overdue(t) ? "late" : ""}>{date(t.deadline)}</span>,
          <Badge value={t.status} />,
          !can("admin") && (
            <button
              className="link"
              onClick={() =>
                t.assigneeId === d.me.id && can("work")
                  ? go("/workspace/" + t.id)
                  : open("taskDetail", t.id)
              }
            >
              Open
            </button>
          ),
        ])}
      />
    </>
  );
  return mini ? content : <section>{content}</section>;
}
function Scheduler() {
  const { d, save } = usePortal(),
    [rows, set] = useState(() =>
      Array.from(
        { length: 7 },
        (_, day) =>
          d.schedules.find((s) => s.userId === d.me.id && s.day === day) || {
            day,
            userId: d.me.id,
            start: "09:00",
            end: "17:00",
            available: false,
          },
      ),
    );
  const update = (day: number, data: Partial<Schedule>) =>
    set(rows.map((r) => (r.day === day ? { ...r, ...data } : r)));
  const min = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  return (
    <>
      <section>
        <header>
          <h2>Weekly availability · IST</h2>
          <b>
            {(
              rows.reduce(
                (sum, r) => sum + (r.available ? min(r.end) - min(r.start) : 0),
                0,
              ) / 60
            ).toFixed(1)}{" "}
            hours
          </b>
        </header>
        {rows.map((r, i) => (
          <div className="schedule" key={i}>
            <label className="check">
              <input
                type="checkbox"
                checked={r.available}
                onChange={(e) => update(i, { available: e.target.checked })}
              />
              {
                [
                  "Monday",
                  "Tuesday",
                  "Wednesday",
                  "Thursday",
                  "Friday",
                  "Saturday",
                  "Sunday",
                ][i]
              }
            </label>
            {r.available ? (
              <>
                {(["start", "end"] as const).map((k) => (
                  <input
                    aria-label={k}
                    key={k}
                    value={r[k]}
                    type="time"
                    onChange={(e) => update(i, { [k]: e.target.value })}
                  />
                ))}
              </>
            ) : (
              <small>Off</small>
            )}
          </div>
        ))}
        <button
          className="primary"
          onClick={() => save("/schedules", rows).catch(() => {})}
        >
          Save schedule
        </button>
      </section>
      <section>
        <h2>Completed work sessions</h2>
        <Table
          heads={["Task", "Started", "Minutes"]}
          rows={d.work
            .filter((w) => w.ended)
            .map((w) => [
              d.tasks.find((t) => t.id === w.taskId)?.title ||
                "Previous assignment",
              stamp(w.createdAt),
              w.minutes,
            ])}
        />
      </section>
    </>
  );
}
function Personal({ page }: { page: string }) {
  const [uploading, setUploading] = useState(false);
  const { d, save, open, go, person, can, reload, toast } = usePortal(),
    m = d.me;
  if (page === "profile")
    return (
      <section>
        <Avatar p={m} />
        <h2>{m.name}</h2>
        <p>
          {m.employeeId} · {m.designation} · {nice(m.role)} ·{" "}
          {m.active ? "Active" : "Inactive"}
        </p>
        <p>
          {m.email} · {m.phone} · Joined {date(m.joined)}
        </p>
        <p>
          {d.teams
            .filter((t) => onTeam(t, m.id))
            .map((t) => t.name)
            .join(", ")}
        </p>
        <div className="actions">
          <button className="outline" onClick={() => open("profile")}>
            Preferences
          </button>
          <button className="outline" onClick={() => open("password")}>
            Change password
          </button>
          <label className="outline">
            {uploading ? "Compressing…" : "Upload photo"}
            <input
              disabled={uploading}
              hidden
              type="file"
              accept="image/jpeg,image/png"
              onChange={async (e) => {
                if (!e.target.files?.[0]) return;
                const f = new FormData();
                f.append("photo", "true");
                f.append("file", e.target.files[0]);
                e.target.value = "";
                if ((f.get("file") as File).size > 12 * 1024 * 1024)
                  return toast("Choose a photo up to 12 MB.");
                setUploading(true);
                try {
                  const result = await api<{ size: number }>("/files", f);
                  toast(
                    "Photo saved · WebP · " +
                      Math.ceil(result.size / 1000) +
                      " KB",
                  );
                  reload();
                } catch (e) {
                  toast((e as Error).message);
                } finally {
                  setUploading(false);
                }
              }}
            />
          </label>
        </div>
        <p>
          JPG or PNG up to 12 MB · Automatically saved as WebP, 50 KB or less.
        </p>
        {!can("admin") && (
          <div className="actions">
            {["tasks", "schedule", "performance", "certificates"].map((p) => (
              <button key={p} className="link" onClick={() => go(p)}>
                {nice(p)}
              </button>
            ))}
          </div>
        )}
      </section>
    );
  if (page === "supervision")
    return (
      <section>
        <h2>Portal presence</h2>
        <p>Portal events only. Idle after 10 minutes without interaction.</p>
        <Table
          heads={[
            "Member",
            "Team",
            "Status",
            "Workspace",
            "Last activity",
            "Progress",
          ]}
          rows={d.presence.map((p) => {
            const t = d.tasks.find((t) => t.id === p.taskId);
            return [
              person(p.userId),
              d.teams
                .filter((t) => onTeam(t, p.userId))
                .map((t) => t.name)
                .join(", "),
              <Badge value={p.status} />,
              t ? (
                <button
                  className="link"
                  onClick={() => open("taskDetail", t.id)}
                >
                  {t.title}
                </button>
              ) : (
                "—"
              ),
              stamp(p.last),
              t ? <Progress n={t.progress} /> : "—",
            ];
          })}
        />
      </section>
    );
  if (page === "performance")
    return (
      <>
        <section>
          <Table
            heads={["Member", "Grade", "Credits", "Completed", "In review"]}
            rows={d.performance.map((p) => [
              person(p.userId),
              <Badge value={p.grade} />,
              p.points,
              ...["Completed", "Under Review"].map(
                (s) =>
                  d.tasks.filter(
                    (t) => t.assigneeId === p.userId && t.status === s,
                  ).length,
              ),
            ])}
          />
        </section>
        <section>
          <h2>Credit history</h2>
          <Table
            heads={["Member", "Contribution", "Points", "Date"]}
            rows={d.credits.map((c) => [
              person(c.employeeId),
              c.reason,
              c.points,
              date(c.createdAt),
            ])}
          />
        </section>
        <section>
          <h2>Reviews</h2>
          <Table
            heads={["Member", "Outcome", "Feedback", "Date"]}
            rows={d.reviews.map((r) => [
              person(r.employeeId),
              r.grade + (r.eligible ? " · Certificate eligible" : ""),
              r.reason,
              date(r.createdAt),
            ])}
          />
        </section>
      </>
    );
  if (page === "certificates")
    return (
      <section>
        <Table
          heads={["ID", "Member", "Award", "Issued", "Status", ""]}
          rows={d.certificates.map((c) => [
            "KR-" + c.id,
            person(c.employeeId),
            c.award,
            date(c.createdAt),
            c.revoked ? "Revoked" : "Issued",
            <button className="link" onClick={() => open("print", c.id)}>
              Details
            </button>,
          ])}
        />
      </section>
    );
  return (
    <section>
      <header>
        <h2>Inbox</h2>
        <button
          className="link"
          onClick={() =>
            save("/notifications/all/read", { seen: true }, "PATCH").catch(
              () => {},
            )
          }
        >
          Mark all read
        </button>
      </header>
      {d.notifications.map((n) => (
        <div className="feed" key={n.id}>
          <span>
            {!n.seen && <i className="dot" />} {n.title}
            <small>
              {n.message} · {stamp(n.createdAt)}
            </small>
          </span>
          {n.taskId && d.tasks.some((t) => t.id === n.taskId) && (
            <button
              className="link"
              onClick={() => open("taskDetail", n.taskId!)}
            >
              View
            </button>
          )}
          <button
            className="outline"
            onClick={() =>
              save(
                "/notifications/" + n.id + "/read",
                { seen: !n.seen },
                "PATCH",
              ).catch(() => {})
            }
          >
            {n.seen ? "Unread" : "Read"}
          </button>
        </div>
      ))}
      {!d.notifications.length && <Empty text="Your inbox is clear" />}
    </section>
  );
}
function Contributions() {
  const { d, person } = usePortal();
  const rows = d.contributions || [];
  const timeline = d.commitTimeline || [];
  if (!rows.length && !timeline.length) return null;
  const maxTotal = Math.max(1, ...rows.map((r) => r.total));
  const maxDay = Math.max(1, ...timeline.map((t) => t.total));
  return (
    <div className="duo">
      <section>
        <header>
          <h2>Employee commits &amp; contributions</h2>
          <small>GitHub Commits · PRs · Versions · Submissions</small>
        </header>
        <div className="contrib-list">
          {rows.slice(0, 8).map((r) => {
            const gitTotal = r.gitCommits + r.gitPrs;
            return (
              <div key={r.userId} className="contrib-row">
                <div className="contrib-head">
                  <span>{person(r.userId)}</span>
                  <small>
                    {r.gitCommits} git commits · {r.gitPrs} PRs · {r.commits}{" "}
                    versions · {r.submissions} subs
                  </small>
                </div>
                <div
                  className="contrib-bar-track"
                  title={`${r.total} total contributions (${gitTotal} GitHub)`}
                >
                  <span
                    className="contrib-bar-commits"
                    style={{
                      width: `${((r.gitCommits + r.commits) / maxTotal) * 100}%`,
                    }}
                  />
                  <span
                    className="contrib-bar-subs"
                    style={{
                      width: `${((r.gitPrs + r.submissions) / maxTotal) * 100}%`,
                    }}
                  />
                  <span
                    className="contrib-bar-events"
                    style={{ width: `${(r.events / maxTotal) * 100}%` }}
                  />
                </div>
              </div>
            );
          })}
          {!rows.length && <Empty text="No contributions recorded yet" />}
        </div>
        <div className="contrib-legend">
          <span>
            <i style={{ background: "var(--accent)" }} /> Git &amp; Doc Commits
          </span>
          <span>
            <i style={{ background: "var(--good)" }} /> PRs &amp; Submissions
          </span>
          <span>
            <i style={{ background: "#8a7ff0" }} /> Activity
          </span>
        </div>
      </section>
      <section>
        <header>
          <h2>14-day commit &amp; PR activity</h2>
          <small>
            {timeline.reduce((sum, x) => sum + x.total, 0)} total in 14d
          </small>
        </header>
        <div className="timeline-bars">
          {timeline.map((item) => (
            <div
              key={item.day}
              className="timeline-col"
              title={`${item.day}: ${item.gitCommits} git commits, ${item.gitPrs} PRs, ${item.commits} versions, ${item.submissions} submissions`}
            >
              <div
                className="timeline-bar"
                style={{
                  height: item.total
                    ? `${Math.max(10, Math.round((item.total / maxDay) * 100))}%`
                    : "4px",
                  opacity: item.total ? 1 : 0.25,
                }}
              />
              <span className="timeline-label">{item.day.slice(8)}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
function GitHubRepos() {
  const { d, reload, toast } = usePortal();
  const isLeader = d.me.role === "TEAM_LEADER";
  const myTeams = d.teams.filter((t) => t.leaderId === d.me.id);
  const repos = d.githubRepos || [];
  const events = d.gitEvents || [];
  const [repoUrl, setRepoUrl] = useState("");
  const [branch, setBranch] = useState("main");
  const [teamId, setTeamId] = useState<number>(myTeams[0]?.id ?? 0);
  const [busy, setBusy] = useState(false);

  if (!isLeader && !repos.length) return null;

  async function addRepo(e: React.FormEvent) {
    e.preventDefault();
    if (!repoUrl.trim() || !teamId || busy) return;
    setBusy(true);
    try {
      const res = await api<{ sync?: { commitsSynced: number; pullsSynced: number; error?: string } }>("/github/repos", {
        teamId,
        repoUrl: repoUrl.trim(),
        branch: branch.trim() || "main",
      });
      setRepoUrl("");
      toast(
        res.sync?.error
          ? `Repo linked (sync note: ${res.sync.error})`
          : `Repo linked · ${res.sync?.commitsSynced ?? 0} commits, ${res.sync?.pullsSynced ?? 0} PRs synced`,
      );
      reload();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function syncRepo(id: number) {
    setBusy(true);
    try {
      const res = await api<{ commitsSynced: number; pullsSynced: number }>(
        `/github/repos/${id}/sync`,
        {},
      );
      toast(`Synced ${res.commitsSynced} commits & ${res.pullsSynced} PRs`);
      reload();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeRepo(id: number) {
    if (!confirm("Remove this GitHub repository from tracking?")) return;
    setBusy(true);
    try {
      await api(`/github/repos/${id}`, undefined, "DELETE");
      toast("Repository removed");
      reload();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="duo">
      <section>
        <header>
          <h2>Tracked GitHub repositories</h2>
          <small>{repos.length} linked</small>
        </header>
        {isLeader && myTeams.length > 0 && (
          <form className="filters" onSubmit={addRepo} style={{ marginBottom: 12 }}>
            {myTeams.length > 1 && (
              <select
                value={teamId}
                onChange={(e) => setTeamId(Number(e.target.value))}
              >
                {myTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            <input
              placeholder="https://github.com/owner/repo"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              disabled={busy}
            />
            <input
              placeholder="Branch"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              style={{ maxWidth: 110 }}
              disabled={busy}
            />
            <button className="primary" type="submit" disabled={busy || !repoUrl.trim()}>
              Track repo
            </button>
          </form>
        )}
        {repos.map((r) => (
          <div key={r.id} className="feed">
            <span>
              <strong>
                {r.owner}/{r.repo}
              </strong>
              <small>
                Branch: {r.branch} ·{" "}
                {r.lastSyncedAt ? `Synced ${stamp(r.lastSyncedAt)}` : "Not synced yet"}
              </small>
            </span>
            <div className="actions">
              <button
                className="outline"
                disabled={busy}
                onClick={() => void syncRepo(r.id)}
              >
                Sync
              </button>
              {isLeader && myTeams.some((t) => t.id === r.teamId) && (
                <button
                  className="outline"
                  disabled={busy}
                  onClick={() => void removeRepo(r.id)}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        ))}
        {!repos.length && <Empty text="No GitHub repositories linked yet" />}
      </section>
      <section>
        <header>
          <h2>Recent GitHub commits &amp; PRs</h2>
          <small>{events.length} events</small>
        </header>
        {events.slice(0, 8).map((ev) => (
          <div key={ev.id} className="feed">
            <span>
              {ev.title}
              <small>
                {ev.authorLogin} · {ev.kind.replace("_", " ")}
                {ev.state ? ` (${ev.state})` : ""} · {stamp(ev.occurredAt)}
              </small>
            </span>
            <Badge value={ev.kind === "pull_request" ? ev.state || "PR" : ev.kind} />
          </div>
        ))}
        {!events.length && <Empty text="Sync a repository or send a webhook to see live events" />}
      </section>
    </div>
  );
}
