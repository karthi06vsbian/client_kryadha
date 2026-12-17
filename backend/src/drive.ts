import { Router } from "express";
import { randomBytes } from "node:crypto";
import {
  accessToken,
  configured,
  redirect_uri,
  scope,
  mime,
  encrypt,
  google,
  token,
  client_id,
  uploadDrive,
} from "./google.js";
import { z } from "zod";
import { db, check, permit, audit } from "./db.js";
import { id } from "./admin.js";
import { rateLimit } from "express-rate-limit";

export const drive = Router();
const pending = new Map<number, { state: string; deadline: number }>();
drive.get("/drive/status", async (req, res) => {
  permit(req.actor, "admin");
  const linked = await db.companyDrive.findUnique({
    where: { id: 1 },
    select: { folderId: true },
  });
  const pendingCount = await db.driveObject.count({ where: { pending: true } });
  res.json({
    configured,
    redirect_uri,
    folderId: linked?.folderId,
    pendingCount,
  });
});
drive.post("/drive/start", async (req, res) => {
  const a = req.actor;
  permit(a, "admin");
  check(configured, "Configure Google OAuth first", 400);
  const state = randomBytes(32).toString("hex");
  for (const [sid, item] of pending)
    if (item.deadline < Date.now()) pending.delete(sid);
  pending.set(a.sid, { state, deadline: Date.now() + 600000 });
  const params = new URLSearchParams({
    client_id,
    redirect_uri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope,
    state,
  });
  res.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + params });
});
drive.post("/drive/finish", async (req, res) => {
  const a = req.actor;
  permit(a, "admin");
  const { state, code } = z
    .object({ state: z.string(), code: z.string().min(1) })
    .parse(req.body);
  const attempt = pending.get(a.sid);
  check(
    configured &&
      attempt &&
      attempt.state === state &&
      attempt.deadline > Date.now(),
    "Connection expired. Connect again.",
    403,
  );
  pending.delete(a.sid);
  const result = await token({
    code,
    redirect_uri,
    grant_type: "authorization_code",
  });
  check(
    result.refresh_token,
    "Please reconnect and grant offline access.",
    424,
  );
  const headers = {
    Authorization: "Bearer " + result.access_token,
    "Content-Type": "application/json",
  };
  const existing = await db.companyDrive.findUnique({ where: { id: 1 } });
  const folder = existing
    ? await google(
        "https://www.googleapis.com/drive/v3/files/" +
          encodeURIComponent(existing.folderId) +
          "?fields=id,trashed",
        { headers },
      )
    : await google("https://www.googleapis.com/drive/v3/files?fields=id", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: "KRYADHA R&D LABS – Employee workspaces",
          mimeType: "application/vnd.google-apps.folder",
        }),
      });
  check(
    folder.id && !folder.trashed,
    "Use the original company Drive account.",
    424,
  );
  const encryptedToken = encrypt(result.refresh_token);
  await db.companyDrive.upsert({
    where: { id: 1 },
    create: { id: 1, folderId: folder.id, encryptedToken },
    update: { encryptedToken },
  });
  await audit(a, "Connected company Drive", "CompanyDrive", 1, true);
  res.json({ ok: true });
});
export const week = 7 * 24 * 3600000;
export async function purgeSavedWords() {
  await db.savedWord.deleteMany({ where: { expiresAt: { lte: new Date() } } });
}
drive.get("/drive/files", async (req, res) => {
  const a = req.actor;
  permit(a, "work");
  const files = await db.savedWord.findMany({
    where: { ownerId: a.id, expiresAt: { gt: new Date() } },
    select: { id: true, name: true, expiresAt: true },
    orderBy: { id: "desc" },
  });
  res.json({
    connected: configured && !!(await db.companyDrive.count()),
    files,
  });
});
drive.get("/drive/files/:id", async (req, res) => {
  const a = req.actor;
  permit(a, "work");
  const file = await db.savedWord.findFirstOrThrow({
    where: {
      id: id.parse(req.params.id),
      ownerId: a.id,
      expiresAt: { gt: new Date() },
    },
  });
  res.attachment(file.name).type(mime).send(Buffer.from(file.bytes));
});
drive.post(
  "/drive/save",
  rateLimit({
    windowMs: 60000,
    limit: 10,
    keyGenerator: (req) => String(req.actor.id),
  }),
  async (req, res) => {
    const a = req.actor;
    permit(a, "work");
    const linked = await db.companyDrive.findUnique({ where: { id: 1 } });
    check(
      configured && linked,
      "Ask your admin to connect the company Drive.",
      409,
    );
    const revision = id.parse(req.body.revision);
    const doc = await db.employeeDraft.findFirst({
      where: { userId: a.id, revision },
      include: { user: { select: { employeeId: true } } },
    });
    check(
      doc && doc.content.replace(/<[^>]*>/g, "").trim(),
      "Save your latest text before exporting.",
      409,
    );
    const { default: convert } = await import("html-to-docx");
    const word = await convert(doc.content);
    const bytes = Buffer.isBuffer(word)
      ? word
      : Buffer.from(await word.arrayBuffer());
    const access_token = await accessToken(linked);
    const name =
      doc.user.employeeId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) +
      "-Workspace-" +
      new Date().toISOString().replace(/[:.]/g, "-") +
      ".docx";
    const uploaded = await uploadDrive(
      access_token,
      linked.folderId,
      name,
      bytes,
      mime,
    );
    const file = await db.savedWord.create({
      data: {
        name,
        ownerId: a.id,
        remoteId: uploaded.id,
        bytes: new Uint8Array(bytes),
        expiresAt: new Date(Date.now() + week),
      },
      select: { id: true, expiresAt: true },
    });
    await audit(a, "Saved Word file to company Drive", "SavedWord", file.id);
    res.json(file);
  },
);
