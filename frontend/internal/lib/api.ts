import { serviceFetch } from "../../shared/serviceFetch";
export const host = process.env.NEXT_PUBLIC_PROXY_API === "1" ? "" :
  process.env.NEXT_PUBLIC_API_ORIGIN || "http://localhost:4101";
let refreshing: Promise<Response> | undefined;
export async function api<T = unknown>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  retry = true,
  keepalive = false,
): Promise<T> {
  const file = body instanceof FormData;
  const res = await serviceFetch(
    host + "/api" + path,
    {
      credentials: "include",
      method,
      keepalive,
      headers: file ? {} : { "Content-Type": "application/json" },
      body: file ? body : body ? JSON.stringify(body) : undefined,
    },
    path === "/auth/me",
  );
  if (
    res.status === 401 &&
    retry &&
    !["/auth/login", "/auth/forgot"].includes(path)
  ) {
    const r = await (refreshing ??= serviceFetch(host + "/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    }).finally(() => {
      refreshing = undefined;
    }));
    if (r.status >= 500 || r.status === 408) throw Error("Connection lost");
    if (r.ok) return api<T>(path, body, method, false, keepalive);
    window.dispatchEvent(new Event("expired"));
  }
  if (res.ok && path.endsWith("/word")) return (await res.blob()) as T;
  const data = await res.json().catch(() => ({ error: "Request failed" }));
  if (!res.ok) throw Error(data.error || "Request failed");
  return data;
}
export type Person = {
  id: number;
  name: string;
  roleId: number;
  designation: string;
  employeeId: string;
  email?: string;
  phone?: string;
  username?: string;
  githubUsername?: string | null;
  active: boolean;
  joined?: string;
  lastLogin?: string;
  failed?: number;
  force?: boolean;
  photo?: string;
  lockedUntil?: string;
  resetRequested?: boolean;
};
export type Team = {
  id: number;
  name: string;
  chiefId: number;
  leaderId: number;
  description: string;
  status: string;
  teamMember_team: { userId: number }[];
};
type Common = {
  id: number;
  description: string;
  requirements: string;
  status: string;
  priority: string;
  start: string;
  deadline: string;
};
export type Project = Common & {
  code: string;
  name: string;
  clientRef: string;
  leadId: number;
  chiefId: number;
};
export type Task = Common & {
  title: string;
  creatorId: number;
  assigneeId: number;
  projectId: number;
  teamId: number;
  parentId?: number;
  mode: string;
  progress: number;
  rework: number;
  completedAt?: string;
};
type History = { id: number; createdAt: string };
export type Log = History & {
  actorId: number;
  action: string;
  detail?: string;
  entity?: string;
  entityId?: number;
  ip?: string;
  taskId?: number;
  projectId?: number;
  teamId?: number;
};
export type Schedule = {
  day: number;
  available: boolean;
  start: string;
  end: string;
  userId: number;
};
export type Cert = History & {
  employeeId: number;
  award: string;
  reason: string;
  verification: string;
  revoked: boolean;
  issuerId: number;
  projectId?: number;
};
export type State = {
  me: Person & {
    role: string;
    permissions: string[];
    theme: string;
    alerts: boolean;
  };
  org: string;
  members: Person[];
  roles: { id: number; name: string; permissions: string[] }[];
  limits: Record<string, string[]>;
  teams: Team[];
  links: { teamId: number; projectId: number }[];
  projects: Project[];
  tasks: Task[];
  notifications: (History & {
    seen: boolean;
    title: string;
    message: string;
    taskId?: number;
  })[];
  presence: {
    userId: number;
    status: string;
    last?: number;
    taskId?: number;
  }[];
  schedules: Schedule[];
  work: (History & { ended: string; minutes: number; taskId: number })[];
  credits: (History & { employeeId: number; reason: string; points: number })[];
  certificates: Cert[];
  performance: { userId: number; grade: string; points: number }[];
  contributions?: {
    userId: number;
    commits: number;
    submissions: number;
    approved: number;
    events: number;
    gitCommits: number;
    gitPushes: number;
    gitPrs: number;
    total: number;
  }[];
  commitTimeline?: {
    day: string;
    commits: number;
    submissions: number;
    gitCommits: number;
    gitPrs: number;
    total: number;
  }[];
  githubRepos?: {
    id: number;
    teamId: number;
    projectId?: number | null;
    owner: string;
    repo: string;
    branch: string;
    addedById: number;
    lastSyncedAt?: string | null;
  }[];
  gitEvents?: {
    id: number;
    repositoryId: number;
    kind: string;
    authorLogin: string;
    userId?: number | null;
    title: string;
    state?: string | null;
    url?: string | null;
    commitCount: number;
    occurredAt: string;
  }[];
  reviews: (History & {
    employeeId: number;
    reason: string;
    grade: string;
    eligible: boolean;
  })[];
  logs: Log[];
  activity: Log[];
  submissions: (History & {
    authorId: number;
    taskId: number;
    message: string;
    status: string;
    feedback?: string;
    versionId: number;
  })[];
  files: (History & { name: string; projectId?: number; taskId?: number })[];
};
export type Detail = Task & {
  document?: {
    content: string;
    revision: number;
    language: string;
    version_document: (History & { revision: number; reason: string })[];
  };
  corrections: (History & {
    message: string;
    status: string;
    employeeId: number;
  })[];
  comments: (History & { message: string; authorId: number })[];
  assignments: (History & {
    assigneeId: number;
    actorId: number;
    reason: string;
  })[];
  submissions: State["submissions"];
  activity: Log[];
};
export const date = (v?: string | number) =>
  v
    ? new Date(v).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
export const stamp = (v?: string | number) =>
  v
    ? new Date(v).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
export const nice = (s: string) =>
  s
    ?.toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (x) => x.toUpperCase());
export const overdue = (t: Task) =>
  t.status !== "Completed" && Date.parse(t.deadline) < Date.now();
export const progress = (tasks: Task[]) =>
  Math.round(tasks.reduce((n, t) => n + t.progress, 0) / (tasks.length || 1));
export const home: Record<string, string> = {
  ADMIN: "admin",
  FOUNDER: "founder",
  CHIEF: "chief",
  TEAM_LEADER: "leader",
  WORKER: "workspace",
};
export const onTeam = (t: Team, id: number) =>
  [t.chiefId, t.leaderId, ...t.teamMember_team.map((x) => x.userId)].includes(
    id,
  );
