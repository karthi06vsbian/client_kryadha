import { Router, type RequestHandler, type Response } from "express";
import { createHash, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { db, tidb, lockAccounts, context, audit, check, paths } from "./db.js";
const env = process.env,
  A = env.JWT_ACCESS_SECRET!,
  R = env.JWT_REFRESH_SECRET!;
check(
  A?.length >= 40 && R?.length >= 40 && A !== R,
  "Set two independent JWT secrets",
);
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const prod = env.NODE_ENV === "production";
const flags = {
  secure: prod,
  httpOnly: true,
  sameSite: "strict" as const,
  path: "/",
};
export const cookie = (value = "", name = "rd_access") =>
  value
    .split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(name + "="))
    ?.slice(name.length + 1) || "";
function decode(t: string, key: string) {
  try {
    return jwt.verify(t, key, { algorithms: ["HS256"] }) as jwt.JwtPayload;
  } catch {
    throw Object.assign(Error("Session expired"), { status: 401 });
  }
}
function tokens(userId: number, sid: number, remember: boolean) {
  const payload = { userId, sid, jti: randomUUID() };
  const access = jwt.sign(payload, A, {
    expiresIn: (env.ACCESS_TOKEN_EXPIRY ||
      "15m") as jwt.SignOptions["expiresIn"],
  });
  const refresh = jwt.sign(payload, R, {
    expiresIn: (remember
      ? env.REFRESH_TOKEN_EXPIRY || "14d"
      : "10h") as jwt.SignOptions["expiresIn"],
  });
  const expires = new Date((jwt.decode(refresh) as jwt.JwtPayload).exp! * 1000);
  return {
    data: { expires, digest: digest(refresh) },
    send(res: Response) {
      res
        .cookie("rd_access", access, flags)
        .cookie("rd_refresh", refresh, {
          ...flags,
          ...(remember ? { expires } : {}),
        });
    },
  };
}
export async function session(header: string | undefined, refresh = false) {
  const raw = cookie(header, refresh ? "rd_refresh" : "rd_access");
  const { sid, userId } = decode(raw, refresh ? R : A);
  const s = await db.session.findFirst({
    where: {
      id: sid,
      userId,
      revoked: false,
      expires: { gt: new Date() },
      user: { active: true, pendingApproval: false },
      ...(refresh ? { digest: digest(raw) } : {}),
    },
    include: { user: { include: { role: true } } },
  });
  check(s, "Session expired", 401);
  return s;
}
export const guard: RequestHandler = async (req, res, next) => {
  const s = await session(req.headers.cookie);
  if (
    s.user.force &&
    !["/auth/password", "/auth/logout", "/auth/me"].includes(req.path)
  )
    return void res.status(403).json({ error: "Password change required" });
  req.actor = await context(s.userId, s.id, req.ip);
  next();
};
const limit = rateLimit({
  windowMs: 60000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts" },
});
const registerLimit = rateLimit({
  windowMs: 60000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many registration attempts" },
});
const ident = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9._-]+$/);
const login = z.string().trim().min(1).max(100);
export const password = z
  .string()
  .min(12)
  .max(72)
  .refine((v) => Buffer.byteLength(v) <= 72, "Use up to 72 bytes");
const registration = z.object({
  name: z.string().trim().min(1).max(170),
  username: ident,
  employeeId: ident.optional(),
  email: z.email().max(185),
  password,
  phone: z.string().trim().max(25).default(""),
  designation: z.string().trim().min(1).max(170).default("Applicant"),
});
const find = (v: string) =>
  db.user.findFirst({ where: { OR: [{ employeeId: v }, { username: v }] } });
export const auth = Router();
const dummy = bcrypt.hashSync(randomUUID(), 12);
auth.post("/register", registerLimit, async (req, res) => {
  const b = registration.parse(req.body);
  const employeeId =
    b.employeeId ||
    "REG-" + randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  const email = b.email.toLowerCase();
  const passwordHash = await bcrypt.hash(b.password, 12);
  const created = await db.$transaction(async (tx) => {
    await lockAccounts(tx);
    check(
      !(await tx.user.findFirst({
        where: {
          OR: [
            { username: b.username },
            { employeeId: b.username },
            { username: employeeId },
            { employeeId },
            { email },
          ],
        },
        select: { id: true },
      })),
      "Account details already registered",
      409,
    );
    const u = await tx.user.create({
      data: {
        name: b.name,
        username: b.username,
        employeeId,
        email,
        phone: b.phone,
        designation: b.designation,
        joined: new Date(),
        passwordHash,
        active: false,
        pendingApproval: true,
        force: false,
        role: { connect: { name: "WORKER" } },
      },
      select: {
        id: true,
        username: true,
        employeeId: true,
        active: true,
        pendingApproval: true,
      },
    });
    await tx.audit.create({
      data: {
        security: true,
        action: "Registration submitted",
        actorId: u.id,
        entity: "User",
        entityId: u.id,
        ip: req.ip,
        meta: { username: u.username },
      },
    });
    return u;
  }, tidb ? { isolationLevel: "ReadCommitted" } : undefined);
  res.status(201).json({
    ...created,
    message: "Registration submitted for administrator approval.",
  });
});
auth.post("/login", limit, async (req, res) => {
  const b = z
    .object({
      login,
      role: z.enum(["ADMIN", "FOUNDER", "CHIEF", "TEAM_LEADER", "WORKER"]).optional(),
      password: z.string().max(100),
      remember: z.boolean().default(false),
    })
    .parse(req.body);
  const u = await find(b.login);
  const matches = await bcrypt.compare(b.password, u?.passwordHash || dummy);
  if (
    !u ||
    !u.active ||
    u.pendingApproval ||
    !matches ||
    (u.lockedUntil && u.lockedUntil > new Date())
  ) {
    if (u) {
      if (
        u.active &&
        !u.pendingApproval &&
        (!u.lockedUntil || u.lockedUntil <= new Date())
      )
        await db.user.update({
          where: { id: u.id },
          data: {
            failed: { increment: 1 },
            ...(u.failed >= 4
              ? { lockedUntil: new Date(Date.now() + 900000) }
              : {}),
          },
        });
      await db.audit.create({
        data: {
          security: true,
          action: "Login failed",
          actorId: u.id,
          entity: "User",
          entityId: u.id,
          ip: req.ip,
        },
      });
    }
    return void res
      .status(401)
      .json({ error: "Invalid credentials or account unavailable" });
  }
  // Resolve the effective role from active assignments before issuing a session.
  const actor = await context(u.id, 0, req.ip);
  if (b.role && b.role !== actor.role)
    return void res.status(401).json({ error: "Check your role, ID and password." });
  const s = await db.session.create({
    data: {
      userId: u.id,
      digest: randomUUID(),
      expires: new Date(),
      remember: b.remember,
      lastActive: new Date(),
    },
  });
  const pair = tokens(u.id, s.id, b.remember);
  await db.$transaction([
    db.session.update({ where: { id: s.id }, data: pair.data }),
    db.user.update({
      where: {
        id: u.id,
        active: true,
        pendingApproval: false,
        passwordHash: u.passwordHash,
      },
      data: { lastLogin: new Date(), failed: 0, lockedUntil: null },
    }),
  ]);
  const a = { ...actor, sid: s.id };
  await audit(a, "Signed in", "User", u.id, true);
  pair.send(res);
  res.json({ path: "/" + paths[a.role], force: u.force });
});
auth.post("/forgot", limit, async (req, res) => {
  const u = await find(login.parse(req.body.login));
  if (u?.active && !u.pendingApproval)
    await db.user.update({
      where: { id: u.id },
      data: { resetRequested: true },
    });
  res.json({
    message:
      "If the account exists, your administrator will review the request.",
  });
});
auth.post("/refresh", async (req, res) => {
  const s = await session(req.headers.cookie, true),
    pair = tokens(s.userId, s.id, s.remember);
  const changed = await db.session.updateMany({
    where: { id: s.id, digest: s.digest, revoked: false },
    data: pair.data,
  });
  check(changed.count, "Session expired", 401);
  pair.send(res);
  res.json({ ok: true });
});
export const account = Router();
account.get("/auth/me", async (req, res) => {
  const a = req.actor,
    u = await db.user.findUniqueOrThrow({
      where: { id: a.id },
      select: { force: true, name: true },
    });
  res.json({ ...u, role: a.role, path: "/" + paths[a.role] });
});
account.post("/auth/logout", async (req, res) => {
  const a = req.actor;
  await db.session.update({ where: { id: a.sid }, data: { revoked: true } });
  await audit(a, "Signed out", "User", a.id, true);
  res
    .clearCookie("rd_access", flags)
    .clearCookie("rd_refresh", flags)
    .json({ ok: true });
});
account.post("/auth/password", limit, async (req, res) => {
  const a = req.actor,
    u = await db.user.findUniqueOrThrow({ where: { id: a.id } });
  const b = z.object({ current: z.string(), password }).parse(req.body);
  check(
    (await bcrypt.compare(b.current, u.passwordHash)) &&
      b.password !== b.current,
    "Check current password and choose a different new password",
    400,
  );
  await db.$transaction([
    db.user.update({
      where: { id: a.id, passwordHash: u.passwordHash },
      data: {
        passwordHash: await bcrypt.hash(b.password, 12),
        force: false,
        resetRequested: false,
      },
    }),
    db.session.updateMany({ where: { userId: a.id }, data: { revoked: true } }),
  ]);
  await audit(a, "Changed password", "User", a.id, true);
  res.json({ ok: true });
});
