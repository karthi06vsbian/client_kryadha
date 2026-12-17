import { Router, type Request, type Response } from "express";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import { queueFile, readUpload } from "./storage.js";
import { resolve, basename, extname } from "node:path";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { db, tidb, accountIsolation, check, permit, audit, projectWhere } from "./db.js";
import { password, cookie } from "./auth.js";
import { id, text } from "./admin.js";

export const clientPortal = Router(),
  clientAdmin = Router();
const login = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9@._+-]+$/);
const accountFields = {
  id: true,
  login: true,
  name: true,
  company: true,
  active: true,
} as const;
const sessionName = "rd_client";
const flags = {
  secure: process.env.NODE_ENV === "production",
  httpOnly: true,
  sameSite: "strict" as const,
  path: "/api/client",
};
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const sessionKey = (req: Request) =>
  hash(cookie(req.headers.cookie, sessionName));
const limiter = rateLimit({
  windowMs: 60000,
  limit: 15,
  message: { error: "Too many attempts. Please wait a minute." },
});
const dummy = bcrypt.hashSync(randomUUID(), 12);
const details = z.object({
  name: text,
  company: text,
  login,
  active: z.boolean(),
  projects: z.array(id).min(1).max(100),
});
clientAdmin.use((req, res, next) => {
  permit(req.actor, "admin");
  next();
});
clientAdmin.get("/", async (req, res) => {
  res.json(
    await db.clientAccount.findMany({
      select: {
        ...accountFields,
        access: {
          where: { enabled: true },
          select: { id: true, projectId: true },
        },
      },
      orderBy: { name: "asc" },
    }),
  );
});
clientAdmin.post("/", async (req, res) => {
  const data = details.extend({ password }).parse(req.body);
  const { password: secret, projects, ...profile } = data;
  const client = await db.clientAccount.create({
    data: {
      ...profile,
      passwordHash: await bcrypt.hash(secret, 12),
      access: {
        create: [...new Set(projects)].map((projectId) => ({ projectId })),
      },
    },
    select: accountFields,
  });
  await audit(req.actor, "Created client account", "Client", client.id, true);
  res.status(201).json(client);
});
clientAdmin.patch("/:id", async (req, res) => {
  const clientId = id.parse(req.params.id);
  const {
    password: secret,
    projects,
    ...profile
  } = details.extend({ password: password.optional() }).parse(req.body);
  const passwordHash = secret ? await bcrypt.hash(secret, 12) : undefined;
  await db.$transaction(async (tx) => {
    const before = await tx.clientAccount.findUniqueOrThrow({
      where: { id: clientId },
    });
    await tx.clientAccount.update({
      where: { id: clientId },
      data: { ...profile, passwordHash },
    });
    if (secret || !profile.active || before.login !== profile.login)
      await tx.clientSession.deleteMany({ where: { clientId } });
    await tx.clientAccess.updateMany({
      where: { clientId, projectId: { notIn: projects } },
      data: { enabled: false },
    });
    for (const projectId of new Set(projects)) {
      await tx.clientAccess.upsert({
        where: { clientId_projectId: { clientId, projectId } },
        create: { clientId, projectId },
        update: { enabled: true },
      });
    }
  });
  await audit(req.actor, "Updated client access", "Client", clientId, true);
  res.json({ ok: true });
});
clientPortal.post("/login", limiter, async (req, res) => {
  const body = z
    .object({ login, password: z.string().max(100) })
    .parse(req.body);
  const client = await db.clientAccount.findUnique({
    where: { login: body.login },
  });
  const ok = await bcrypt.compare(body.password, client?.passwordHash ?? dummy);
  check(client?.active && ok, "Invalid client ID or password", 401);
  const raw = randomBytes(32).toString("hex");
  await db.$transaction(
    async (tx) => {
      if (tidb) await tx.$queryRaw`SELECT id FROM client_accounts WHERE id = ${client.id} FOR UPDATE`;
      await tx.clientAccount.findFirstOrThrow({
        where: {
          id: client.id,
          active: true,
          passwordHash: client.passwordHash,
        },
      });
      await tx.clientSession.deleteMany({
        where: {
          OR: [{ expires: { lt: new Date() } }, { digest: sessionKey(req) }],
        },
      });
      await tx.clientSession.create({
        data: {
          digest: hash(raw),
          clientId: client.id,
          expires: new Date(Date.now() + 36000000),
        },
      });
    },
    { isolationLevel: accountIsolation },
  );
  res.cookie(sessionName, raw, flags).json({
    id: client.id,
    name: client.name,
    company: client.company,
    login: client.login,
  });
});
clientPortal.post("/logout", async (req, res) => {
  await db.clientSession.deleteMany({ where: { digest: sessionKey(req) } });
  res.clearCookie(sessionName, flags).json({ ok: true });
});
clientPortal.use(async (req, res, next) => {
  const session = await db.clientSession.findFirst({
    where: {
      digest: sessionKey(req),
      expires: { gt: new Date() },
      client: { active: true },
    },
    select: { client: { select: accountFields } },
  });
  check(session, "Sign in to the client portal", 401);
  res.locals.client = session.client;
  next();
});
clientPortal.get("/me", (req, res) => res.json(res.locals.client));
clientPortal.post("/logout-all", async (req, res) => {
  await db.clientSession.deleteMany({
    where: { clientId: res.locals.client.id },
  });
  res.clearCookie(sessionName, flags).json({ ok: true });
});
clientPortal.post("/password", limiter, async (req, res) => {
  const { currentPassword, newPassword } = z
    .object({ currentPassword: z.string().max(100), newPassword: password })
    .parse(req.body);
  const clientId = res.locals.client.id;
  const client = await db.clientAccount.findUniqueOrThrow({
    where: { id: clientId },
  });
  check(
    await bcrypt.compare(currentPassword, client.passwordHash),
    "Incorrect current password",
    400,
  );
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await db.$transaction([
    db.clientAccount.update({
      where: { id: clientId, passwordHash: client.passwordHash },
      data: { passwordHash },
    }),
    db.clientSession.deleteMany({
      where: { clientId, digest: { not: sessionKey(req) } },
    }),
  ]);
  res.json({ ok: true });
});

// All client-facing work, people, posts and files pass through the same access grant.
const member = {
  id: true,
  name: true,
  designation: true,
  active: true,
} as const;
async function workspace(clientId: number) {
  const grants = await db.clientAccess.findMany({
    where: { clientId, enabled: true },
    select: {
      id: true,
      project: {
        select: {
          id: true,
          name: true,
          code: true,
          description: true,
          start: true,
          deadline: true,
          status: true,
          task_project: {
            orderBy: { deadline: "asc" },
            select: {
              id: true,
              title: true,
              status: true,
              progress: true,
              deadline: true,
              updatedAt: true,
            },
          },
          projectTeam_project: {
            where: { team: { status: "Active" } },
            select: {
              team: {
                select: {
                  name: true,
                  chief: { select: member },
                  leader: { select: member },
                  teamMember_team: { select: { user: { select: member } } },
                },
              },
            },
          },
        },
      },
      meetings: { orderBy: { start: "desc" } },
      posts: {
        orderBy: { id: "desc" },
        take: 250,
        select: {
          id: true,
          kind: true,
          body: true,
          createdAt: true,
          fileName: true,
          fromAdmin: true,
        },
      },
    },
  });
  return grants.map(({ id: accessId, project, meetings, posts }) => {
    const { task_project: tasks, projectTeam_project: links, ...p } = project;
    const teams = links.map(({ team: t }) => ({
      name: t.name,
      members: [
        { ...t.chief, role: "Chief" },
        { ...t.leader, role: "Team leader" },
        ...t.teamMember_team.map(({ user }) => ({ ...user, role: "Worker" })),
      ]
        .filter((x) => x.active)
        .map(({ name, role, designation }) => ({ name, role, designation })),
    }));
    const progress =
      p.status === "Completed"
        ? 100
        : tasks.length
          ? Math.round(tasks.reduce((n, t) => n + t.progress, 0) / tasks.length)
          : 0;
    return {
      ...p,
      id: String(p.id),
      accessId,
      progressPercentage: progress,
      teams,
      tasks,
      meetings,
      posts,
    };
  });
}
clientPortal.get("/projects", async (req, res) =>
  res.json(await workspace(res.locals.client.id)),
);
clientAdmin.get("/:id/projects", async (req, res) =>
  res.json(await workspace(id.parse(req.params.id))),
);
const grant = (req: Request, res: Response) =>
  db.clientAccess.findFirstOrThrow({
    where: {
      id: id.parse(req.params.accessId),
      enabled: true,
      ...(res.locals.client ? { clientId: res.locals.client.id } : {}),
    },
  });
const schedule = z.object({
  title: text,
  purpose: z.string().trim().max(2000).default(""),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
});
const meetingLink = z
  .union([z.literal(""), z.url({ protocol: /^https$/ }).max(2000)])
  .default("");
// A fresh opaque room per confirmation. Never derive it from project or client information.
const conference = (input: unknown) =>
  meetingLink.parse(input) ||
  "https://meet.jit.si/Kryadha" + randomBytes(20).toString("hex");

export const staffMeetings = Router();
staffMeetings.get("/meetings", async (req, res) => {
  const actor = req.actor;
  res.json(
    await db.clientMeeting.findMany({
      where: {
        status: "CONFIRMED",
        end: { gt: new Date() },
        access: {
          enabled: true,
          client: { active: true },
          project: actor.admin ? {} : projectWhere(actor),
        },
      },
      select: {
        id: true,
        title: true,
        purpose: true,
        start: true,
        end: true,
        link: true,
        access: { select: { project: { select: { name: true } } } },
      },
      orderBy: { start: "asc" },
    }),
  );
});

const root = resolve(process.env.FILE_STORAGE || "uploads", "client");
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1, fields: 3 },
});
for (const [router, fromAdmin] of [
  [clientPortal, false],
  [clientAdmin, true],
] as const) {
  router.post("/access/:accessId/meetings", async (req, res) => {
    const access = await grant(req, res);
    const { title, purpose, start, end } = schedule.parse(req.body);
    check(
      Date.parse(start) < Date.parse(end) && Date.parse(end) > Date.now(),
      "Choose a valid upcoming time range",
      400,
    );
    const link = fromAdmin ? conference(req.body.link) : "";
    res.status(201).json(
      await db.clientMeeting.create({
        data: {
          accessId: access.id,
          title,
          purpose,
          start,
          end,
          link,
          status: fromAdmin ? "CONFIRMED" : "REQUESTED",
        },
      }),
    );
  });
  router.patch("/access/:accessId/meetings/:meetingId", async (req, res) => {
    const access = await grant(req, res);
    const status = z
      .enum(["CONFIRMED", "CANCELLED", "COMPLETED"])
      .parse(req.body.status);
    check(fromAdmin || status === "CANCELLED");
    const link =
      fromAdmin && status === "CONFIRMED"
        ? conference(req.body.link)
        : undefined;
    res.json(
      await db.clientMeeting.update({
        where: {
          id: id.parse(req.params.meetingId),
          accessId: access.id,
          status: { in: ["REQUESTED", "CONFIRMED"] },
        },
        data: { status, link },
      }),
    );
  });
  router.post(
    "/access/:accessId/posts",
    upload.single("file"),
    async (req, res) => {
      const access = await grant(req, res);
      const { kind, body } = z
        .object({
          kind: z.enum(["MESSAGE", "CLARIFICATION", "UPDATE", "DOCUMENT"]),
          body: z.string().trim().min(1).max(4000),
        })
        .parse(req.body);
      check(fromAdmin || kind !== "UPDATE");
      const file = req.file;
      check((kind === "DOCUMENT") === !!file, "Choose a document", 400);

      if (file) {
        const signatures: Record<string, string> = {
          ".pdf": "25504446",
          ".docx": "504b0304",
          ".xlsx": "504b0304",
          ".jpg": "ffd8ff",
          ".jpeg": "ffd8ff",
          ".png": "89504e470d0a1a0a",
        };
        const sig = signatures[extname(file.originalname).toLowerCase()];
        check(
          sig && file.buffer.subarray(0, 12).toString("hex").startsWith(sig),
          "Choose a PDF, DOCX, XLSX, JPG or PNG",
          400,
        );
      }
      const post = await db.$transaction(async (tx) => {
        const fileName = file ? basename(file.originalname).slice(-170) : null;
        const storageKey =
          file && fileName
            ? await queueFile(
                tx,
                "Client-" + access.id + (fromAdmin ? "-Admin" : "-Client"),
                fileName,
                file.buffer,
              )
            : null;
        return tx.clientPost.create({
          data: {
            accessId: access.id,
            fromAdmin,
            body,
            kind,
            storageKey,
            fileName,
          },
          select: { id: true },
        });
      });
      res.status(201).json(post);
    },
  );
  router.get("/access/:accessId/files/:postId", async (req, res) => {
    const access = await grant(req, res);
    const post = await db.clientPost.findFirstOrThrow({
      where: { id: id.parse(req.params.postId), accessId: access.id },
    });
    check(post.storageKey && post.fileName, "File unavailable", 404);
    if (post.storageKey.startsWith("drive:"))
      res.attachment(post.fileName).send(await readUpload(post.storageKey));
    else res.download(post.storageKey, post.fileName, { root });
  });
}
