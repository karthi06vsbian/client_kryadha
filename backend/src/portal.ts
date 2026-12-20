import { Router } from "express";
import { randomUUID } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  roles,
  check,
  db,
  permit,
  peopleWhere,
  projectWhere,
  taskWhere,
  projectFor,
  extractRolePermissions,
  basic,
  staff,
  profile,
  visibleProject,
  audit,
  notify,
  type Actor,
  type Role,
} from "./db.js";
import { id, text, long } from "./admin.js";
import { presence } from "./presence.js";
const verifyLimit = rateLimit({
  windowMs: 60000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many verification requests" },
});
const verificationCode = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9-]+$/);
export const publicCertificates = Router();
publicCertificates.get(
  "/certificates/verify/:code",
  verifyLimit,
  async (req, res) => {
    const code = verificationCode.parse(req.params.code);
    const cert = await db.certificate.findUniqueOrThrow({
      where: { verification: code },
      select: {
        award: true,
        verification: true,
        revoked: true,
        createdAt: true,
        employee: { select: { name: true } },
        project: { select: { name: true } },
      },
    });
    res.json({
      valid: !cert.revoked,
      revoked: cert.revoked,
      award: cert.award,
      verification: cert.verification,
      issuedAt: cert.createdAt,
      recipientName: cert.employee.name,
      projectName: cert.project?.name ?? null,
    });
  },
);
export const portal = Router();
async function snapshot(a: Actor) {
  const members = await db.user.findMany({
    where: peopleWhere(a),
    select: a.admin ? staff : a.global || a.role === "CHIEF" ? profile : basic,
    orderBy: { name: "asc" },
  });
  const userIds = members.map((u) => u.id),
    privateIds = a.permissions.includes("award") ? userIds : [a.id];
  const [
    me,
    org,
    r,
    teams,
    links,
    projects,
    tasks,
    notifications,
    schedules,
    work,
    credits,
    reviews,
    certificates,
    logs,
    activity,
    submissions,
    files,
    versions,
    githubRepos,
    gitEvents,
  ] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: a.id }, select: profile }),
    db.setting.findUnique({ where: { key: "name" } }),
    a.admin
      ? db.role.findMany({
          select: {
            id: true,
            name: true,
            permissions: true,
            rolePermissions: {
              select: {
                isCeiling: true,
                isEnabled: true,
                permission: { select: { code: true } },
              },
            },
          },
        })
      : db.role.findMany({ select: { id: true, name: true } }).then((rows) =>
          rows.map((row) => ({
            ...row,
            permissions: undefined as unknown,
            rolePermissions: [] as {
              isCeiling: boolean;
              isEnabled: boolean;
              permission: { code: string };
            }[],
          })),
        ),
    db.team.findMany({
      where: { id: { in: a.teams } },
      include: { teamMember_team: { select: { userId: true } } },
    }),
    db.projectTeam.findMany({ where: { teamId: { in: a.teams } } }),
    db.project.findMany({
      where: a.admin ? {} : projectWhere(a),
      select: a.role === "WORKER" || a.admin ? visibleProject : undefined,
      orderBy: { deadline: "asc" },
    }),
    db.task.findMany({
      where: a.admin ? {} : taskWhere(a),
      select: a.admin
        ? {
            id: true,
            teamId: true,
            title: true,
            projectId: true,
            status: true,
            progress: true,
            deadline: true,
          }
        : undefined,
      orderBy: { deadline: "asc" },
    }),
    db.notification.findMany({
      where: { userId: a.id },
      orderBy: { id: "desc" },
      take: 200,
    }),
    db.schedule.findMany({ where: { userId: { in: privateIds } } }),
    db.work.findMany({
      where: { userId: a.id },
      orderBy: { id: "desc" },
      take: 100,
    }),
    db.credit.findMany({
      where: { employeeId: { in: privateIds } },
      orderBy: { id: "desc" },
    }),
    db.review.findMany({
      where: { employeeId: { in: privateIds } },
      orderBy: { id: "desc" },
    }),
    db.certificate.findMany({
      where: a.admin ? {} : { employeeId: { in: privateIds } },
      orderBy: { id: "desc" },
    }),
    a.admin || a.global
      ? db.audit.findMany({
          where: { security: a.admin },
          take: 300,
          orderBy: { id: "desc" },
        })
      : [],
    a.admin
      ? []
      : db.activity.findMany({
          where: a.global
            ? {}
            : {
                OR: [
                  { task: taskWhere(a) },
                  ...(a.role === "WORKER"
                    ? []
                    : [{ project: projectWhere(a) }]),
                ],
              },
          orderBy: { id: "desc" },
          take: 120,
        }),
    a.admin
      ? []
      : db.submission.findMany({
          where: { task: taskWhere(a) },
          orderBy: { id: "desc" },
        }),
    a.admin
      ? []
      : db.file.findMany({
          where: { OR: [{ task: taskWhere(a) }, { project: projectWhere(a) }] },
          select: {
            id: true,
            ownerId: true,
            name: true,
            taskId: true,
            projectId: true,
            size: true,
            createdAt: true,
          },
        }),
    a.admin
      ? []
      : db.version.findMany({
          where: { document: { task: taskWhere(a) } },
          select: { authorId: true, createdAt: true },
        }),
    a.admin
      ? []
      : db.teamRepository.findMany({
          where: a.global ? {} : { teamId: { in: a.teams } },
          select: {
            id: true,
            teamId: true,
            projectId: true,
            owner: true,
            repo: true,
            branch: true,
            addedById: true,
            lastSyncedAt: true,
          },
          orderBy: { id: "desc" },
        }),
    a.admin
      ? []
      : db.gitHubEvent.findMany({
          where: {
            repository: a.global ? {} : { teamId: { in: a.teams } },
          },
          select: {
            id: true,
            repositoryId: true,
            kind: true,
            authorLogin: true,
            userId: true,
            title: true,
            state: true,
            url: true,
            commitCount: true,
            occurredAt: true,
          },
          orderBy: { occurredAt: "desc" },
          take: 250,
        }),
  ]);
  const performance = privateIds.map((userId) => {
    const c = credits.filter((x) => x.employeeId === userId),
      points = c.reduce((n, x) => n + x.points, 0);
    const contributionIds = a.role === "WORKER" ? [a.id] : userIds;
  const contributions = a.admin
    ? []
    : contributionIds
        .map((userId) => {
          const commits = versions.filter((v) => v.authorId === userId).length;
          const userSubs = submissions.filter((s) => s.authorId === userId);
          const approved = userSubs.filter(
            (s) => s.status === "Approved",
          ).length;
          const events = activity.filter((x) => x.actorId === userId).length;
          const userGit = gitEvents.filter((g) => g.userId === userId);
          const gitCommits = userGit.filter((g) => g.kind === "commit").length;
          const gitPushes = userGit
            .filter((g) => g.kind === "push")
            .reduce((n, g) => n + g.commitCount, 0);
          const gitPrs = userGit.filter(
            (g) => g.kind === "pull_request",
          ).length;
          return {
            userId,
            commits,
            submissions: userSubs.length,
            approved,
            events,
            gitCommits,
            gitPushes,
            gitPrs,
            total:
              commits + userSubs.length + events + gitCommits + gitPrs,
          };
        })
        .sort((x, y) => y.total - x.total);
  const nowDay = new Date();
  const commitTimeline = a.admin
    ? []
    : Array.from({ length: 14 }, (_, idx) => {
        const d = new Date(
          Date.UTC(
            nowDay.getUTCFullYear(),
            nowDay.getUTCMonth(),
            nowDay.getUTCDate() - (13 - idx),
          ),
        );
        const day = d.toISOString().slice(0, 10);
        const commits = versions.filter(
          (v) => v.createdAt.toISOString().slice(0, 10) === day,
        ).length;
        const subs = submissions.filter(
          (s) => s.createdAt.toISOString().slice(0, 10) === day,
        ).length;
        const gitCommits = gitEvents.filter(
          (g) =>
            g.kind === "commit" &&
            g.occurredAt.toISOString().slice(0, 10) === day,
        ).length;
        const gitPrs = gitEvents.filter(
          (g) =>
            g.kind === "pull_request" &&
            g.occurredAt.toISOString().slice(0, 10) === day,
        ).length;
        return {
          day,
          commits,
          submissions: subs,
          gitCommits,
          gitPrs,
          total: commits + subs + gitCommits + gitPrs,
        };
      });
  return {
      userId,
      points,
      grade: c.some((x) => x.extraordinary)
        ? "Extraordinary"
        : 1 + [15, 40, 80, 150].filter((n) => points >= n).length + " Star",
    };
  });
  const contributionIds = a.role === "WORKER" ? [a.id] : userIds;
  const contributions = a.admin
    ? []
    : contributionIds
        .map((userId) => {
          const commits = versions.filter((v) => v.authorId === userId).length;
          const userSubs = submissions.filter((s) => s.authorId === userId);
          const approved = userSubs.filter(
            (s) => s.status === "Approved",
          ).length;
          const events = activity.filter((x) => x.actorId === userId).length;
          const userGit = gitEvents.filter((g) => g.userId === userId);
          const gitCommits = userGit.filter((g) => g.kind === "commit").length;
          const gitPushes = userGit
            .filter((g) => g.kind === "push")
            .reduce((n, g) => n + g.commitCount, 0);
          const gitPrs = userGit.filter(
            (g) => g.kind === "pull_request",
          ).length;
          return {
            userId,
            commits,
            submissions: userSubs.length,
            approved,
            events,
            gitCommits,
            gitPushes,
            gitPrs,
            total:
              commits + userSubs.length + events + gitCommits + gitPrs,
          };
        })
        .sort((x, y) => y.total - x.total);
  const nowDay = new Date();
  const commitTimeline = a.admin
    ? []
    : Array.from({ length: 14 }, (_, idx) => {
        const d = new Date(
          Date.UTC(
            nowDay.getUTCFullYear(),
            nowDay.getUTCMonth(),
            nowDay.getUTCDate() - (13 - idx),
          ),
        );
        const day = d.toISOString().slice(0, 10);
        const commits = versions.filter(
          (v) => v.createdAt.toISOString().slice(0, 10) === day,
        ).length;
        const subs = submissions.filter(
          (s) => s.createdAt.toISOString().slice(0, 10) === day,
        ).length;
        const gitCommits = gitEvents.filter(
          (g) =>
            g.kind === "commit" &&
            g.occurredAt.toISOString().slice(0, 10) === day,
        ).length;
        const gitPrs = gitEvents.filter(
          (g) =>
            g.kind === "pull_request" &&
            g.occurredAt.toISOString().slice(0, 10) === day,
        ).length;
        return {
          day,
          commits,
          submissions: subs,
          gitCommits,
          gitPrs,
          total: commits + subs + gitCommits + gitPrs,
        };
      });
  return {
    me: { ...me, role: a.role, permissions: a.permissions },
    org: org?.value || "KRYADHA R&D LABS",
    roles: r.map((role) => ({
      id: role.id,
      name: role.name,
      ...(a.admin ? { permissions: extractRolePermissions(role) } : {}),
    })),
    limits: a.admin
      ? Object.fromEntries(
          r.map((role) => {
            const fallback =
              (roles[role.name as Role] as string[] | undefined) ?? [];
            const ceiling =
              role.rolePermissions && role.rolePermissions.length > 0
                ? role.rolePermissions
                    .filter((rp) => rp.isCeiling)
                    .map((rp) => rp.permission.code)
                    .filter(
                      (code) =>
                        fallback.length === 0 || fallback.includes(code),
                    )
                : fallback;
            return [role.name, ceiling];
          }),
        )
      : undefined,
    members,
    teams,
    links,
    projects,
    tasks,
    notifications,
    schedules,
    work,
    credits,
    reviews,
    certificates,
    logs,
    activity,
    submissions,
    files,
    performance,
    contributions,
    commitTimeline,
    githubRepos,
    gitEvents: gitEvents.slice(0, 30),
    presence: presence(
      a,
      userIds,
      tasks.map((t) => t.id),
    ),
  };
}
portal.get("/state", async (req, res) => {
  res.json(await snapshot(req.actor));
});
for (const [route, key] of Object.entries({
  users: "members",
  teams: "teams",
  projects: "projects",
  tasks: "tasks",
  notifications: "notifications",
  schedules: "schedules",
  performance: "performance",
  certificates: "certificates",
  "audit-logs": "logs",
} as const)) {
  portal.get("/" + route, async (req, res) => {
    if (key === "logs") check(req.actor.admin || req.actor.global);
    const rows = (await snapshot(req.actor))[key],
      page = id.parse(req.query.page || 1);
    res.json({
      items: rows.slice((page - 1) * 25, page * 25),
      total: rows.length,
    });
  });
  if (["members", "teams", "projects"].includes(key))
    portal.get("/" + route + "/:id", async (req, res) => {
      const row = (await snapshot(req.actor))[key].find(
        (x) => "id" in x && x.id === id.parse(req.params.id),
      );
      check(row, "Record unavailable", 404);
      res.json(row);
    });
}
portal.patch("/notifications/:id/read", async (req, res) => {
  const seen = z.boolean().parse(req.body.seen);
  await db.notification.updateMany({
    where: {
      userId: req.actor.id,
      ...(req.params.id === "all" ? {} : { id: id.parse(req.params.id) }),
    },
    data: { seen },
  });
  res.json({ ok: true });
});
portal.patch("/profile", async (req, res) => {
  const data = z
    .object({
      theme: z.enum(["light", "dark", "system"]),
      alerts: z.boolean(),
      phone: z.string().max(25),
      githubUsername: z
        .string()
        .trim()
        .max(100)
        .regex(/^[a-zA-Z0-9-]+$/)
        .nullable(),
    })
    .partial()
    .parse(req.body);
  res.json(
    await db.user.update({
      where: { id: req.actor.id },
      data,
      select: profile,
    }),
  );
});
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
portal.post("/schedules", async (req, res) => {
  const rows = z
    .array(
      z.object({
        day: z.number().int().min(0).max(6),
        available: z.boolean(),
        start: time,
        end: time,
      }),
    )
    .length(7)
    .parse(req.body);
  check(
    new Set(rows.map((r) => r.day)).size === 7 &&
      rows.every((r) => !r.available || r.start < r.end),
    "Check day and time ranges",
    400,
  );
  const userId = req.actor.id;
  await db.$transaction(
    rows.map((r) =>
      db.schedule.upsert({
        where: { userId_day: { userId, day: r.day } },
        create: { ...r, userId },
        update: r,
      }),
    ),
  );
  await audit(req.actor, "Schedule updated", "User", userId);
  res.json({ ok: true });
});
portal.post("/performance", async (req, res) => {
  const a = req.actor;
  permit(a, "award");
  const { employeeId, reason, points, extraordinary, eligible } = z
    .object({
      employeeId: id,
      reason: long.min(1),
      points: z.coerce.number().int().min(0).max(500),
      extraordinary: z.boolean(),
      eligible: z.boolean(),
    })
    .parse(req.body);
  check(
    employeeId !== a.id &&
      (await db.user.findFirst({
        where: { ...peopleWhere(a), id: employeeId, active: true },
      })),
  );
  await db.$transaction([
    db.credit.create({
      data: { employeeId, reason, points, extraordinary, issuerId: a.id },
    }),
    db.review.create({
      data: {
        employeeId,
        reason,
        eligible,
        issuerId: a.id,
        grade: extraordinary ? "Extraordinary" : "Recognition",
      },
    }),
  ]);
  await notify(employeeId, "Credit earned", reason);
  await audit(a, "Recognition awarded", "User", employeeId);
  res.json({ ok: true });
});
portal.post("/certificates", async (req, res) => {
  const a = req.actor;
  permit(a, "award");
  const data = z
    .object({
      employeeId: id,
      reason: long.min(1),
      award: text,
      projectId: id.nullish(),
    })
    .parse(req.body);
  check(
    data.employeeId !== a.id &&
      (await db.user.findFirst({
        where: { ...peopleWhere(a), id: data.employeeId, active: true },
      })),
  );
  if (data.projectId) await projectFor(a, data.projectId);
  const c = await db.certificate.create({
    data: { ...data, verification: randomUUID(), issuerId: a.id },
  });
  await notify(data.employeeId, "Certificate awarded", data.award);
  await audit(a, "Certificate issued", "Certificate", c.id);
  res.json(c);
});
portal.patch("/certificates/:id", async (req, res) => {
  permit(req.actor, "admin");
  const c = await db.certificate.update({
    where: { id: id.parse(req.params.id) },
    data: { revoked: z.boolean().parse(req.body.revoked) },
  });
  await audit(
    req.actor,
    "Certificate status changed",
    "Certificate",
    c.id,
    true,
  );
  res.json(c);
});
