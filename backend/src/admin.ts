import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  db,
  lockAccounts,
  accountIsolation,
  staff,
  check,
  permit,
  audit,
  roles,
  notify,
  roleScopeKey,
  type Role,
} from "./db.js";
import { password } from "./auth.js";
export const id = z.coerce.number().int().positive(),
  text = z.string().trim().min(1).max(170),
  long = z.string().trim().max(20000);
const ident = text.regex(/^[a-zA-Z0-9._-]+$/);
const member = z.object({
  employeeId: ident,
  username: ident,
  email: z.email().max(185),
  name: text,
  phone: z.string().max(25),
  designation: text,
  joined: z.coerce.date(),
  active: z.boolean(),
  roleId: id,
  teamId: id.nullish(),
  password: password.optional(),
});
const team = z.object({
  name: text,
  description: long,
  chiefId: id,
  leaderId: id,
  status: z.enum(["Active", "Inactive", "Archived"]),
});
export const admin = Router();
admin.use((req, res, next) => {
  permit(req.actor, "admin");
  next();
});
admin.post("/users", saveMember).patch("/users/:id", saveMember);
import type { Request, Response } from "express";
function upsertUserRole(
  tx: Pick<typeof db, "userRole">,
  {
    userId,
    roleId,
    teamId = null,
    assignedById,
  }: {
    userId: number;
    roleId: number;
    teamId?: number | null;
    assignedById: number;
  },
) {
  const scopeKey = roleScopeKey(teamId);
  return tx.userRole.upsert({
    where: { userId_roleId_scopeKey: { userId, roleId, scopeKey } },
    create: { userId, roleId, teamId, scopeKey, assignedById },
    update: { assignedById },
  });
}
async function hasOtherActiveAdmin(
  tx: Pick<typeof db, "user">,
  excludeUserId: number,
) {
  const now = new Date();
  return Boolean(
    await tx.user.findFirst({
      where: {
        id: { not: excludeUserId },
        active: true,
        pendingApproval: false,
        OR: [
          {
            userRoles: {
              some: {
                role: { name: "ADMIN" },
                teamId: null,
                projectId: null,
                OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
              },
            },
          },
          {
            userRoles: { none: {} },
            role: { name: "ADMIN" },
          },
        ],
      },
      select: { id: true },
    }),
  );
}
async function saveMember(req: Request, res: Response) {
  const a = req.actor,
    uid = req.params.id ? id.parse(req.params.id) : undefined;
  const old = uid
    ? await db.user.findUniqueOrThrow({
        where: { id: uid },
        include: {
          role: true,
          userRoles: { include: { role: { select: { name: true } } } },
        },
      })
    : null;
  check(
    !old?.pendingApproval,
    "Verify pending registrations through registrations review",
    400,
  );
  const {
    password: pw,
    teamId,
    ...data
  } = member.parse({ ...old, ...req.body });
  check(uid || pw, "A temporary password is required", 400);
  check(!old || !pw, "Use credential reset instead", 400);
  const role = await db.role.findUniqueOrThrow({ where: { id: data.roleId } });
  if (old && old.id === a.id)
    check(
      data.active && old.roleId === data.roleId,
      "Cannot disable or demote yourself",
      400,
    );
  const hash = pw ? await bcrypt.hash(pw, 12) : "";
  const saved = await db.$transaction(
    async (tx) => {
      await lockAccounts(tx);
      check(
        !(await tx.user.findFirst({
          where: {
            id: uid ? { not: uid } : undefined,
            OR: [{ username: data.employeeId }, { employeeId: data.username }],
          },
        })),
        "Login ID already used",
        409,
      );
      const now = new Date();
      const wasActiveAdmin =
        old &&
        old.active &&
        !old.pendingApproval &&
        (old.role.name === "ADMIN" ||
          old.userRoles.some(
            (ur) =>
              ur.role.name === "ADMIN" && (!ur.expiresAt || ur.expiresAt > now),
          ));
      if (wasActiveAdmin && (!data.active || role.name !== "ADMIN")) {
        check(
          await hasOtherActiveAdmin(tx, old.id),
          "Cannot disable or demote the last active administrator",
          409,
        );
      }
      const change =
        old && (old.roleId !== data.roleId || old.active !== data.active);
      if (change) {
        check(
          !(await tx.team.findFirst({
            where: {
              status: { not: "Archived" },
              OR: [{ chiefId: old.id }, { leaderId: old.id }],
            },
          })),
          "Replace this leader or chief on their teams first",
          409,
        );
        await tx.session.updateMany({
          where: { userId: old.id },
          data: { revoked: true },
        });
      }
      const u = old
        ? await tx.user.update({ where: { id: old.id }, data, select: staff })
        : await tx.user.create({
            data: { ...data, passwordHash: hash },
            select: staff,
          });
      const roleChanged = Boolean(old && old.roleId !== data.roleId);
      if (roleChanged) {
        await tx.userRole.deleteMany({ where: { userId: u.id } });
      }
      if (role.name !== "WORKER" || teamId !== undefined) {
        const target = role.name === "WORKER" ? (teamId ?? null) : null;
        if (target)
          await tx.team.findFirstOrThrow({
            where: { id: target, status: "Active" },
          });
        if (old && data.active)
          check(
            !(await tx.task.findFirst({
              where: {
                assigneeId: u.id,
                status: { not: "Completed" },
                ...(target ? { teamId: { not: target } } : {}),
              },
            })) ||
              role.name === "CHIEF" ||
              role.name === "TEAM_LEADER",
            "Reassign open tasks before transferring",
            409,
          );
        const prev = await tx.teamMember.findFirst({ where: { userId: u.id } });
        if ((prev?.teamId || null) !== target) {
          await tx.teamMember.deleteMany({ where: { userId: u.id } });
          if (target)
            await tx.teamMember.create({
              data: { teamId: target, userId: u.id },
            });
          await tx.notification.create({
            data: {
              userId: u.id,
              title: "Team updated",
              message: "Your team assignment has changed.",
            },
          });
          await tx.audit.create({
            data: {
              actorId: a.id,
              action: "Team changed",
              entity: "User",
              entityId: u.id,
              security: true,
              meta: { from: prev?.teamId || 0, to: target || 0 },
            },
          });
        }
        if (role.name === "WORKER") {
          await tx.userRole.deleteMany({
            where: { userId: u.id, roleId: role.id, projectId: null },
          });
          await upsertUserRole(tx, {
            userId: u.id,
            roleId: role.id,
            teamId: target,
            assignedById: a.id,
          });
        }
      }
      if (
        (!old || roleChanged) &&
        (role.name !== "WORKER" || teamId === undefined)
      ) {
        await upsertUserRole(tx, {
          userId: u.id,
          roleId: role.id,
          assignedById: a.id,
        });
      }
      return u;
    },
    { isolationLevel: accountIsolation },
  );
  await audit(
    a,
    old
      ? old.roleId !== saved.roleId
        ? "Role changed"
        : "Member updated"
      : "Member created",
    "User",
    saved.id,
    true,
    { role: role.name, active: String(saved.active) },
  );
  res.json(saved);
}
admin.post("/users/:id/reset-password", async (req, res) => {
  const uid = id.parse(req.params.id),
    a = req.actor;
  const mode = z
    .enum(["reset", "force", "unlock"])
    .parse(req.body.mode || "reset");
  const temp =
    mode === "reset"
      ? password.parse(
          req.body.password || randomBytes(15).toString("base64url"),
        )
      : undefined;
  await db.$transaction([
    db.user.update({
      where: { id: uid },
      data: {
        failed: 0,
        lockedUntil: null,
        ...(mode === "unlock" ? {} : { force: true, resetRequested: false }),
        ...(temp ? { passwordHash: await bcrypt.hash(temp, 12) } : {}),
      },
    }),
    db.session.updateMany({ where: { userId: uid }, data: { revoked: true } }),
  ]);
  await audit(a, "Credentials " + mode, "User", uid, true);
  res.json({ temporaryPassword: temp });
});
admin.post("/teams", saveTeam).patch("/teams/:id", saveTeam);
async function saveTeam(req: Request, res: Response) {
  const tid = req.params.id ? id.parse(req.params.id) : undefined;
  const old = tid
    ? await db.team.findUniqueOrThrow({ where: { id: tid } })
    : null;
  const data = team.parse({ ...old, ...req.body });
  const now = new Date();
  for (const [uid, name] of [
    [data.chiefId, "CHIEF"],
    [data.leaderId, "TEAM_LEADER"],
  ] as const)
    check(
      await db.user.findFirst({
        where: {
          id: uid,
          active: true,
          pendingApproval: false,
          OR: [
            { role: { name } },
            {
              userRoles: {
                some: {
                  role: { name },
                  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
                },
              },
            },
          ],
        },
      }),
      "Select an active " + name,
      400,
    );
  const [chiefRole, leaderRole] = await Promise.all([
    db.role.findUniqueOrThrow({
      where: { name: "CHIEF" },
      select: { id: true },
    }),
    db.role.findUniqueOrThrow({
      where: { name: "TEAM_LEADER" },
      select: { id: true },
    }),
  ]);
  const t = await db.$transaction(async (tx) => {
    const saved = tid
      ? await tx.team.update({ where: { id: tid }, data })
      : await tx.team.create({ data });
    const scopeKey = roleScopeKey(saved.id);
    if (old && old.chiefId !== saved.chiefId) {
      await tx.userRole.deleteMany({
        where: { userId: old.chiefId, roleId: chiefRole.id, scopeKey },
      });
    }
    if (old && old.leaderId !== saved.leaderId) {
      await tx.userRole.deleteMany({
        where: { userId: old.leaderId, roleId: leaderRole.id, scopeKey },
      });
    }
    await upsertUserRole(tx, {
      userId: saved.chiefId,
      roleId: chiefRole.id,
      teamId: saved.id,
      assignedById: req.actor.id,
    });
    await upsertUserRole(tx, {
      userId: saved.leaderId,
      roleId: leaderRole.id,
      teamId: saved.id,
      assignedById: req.actor.id,
    });
    return saved;
  });
  await audit(
    req.actor,
    old ? "Team updated" : "Team created",
    "Team",
    t.id,
    true,
  );
  await Promise.all(
    [t.chiefId, t.leaderId].map((uid) => notify(uid, "Team updated", t.name)),
  );
  res.json(t);
}
admin.post("/teams/:id/members", async (req, res) => {
  const uid = id.parse(req.body.userId),
    teamId = id.parse(req.params.id);
  await db.user.findFirstOrThrow({
    where: { id: uid, pendingApproval: false, role: { name: "WORKER" } },
  });
  req.params.id = String(uid);
  req.body = { teamId };
  await saveMember(req, res);
});
admin.patch("/roles/:id", async (req, res) => {
  const role = await db.role.findUniqueOrThrow({
    where: { id: id.parse(req.params.id) },
    include: { rolePermissions: { include: { permission: true } } },
  });
  const permissions = [...new Set(z.array(text).parse(req.body.permissions))];
  const baseAllowed = (roles[role.name as Role] as string[] | undefined) ?? [];
  const allowed =
    role.rolePermissions.length > 0
      ? role.rolePermissions
          .filter(
            (rp) =>
              rp.isCeiling &&
              (baseAllowed.length === 0 ||
                baseAllowed.includes(rp.permission.code)),
          )
          .map((rp) => rp.permission.code)
      : baseAllowed;
  check(
    role.name !== "ADMIN" &&
      permissions.every((p) => allowed.includes(p)) &&
      (!allowed.includes("global") || permissions.includes("global")),
    "Invalid role permissions",
    400,
  );
  await db.$transaction(async (tx) => {
    await tx.role.update({ where: { id: role.id }, data: { permissions } });
    if (role.rolePermissions.length > 0) {
      await Promise.all(
        role.rolePermissions.map((rp) =>
          tx.rolePermission.update({
            where: { id: rp.id },
            data: {
              isEnabled:
                rp.isCeiling && permissions.includes(rp.permission.code),
            },
          }),
        ),
      );
    } else {
      const permRows = await tx.permission.findMany({
        where: { code: { in: allowed } },
      });
      await Promise.all(
        permRows.map((p) =>
          tx.rolePermission.upsert({
            where: {
              roleId_permissionId: { roleId: role.id, permissionId: p.id },
            },
            create: {
              roleId: role.id,
              permissionId: p.id,
              isCeiling: true,
              isEnabled: permissions.includes(p.code),
            },
            update: { isEnabled: permissions.includes(p.code) },
          }),
        ),
      );
    }
    await tx.session.updateMany({
      where: {
        revoked: false,
        user: {
          OR: [
            { roleId: role.id },
            { userRoles: { some: { roleId: role.id } } },
          ],
        },
      },
      data: { revoked: true },
    });
  });
  await audit(req.actor, "Permissions changed", "Role", role.id, true, {
    permissions: permissions.join(","),
  });
  res.json({ ok: true });
});
admin.get("/registrations", async (req, res) => {
  const page = req.query.page ? id.parse(req.query.page) : 1;
  const rows = await db.user.findMany({
    where: { pendingApproval: true },
    select: staff,
    orderBy: { id: "desc" },
  });
  res.json({
    items: rows.slice((page - 1) * 25, page * 25),
    total: rows.length,
  });
});
const verificationBody = z.object({
  approved: z.boolean(),
  roleId: id.optional(),
  teamId: id.nullish(),
  reason: long.optional(),
});
admin.post("/registrations/:id/verify", async (req, res) => {
  const a = req.actor;
  const uid = id.parse(req.params.id);
  const b = verificationBody.parse(req.body);
  if (b.approved) check(b.roleId, "Role is required", 400);
  const role = b.approved
    ? await db.role.findUniqueOrThrow({ where: { id: b.roleId! } })
    : null;
  const updated = await db.$transaction(
    async (tx) => {
      await lockAccounts(tx);
      const target = await tx.user.findUniqueOrThrow({
        where: { id: uid },
        select: { id: true, pendingApproval: true },
      });
      check(target.pendingApproval, "Registration is not pending approval", 409);
      if (!b.approved) {
        const rejected = await tx.user.update({
          where: { id: uid, pendingApproval: true },
          data: { active: false, pendingApproval: false },
          select: staff,
        });
        await tx.userRole.deleteMany({ where: { userId: uid } });
        await tx.teamMember.deleteMany({ where: { userId: uid } });
        await tx.session.updateMany({
          where: { userId: uid },
          data: { revoked: true },
        });
        await tx.notification.create({
          data: {
            userId: uid,
            title: "Registration rejected",
            message:
              b.reason?.trim() || "Your registration request was declined.",
          },
        });
        return rejected;
      }
      const assignedTeamId =
        role!.name === "WORKER" ? (b.teamId ?? null) : null;
      if (assignedTeamId) {
        await tx.team.findFirstOrThrow({
          where: { id: assignedTeamId, status: "Active" },
        });
      }
      const approvedUser = await tx.user.update({
        where: { id: uid, pendingApproval: true },
        data: {
          roleId: role!.id,
          active: true,
          pendingApproval: false,
          force: false,
        },
        select: staff,
      });
      await tx.teamMember.deleteMany({ where: { userId: uid } });
      if (assignedTeamId) {
        await tx.teamMember.create({
          data: { teamId: assignedTeamId, userId: uid },
        });
      }
      await tx.userRole.deleteMany({ where: { userId: uid } });
      await upsertUserRole(tx, {
        userId: uid,
        roleId: role!.id,
        teamId: assignedTeamId,
        assignedById: a.id,
      });
      await tx.notification.create({
        data: {
          userId: uid,
          title: "Registration approved",
          message: `Your account has been verified and assigned the ${role!.name} role.`,
        },
      });
      return approvedUser;
    },
    { isolationLevel: accountIsolation },
  );
  await audit(
    a,
    b.approved ? "Registration approved" : "Registration rejected",
    "User",
    uid,
    true,
    b.approved
      ? {
          role: role!.name,
          ...(role!.name === "WORKER" && b.teamId ? { teamId: b.teamId } : {}),
        }
      : b.reason?.trim()
        ? { reason: b.reason.trim().slice(0, 170) }
        : undefined,
  );
  res.json(updated);
});
admin.post("/settings", async (req, res) => {
  const value = text.parse(req.body.name);
  await db.setting.upsert({
    where: { key: "name" },
    create: { key: "name", value },
    update: { value },
  });
  await audit(req.actor, "Organization updated", "Settings", 1, true);
  res.json({ ok: true });
});
