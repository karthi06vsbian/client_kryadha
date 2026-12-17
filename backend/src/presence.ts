import { Server } from "socket.io";
import type { Server as Http } from "node:http";
import { db, context, taskFor, type Actor } from "./db.js";
import { session } from "./auth.js";
const online = new Map<
  string,
  { uid: number; sid: number; taskId: number | null; last: number }
>();
export function presence(a: Actor, ids: number[], tasks: number[]) {
  if (!a.permissions.includes("supervise")) return [];
  return ids.map((userId) => {
    const p = [...online.values()]
      .filter((x) => x.uid === userId)
      .sort((x, y) => y.last - x.last)[0];
    return {
      userId,
      status: !p
        ? "Offline"
        : Date.now() - p.last >= 600000
          ? "Idle"
          : "Active",
      last: p?.last,
      taskId: p?.taskId && tasks.includes(p.taskId) ? p.taskId : null,
    };
  });
}
let io: Server;
// Announce revisions only. Every content read rechecks the current account and permissions.
export const draftChanged = (id: number) =>
  io?.to("draft-admins").emit("draft-changed", id);
export const refresh = () => io?.emit("invalidate");
export function sockets(server: Http) {
  io = new Server(server, {
    cors: { origin: process.env.FRONTEND_URL, credentials: true },
    maxHttpBufferSize: 2000,
  });
  io.use(async (s, next) => {
    try {
      const headers = s.handshake.headers;
      // Browsers may omit Origin on same-origin GET. The custom header
      // requires a successful CORS preflight from any other browser origin.
      const sameOriginPoll =
        !headers.origin &&
        headers["x-kryadha-poll"] === "1" &&
        s.handshake.query.transport === "polling";
      if (!sameOriginPoll && headers.origin !== process.env.FRONTEND_URL)
        throw Error();
      const current = await session(s.handshake.headers.cookie);
      if (current.user.force) throw Error();
      s.data.admin = (await context(current.userId, current.id)).admin;
      s.data.uid = current.userId;
      s.data.sid = current.id;
      next();
    } catch {
      next(Error("Sign in"));
    }
  });
  io.on("connection", (s) => {
    const { uid, sid } = s.data;
    const p = { uid, sid, last: Date.now(), taskId: null as number | null };
    if (s.data.admin) void s.join("draft-admins");
    online.set(s.id, p);
    let ws = 0,
      work = 0,
      busy = false,
      last = 0;
    async function close() {
      const ended = new Date(Math.min(Date.now(), p.last + 600000));
      if (ws)
        await db.workspace.updateMany({
          where: { id: ws, ended: null },
          data: { ended },
        });
      if (work) {
        const row = await db.work.findUnique({ where: { id: work } });
        if (row)
          await db.work.updateMany({
            where: { id: work, ended: null },
            data: {
              ended,
              minutes: Math.max(
                0,
                Math.round((+ended - +row.createdAt) / 60000),
              ),
            },
          });
      }
      ws = work = 0;
      p.taskId = null;
    }
    s.on("activity", async (value: unknown) => {
      if (busy || Date.now() - last < 700) return;
      last = Date.now();
      busy = true;
      try {
        const taskId =
          typeof value === "number" && Number.isSafeInteger(value) && value > 0
            ? value
            : null;
        if (taskId !== p.taskId || Date.now() - p.last >= 600000) {
          await close();
          if (taskId) {
            const a = await context(uid, sid),
              t = await taskFor(a, taskId);
            if (t.assigneeId === uid) {
              const data = { taskId, userId: uid };
              ws = (
                await db.workspace.create({
                  data: { ...data, lastActive: new Date() },
                })
              ).id;
              work = (await db.work.create({ data })).id;
              p.taskId = taskId;
            }
          }
        }
        p.last = Date.now();
        if (ws)
          await db.workspace.update({
            where: { id: ws },
            data: { lastActive: new Date() },
          });
      } catch {
        s.disconnect();
      } finally {
        busy = false;
      }
    });
    const timer = setInterval(async () => {
      try {
        const valid = await db.session.count({
          where: {
            id: sid,
            revoked: false,
            expires: { gt: new Date() },
            user: { active: true, force: false },
          },
        });
        if (!valid) return void s.disconnect();
        if (Date.now() - p.last >= 600000 && !busy) await close();
      } catch {
        s.disconnect();
      }
    }, 30000);
    s.on("disconnect", () => {
      clearInterval(timer);
      online.delete(s.id);
      void close().catch(() => {});
    });
  });
}
