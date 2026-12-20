import { syncDrive } from "./storage.js";
import { clientPortal, clientAdmin, staffMeetings } from "./clients.js";
import { drive, purgeSavedWords } from "./drive.js";
import { drafts } from "./drafts.js";
import { integrations } from "./integrations.js";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { pinoHttp } from "pino-http";
import { createServer } from "node:http";
import { ZodError } from "zod";
import { db, check, notify } from "./db.js";
import { auth, account, guard } from "./auth.js";
import { portal, publicCertificates } from "./portal.js";
import { admin } from "./admin.js";
import { work } from "./work.js";
import { files } from "./files.js";
import { ai } from "./ai.js";
import { github, githubWebhook } from "./github.js";
import { refresh, sockets } from "./presence.js";
const app = express(),
  server = createServer(app),
  origin = process.env.FRONTEND_URL;
check(
  origin &&
    (!process.env.NODE_ENV?.includes("production") ||
      origin.startsWith("https://") ||
      origin.startsWith("http://localhost:")),
  "Set FRONTEND_URL",
);
if (
  process.env.RAILWAY_ENVIRONMENT_ID ||
  process.env.RENDER === "true" ||
  process.env.NGINX_PROXY === "1"
)
  app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(
  helmet({ crossOriginResourcePolicy: { policy: "same-site" } }),
  cors({ origin, credentials: true }),
  pinoHttp({
    serializers: {
      req: (r) => ({ method: r.method, url: r.url?.split("?")[0] }),
      res: (r) => ({ status: r.statusCode }),
    },
  }),
  rateLimit({ windowMs: 60000, limit: 600 }),
  express.json({ limit: "2mb" }),
);
app.get("/health", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  await db.role.count();
  res.json({ ok: true });
});
app.use(
  "/api/github/webhook",
  express.raw({ type: "application/json", limit: "2mb" }),
  githubWebhook,
);
app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "private,no-store");
  if (req.method !== "GET") {
    check(req.headers.origin === origin, "Invalid origin");
    if (!req.path.startsWith("/auth/") && !req.path.startsWith("/drafts/"))
      res.on("finish", () => {
        if (res.statusCode < 300) refresh();
      });
  }
  next();
});
app.use("/api/auth", auth);
app.use("/api/client", clientPortal);
app.use("/api/clients", guard, clientAdmin);
app.use("/api", publicCertificates);
app.use(
  "/api",
  guard,
  staffMeetings,
  account,
  drafts,
  drive,
  portal,
  work,
  files,
  ai,
  github,
  integrations,
  admin,
);
app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});
const errors: ErrorRequestHandler = (e, req, res, next) => {
  if (res.headersSent) return next(e);
  const status =
    e instanceof ZodError
      ? 400
      : e.code === "P2025"
        ? 404
        : e.code === "P2002" || e.code === "P2034"
          ? 409
          : e.code === "LIMIT_FILE_SIZE"
            ? 413
            : e.status || 500;
  if (status >= 500) console.error("API error", e.code || e.name);
  res.status(status).json({
    error:
      e instanceof ZodError
        ? e.issues[0].path.join(".") + " " + e.issues[0].message
        : status === 404
          ? "Record unavailable"
          : status === 413
            ? "File too large"
            : status >= 500
              ? "Service error"
              : e.code
                ? "Duplicate record or update conflict"
                : e.message,
  });
};
app.use(errors);
sockets(server);
const cleanFiles = () =>
  void purgeSavedWords().catch(() =>
    console.error("Saved file cleanup failed"),
  );
async function runSync() {
  try {
    await syncDrive();
  } catch {
    console.error("Drive sync unavailable");
  } finally {
    setTimeout(runSync, 15000).unref();
  }
}
void runSync();
cleanFiles();
setInterval(cleanFiles, 30000).unref();
server.listen(
  Number(process.env.PORT || 4100),
  process.env.HOST || "127.0.0.1",
);
async function reminders() {
  const now = new Date(),
    until = new Date(+now + 86400000);
  const tasks = await db.task.findMany({
    where: { deadline: { gte: now, lte: until }, status: { not: "Completed" } },
  });
  const send = async (
    userId: number,
    title: string,
    message: string,
    dedupe: string,
    taskId?: number,
  ) =>
    db.notification.upsert({
      where: { dedupe },
      create: { userId, title, message, dedupe, taskId },
      update: {},
    });
  for (const t of tasks)
    await send(
      t.assigneeId,
      "Deadline approaching",
      t.title,
      "task-" + t.id + "-" + t.assigneeId + "-" + Number(t.deadline),
      t.id,
    );
  const local = new Date(+now + 330 * 60000),
    hm = local.toISOString().slice(11, 16);
  const rows = await db.schedule.findMany({
    where: {
      day: (local.getUTCDay() + 6) % 7,
      available: true,
      start: { lte: hm },
      end: { gt: hm },
    },
  });
  for (const r of rows)
    await send(
      r.userId,
      "Schedule reminder",
      "Available until " + r.end + " IST",
      r.id + "-" + local.toISOString().slice(0, 10),
    );
}
setInterval(
  () => void reminders().catch(() => console.error("Reminder failure")),
  60000,
).unref();
