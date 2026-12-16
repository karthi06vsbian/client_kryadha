import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db, staff, check, permit, audit, roles, notify } from "./db.js";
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
async function saveMember(req: Request, res: Response) {
  const a = req.actor,
    uid = req.params.id ? id.parse(req.params.id) : undefined;
  const old = uid
    ? await db.user.findUniqueOrThrow({ where: { id: uid } })
    : null;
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
      if (role.name !== "WORKER" || teamId !== undefined) {
        const target = role.name === "WORKER" ? teamId : null;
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
      }
      return u;
    },
    { isolationLevel: "Serializable" },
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
  for (const [uid, name] of [
    [data.chiefId, "CHIEF"],
    [data.leaderId, "TEAM_LEADER"],
  ] as const)
    check(
      await db.user.findFirst({
        where: { id: uid, active: true, role: { name } },
      }),
      "Select an active " + name,
      400,
    );
  const t = tid
    ? await db.team.update({ where: { id: tid }, data })
    : await db.team.create({ data });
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
    where: { id: uid, role: { name: "WORKER" } },
  });
  req.params.id = String(uid);
  req.body = { teamId };
  await saveMember(req, res);
});
admin.patch("/roles/:id", async (req, res) => {
  const role = await db.role.findUniqueOrThrow({
    where: { id: id.parse(req.params.id) },
  });
  const permissions = z.array(text).parse(req.body.permissions);
  const allowed = roles[role.name as keyof typeof roles] as string[];
  check(
    role.name !== "ADMIN" &&
      permissions.every((p) => allowed.includes(p)) &&
      (!allowed.includes("global") || permissions.includes("global")),
    "Invalid role permissions",
    400,
  );
  await db.role.update({ where: { id: role.id }, data: { permissions } });
  await audit(req.actor, "Permissions changed", "Role", role.id, true, {
    permissions: permissions.join(","),
  });
  res.json({ ok: true });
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
