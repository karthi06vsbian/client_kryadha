import "dotenv/config";
import { PrismaClient, type Prisma } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
const databaseHost = new URL(process.env.DATABASE_URL!).hostname.toLowerCase();
const cloudTiDB = databaseHost.endsWith(".tidbcloud.com");
export const tidb =
  cloudTiDB || (process.env.LOCAL_TIDB === "1" && databaseHost === "127.0.0.1");
export const accountIsolation = tidb ? "ReadCommitted" : "Serializable";

// TiDB lacks SERIALIZABLE. Lock one stable row before checking shared
// login identifiers and last-admin invariants in account transactions.
export async function lockAccounts(tx: Prisma.TransactionClient) {
  if (tidb) {
    const rows = await tx.$queryRaw<
      { id: number }[]
    >`SELECT id FROM roles WHERE name = 'ADMIN' FOR UPDATE`;
    if (!rows.length) throw new Error("Missing administrator role");
  }
}

function databaseConfig() {
  const raw = process.env.DATABASE_URL!;
  const url = new URL(raw);
  const ca = process.env.MYSQL_CA_PEM?.replace(/\\n/g, "\n");
  if (!ca && !cloudTiDB) {
    if (
      process.env.RAILWAY_ENVIRONMENT_ID ||
      url.hostname.endsWith(".aivencloud.com")
    )
      throw new Error("Set MYSQL_CA_PEM to the Aiven CA certificate");
    return raw.replace(/^mysql:/, "mariadb:");
  }
  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    ssl: {
      ca: cloudTiDB ? undefined : ca,
      rejectUnauthorized: true,
      servername: url.hostname,
    },
    connectionLimit: 5,
  };
}
export const db = new PrismaClient({
  adapter: new PrismaMariaDb(databaseConfig()),
});
export const roles = {
  ADMIN: ["admin", "security"],
  FOUNDER: ["global", "projects", "assign", "review", "supervise", "award"],
  CHIEF: ["assign", "review", "supervise", "award", "work"],
  TEAM_LEADER: ["assign", "review", "work"],
  WORKER: ["work"],
};
export type Role = keyof typeof roles;
export const permissionCatalog = [
  {
    code: "admin",
    resource: "user",
    action: "manage",
    description: "Manage members, teams, roles, and settings",
  },
  {
    code: "security",
    resource: "audit",
    action: "manage",
    description: "Manage security audits and credentials",
  },
  {
    code: "global",
    resource: "org",
    action: "read",
    description: "Global organization visibility",
  },
  {
    code: "projects",
    resource: "project",
    action: "manage",
    description: "Create and manage projects",
  },
  {
    code: "assign",
    resource: "task",
    action: "assign",
    description: "Assign and reassign tasks",
  },
  {
    code: "review",
    resource: "submission",
    action: "approve",
    description: "Review and approve submissions",
  },
  {
    code: "supervise",
    resource: "task",
    action: "supervise",
    description: "Supervise work and send corrections",
  },
  {
    code: "award",
    resource: "recognition",
    action: "manage",
    description: "Award credits, reviews, and certificates",
  },
  {
    code: "work",
    resource: "task",
    action: "write",
    description: "Work on assigned tasks and workspace drafts",
  },
] as const;
export const roleMetadata: Record<
  Role,
  { scopeType: "GLOBAL" | "TEAM" | "PROJECT"; rank: number }
> = {
  ADMIN: { scopeType: "GLOBAL", rank: 100 },
  FOUNDER: { scopeType: "GLOBAL", rank: 90 },
  CHIEF: { scopeType: "TEAM", rank: 60 },
  TEAM_LEADER: { scopeType: "TEAM", rank: 40 },
  WORKER: { scopeType: "TEAM", rank: 20 },
};
export const paths = {
  ADMIN: "admin",
  FOUNDER: "founder",
  CHIEF: "chief",
  TEAM_LEADER: "leader",
  WORKER: "workspace",
};
export const basic = {
  id: true,
  name: true,
  employeeId: true,
  designation: true,
  roleId: true,
  photo: true,
  active: true,
} as const;
export const profile = {
  ...basic,
  username: true,
  githubUsername: true,
  email: true,
  phone: true,
  joined: true,
  lastLogin: true,
  force: true,
  theme: true,
  alerts: true,
} as const;
export const staff = {
  ...profile,
  failed: true,
  lockedUntil: true,
  resetRequested: true,
  pendingApproval: true,
} as const;
export const visibleProject = {
  id: true,
  name: true,
  code: true,
  status: true,
  deadline: true,
  priority: true,
  start: true,
  leadId: true,
  chiefId: true,
} as const;
export type ScopedRole = {
  role: Role;
  roleId: number;
  teamId: number | null;
  projectId: number | null;
  permissions: string[];
};
export type Actor = {
  id: number;
  sid: number;
  role: Role;
  ip: string;
  permissions: string[];
  teams: number[];
  projects: number[];
  scopedRoles: ScopedRole[];
  global: boolean;
  admin: boolean;
};
declare global {
  namespace Express {
    interface Request {
      actor: Actor;
    }
  }
}
export function check(
  ok: unknown,
  message = "Access denied",
  status = 403,
): asserts ok {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export function roleScopeKey(
  teamId?: number | null,
  projectId?: number | null,
): string {
  if (teamId && projectId) return `TEAM:${teamId}:PROJECT:${projectId}`;
  if (teamId) return `TEAM:${teamId}`;
  if (projectId) return `PROJECT:${projectId}`;
  return "GLOBAL";
}
export function extractRolePermissions(role: {
  name: string;
  permissions: unknown;
  rolePermissions?: {
    isCeiling: boolean;
    isEnabled: boolean;
    permission: { code: string };
  }[];
}): string[] {
  const ceiling = (roles[role.name as Role] as string[] | undefined) ?? [];
  if (role.rolePermissions && role.rolePermissions.length > 0) {
    return role.rolePermissions
      .filter((rp) => rp.isCeiling && rp.isEnabled)
      .map((rp) => rp.permission.code)
      .filter((code) => ceiling.length === 0 || ceiling.includes(code));
  }
  const legacy = Array.isArray(role.permissions)
    ? (role.permissions as string[])
    : [];
  return legacy.filter((p) => ceiling.length === 0 || ceiling.includes(p));
}
export function hasPermission(
  a: Actor,
  p: string,
  scope?: { teamId?: number | null; projectId?: number | null },
): boolean {
  if (!scope || (!scope.teamId && !scope.projectId)) {
    return a.permissions.includes(p);
  }
  return a.scopedRoles.some((sr) => {
    if (!sr.permissions.includes(p)) return false;
    if (sr.teamId === null && sr.projectId === null) {
      if (a.global || a.admin) return true;
      if (scope.teamId && !a.teams.includes(scope.teamId)) return false;
      return true;
    }
    if (sr.teamId !== null && sr.projectId !== null) {
      return sr.teamId === scope.teamId && sr.projectId === scope.projectId;
    }
    if (sr.teamId !== null) return sr.teamId === scope.teamId;
    if (sr.projectId !== null) return sr.projectId === scope.projectId;
    return false;
  });
}
export const permit = (
  a: Actor,
  p: string,
  scope?: { teamId?: number | null; projectId?: number | null },
) => check(hasPermission(a, p, scope));
export async function context(
  uid: number,
  sid: number,
  ip = "",
): Promise<Actor> {
  const now = new Date();
  const u = await db.user.findUniqueOrThrow({
    where: { id: uid },
    include: {
      role: {
        include: {
          rolePermissions: {
            include: { permission: { select: { code: true } } },
          },
        },
      },
      userRoles: {
        include: {
          role: {
            include: {
              rolePermissions: {
                include: { permission: { select: { code: true } } },
              },
            },
          },
        },
      },
    },
  });
  check(u.active && !u.pendingApproval, "Account unavailable", 403);
  const activeUserRoles = u.userRoles.filter(
    (ur) => !ur.expiresAt || ur.expiresAt > now,
  );
  if (u.userRoles.length > 0) {
    check(activeUserRoles.length > 0, "Role assignment expired", 403);
  }
  const assignments =
    u.userRoles.length > 0
      ? activeUserRoles.map((ur) => ({
          role: ur.role,
          teamId: ur.teamId,
          projectId: ur.projectId,
        }))
      : [
          {
            role: u.role,
            teamId: null as number | null,
            projectId: null as number | null,
          },
        ];
  const scopedRoles: ScopedRole[] = assignments.map((item) => ({
    role: item.role.name as Role,
    roleId: item.role.id,
    teamId: item.teamId,
    projectId: item.projectId,
    permissions: extractRolePermissions(item.role),
  }));
  const sorted = [...assignments].sort((a, b) => {
    const rankA = a.role.rank || roleMetadata[a.role.name as Role]?.rank || 0;
    const rankB = b.role.rank || roleMetadata[b.role.name as Role]?.rank || 0;
    return rankB - rankA;
  });
  const role = sorted[0].role.name as Role;
  const permissions = [...new Set(scopedRoles.flatMap((sr) => sr.permissions))];
  const global = scopedRoles.some(
    (sr) => !sr.teamId && !sr.projectId && sr.permissions.includes("global"),
  );
  const admin = scopedRoles.some(
    (sr) => !sr.teamId && !sr.projectId && sr.permissions.includes("admin"),
  );
  const explicitTeamIds = [
    ...new Set(
      scopedRoles
        .map((sr) => sr.teamId)
        .filter((tid): tid is number => tid !== null),
    ),
  ];
  const hasGlobalRole = (r: Role) =>
    scopedRoles.some((sr) => sr.role === r && !sr.teamId && !sr.projectId);
  let teams: number[] = [];
  if (global || admin) {
    teams = (await db.team.findMany({ select: { id: true } })).map((t) => t.id);
  } else {
    const teamOr: Prisma.TeamWhereInput[] = [];
    if (explicitTeamIds.length > 0)
      teamOr.push({ id: { in: explicitTeamIds } });
    if (hasGlobalRole("CHIEF")) teamOr.push({ chiefId: uid });
    if (hasGlobalRole("TEAM_LEADER")) teamOr.push({ leaderId: uid });
    if (hasGlobalRole("WORKER")) {
      teamOr.push({ teamMember_team: { some: { userId: uid } } });
    }
    if (teamOr.length > 0) {
      teams = (
        await db.team.findMany({
          where: { status: "Active", OR: teamOr },
          select: { id: true },
        })
      ).map((t) => t.id);
    }
  }
  const projects = [
    ...new Set(
      scopedRoles
        .map((sr) => sr.projectId)
        .filter((pid): pid is number => pid !== null),
    ),
  ];
  return {
    id: uid,
    sid,
    ip,
    role,
    permissions,
    teams,
    projects,
    scopedRoles,
    global,
    admin,
  };
}
export const peopleWhere = (a: Actor): Prisma.UserWhereInput =>
  a.global || a.admin
    ? { pendingApproval: false }
    : {
        pendingApproval: false,
        OR: [
          { id: a.id },
          ...(a.teams.length > 0
            ? [
                { teamMember_user: { some: { teamId: { in: a.teams } } } },
                { team_chief: { some: { id: { in: a.teams } } } },
                { team_leader: { some: { id: { in: a.teams } } } },
                {
                  userRoles: {
                    some: {
                      teamId: { in: a.teams },
                      OR: [
                        { expiresAt: null },
                        { expiresAt: { gt: new Date() } },
                      ],
                    },
                  },
                },
              ]
            : []),
          ...(a.projects.length > 0
            ? [
                {
                  userRoles: {
                    some: {
                      projectId: { in: a.projects },
                      OR: [
                        { expiresAt: null },
                        { expiresAt: { gt: new Date() } },
                      ],
                    },
                  },
                },
              ]
            : []),
        ],
      };
export const taskWhere = (a: Actor): Prisma.TaskWhereInput => {
  if (a.global) return {};
  if (a.admin || a.role === "ADMIN") return { id: -1 };
  const or: Prisma.TaskWhereInput[] = [];
  const supervisorTeams = a.teams.filter((tid) =>
    a.scopedRoles.some(
      (sr) =>
        sr.role !== "WORKER" &&
        sr.role !== "ADMIN" &&
        (sr.teamId === tid || (!sr.teamId && !sr.projectId)),
    ),
  );
  const workerTeams = a.teams.filter(
    (tid) =>
      !supervisorTeams.includes(tid) &&
      a.scopedRoles.some(
        (sr) =>
          sr.role === "WORKER" &&
          (sr.teamId === tid || (!sr.teamId && !sr.projectId)),
      ),
  );
  if (supervisorTeams.length > 0) or.push({ teamId: { in: supervisorTeams } });
  if (workerTeams.length > 0) {
    or.push({ teamId: { in: workerTeams }, assigneeId: a.id });
  }
  const supervisorProjects = a.scopedRoles
    .filter(
      (sr) =>
        sr.projectId !== null && sr.role !== "WORKER" && sr.role !== "ADMIN",
    )
    .map((sr) => sr.projectId!);
  const workerProjects = a.scopedRoles
    .filter(
      (sr) =>
        sr.projectId !== null &&
        sr.role === "WORKER" &&
        !supervisorProjects.includes(sr.projectId),
    )
    .map((sr) => sr.projectId!);
  if (supervisorProjects.length > 0) {
    or.push({ projectId: { in: supervisorProjects } });
  }
  if (workerProjects.length > 0) {
    or.push({ projectId: { in: workerProjects }, assigneeId: a.id });
  }
  return or.length > 0 ? { OR: or } : { id: -1 };
};
export const projectWhere = (a: Actor): Prisma.ProjectWhereInput => {
  if (a.global) return {};
  if (a.admin || a.role === "ADMIN") return { id: -1 };
  const or: Prisma.ProjectWhereInput[] = [];
  if (a.teams.length > 0) {
    or.push({ projectTeam_project: { some: { teamId: { in: a.teams } } } });
  }
  if (a.projects.length > 0) or.push({ id: { in: a.projects } });
  if (a.scopedRoles.some((sr) => sr.role === "CHIEF")) {
    or.push({ chiefId: a.id });
  }
  return or.length > 0 ? { OR: or } : { id: -1 };
};
export const taskFor = (a: Actor, id: number) =>
  db.task.findFirstOrThrow({ where: { AND: [{ id }, taskWhere(a)] } });
export const projectFor = (a: Actor, id: number) =>
  db.project.findFirstOrThrow({ where: { AND: [{ id }, projectWhere(a)] } });
export const audit = (
  a: Actor,
  action: string,
  entity: string,
  entityId: number,
  security = false,
  meta?: Record<string, string | number>,
) =>
  db.audit.create({
    data: { actorId: a.id, ip: a.ip, action, entity, entityId, security, meta },
  });
export const notify = (
  userId: number,
  title: string,
  message: string,
  taskId?: number,
) => db.notification.create({ data: { userId, title, message, taskId } });
export const action = (
  a: Actor,
  action: string,
  refs: { taskId?: number; teamId?: number; projectId?: number },
  detail?: string,
) => db.activity.create({ data: { actorId: a.id, action, ...refs, detail } });
