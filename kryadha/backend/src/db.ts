import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
export const db = new PrismaClient({
  adapter: new PrismaMariaDb(
    process.env.DATABASE_URL!.replace(/^mysql:/, "mariadb:"),
  ),
});
export const roles = {
  ADMIN: ["admin", "security"],
  FOUNDER: ["global", "projects", "assign", "review", "supervise", "award"],
  CHIEF: ["assign", "review", "supervise", "award", "work"],
  TEAM_LEADER: ["assign", "review", "work"],
  WORKER: ["work"],
};
export type Role = keyof typeof roles;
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
export type Actor = {
  id: number;
  sid: number;
  role: Role;
  ip: string;
  permissions: string[];
  teams: number[];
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
export const permit = (a: Actor, p: string) => check(a.permissions.includes(p));
export async function context(uid: number, sid: number, ip = "") {
  const u = await db.user.findUniqueOrThrow({
    where: { id: uid },
    include: { role: true },
  });
  const role = u.role.name as Role,
    permissions = (u.role.permissions as string[]).filter((p) =>
      (roles[role] as string[]).includes(p),
    );
  const global = permissions.includes("global"),
    admin = permissions.includes("admin");
  const teams = (
    await db.team.findMany({
      where:
        global || admin
          ? {}
          : {
              status: "Active",
              ...(role === "CHIEF"
                ? { chiefId: uid }
                : role === "TEAM_LEADER"
                  ? { leaderId: uid }
                  : { teamMember_team: { some: { userId: uid } } }),
            },
      select: { id: true },
    })
  ).map((t) => t.id);
  return { id: uid, sid, ip, role, permissions, global, admin, teams };
}
export const peopleWhere = (a: Actor) =>
  a.global || a.admin
    ? {}
    : {
        OR: [
          { id: a.id },
          { teamMember_user: { some: { teamId: { in: a.teams } } } },
          { team_chief: { some: { id: { in: a.teams } } } },
          { team_leader: { some: { id: { in: a.teams } } } },
        ],
      };
export const taskWhere = (a: Actor) =>
  a.global
    ? {}
    : a.admin
      ? { id: -1 }
      : {
          teamId: { in: a.teams },
          ...(a.role === "WORKER" ? { assigneeId: a.id } : {}),
        };
export const projectWhere = (a: Actor) =>
  a.global
    ? {}
    : a.admin
      ? { id: -1 }
      : {
          OR: [
            { projectTeam_project: { some: { teamId: { in: a.teams } } } },
            ...(a.role === "CHIEF" ? [{ chiefId: a.id }] : []),
          ],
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
