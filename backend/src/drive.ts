import { Router } from "express";
import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
  randomUUID,
} from "node:crypto";
import { z } from "zod";
import { db, check, permit, audit } from "./db.js";
import { id } from "./admin.js";
import { rateLimit } from "express-rate-limit";

export const drive = Router();
const client_id = process.env.GOOGLE_CLIENT_ID || "",
  client_secret = process.env.GOOGLE_CLIENT_SECRET || "",
  key = Buffer.from(process.env.DRIVE_TOKEN_KEY || "", "hex");
const configured = !!client_id && !!client_secret && key.length === 32;
const redirect_uri = process.env.FRONTEND_URL + "/admin/settings";
const scope = "https://www.googleapis.com/auth/drive.file";
const pending = new Map<number, { state: string; deadline: number }>();
const mime =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
function encrypt(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function decrypt(value: string) {
  const b = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  cipher.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([
    cipher.update(b.subarray(28)),
    cipher.final(),
  ]).toString();
}
async function google(url: string, options: RequestInit) {
  const res = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  }).catch(() => null);
  check(
    res?.ok,
    "Google Drive unavailable. Check the connection in Admin settings.",
    424,
  );
  return res.json();
}
async function token(values: Record<string, string>) {
  const response = await google("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id, client_secret, ...values }),
  });
  return z
    .object({
      access_token: z.string().min(1),
      refresh_token: z.string().optional(),
    })
    .parse(response);
}
drive.get("/drive/status", async (req, res) => {
  permit(req.actor, "admin");
  const linked = await db.companyDrive.findUnique({
    where: { id: 1 },
    select: { folderId: true },
  });
  res.json({ configured, redirect_uri, folderId: linked?.folderId });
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
    const { access_token } = await token({
      grant_type: "refresh_token",
      refresh_token: decrypt(linked.encryptedToken),
    });
    const name =
      doc.user.employeeId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) +
      "-Workspace-" +
      new Date().toISOString().replace(/[:.]/g, "-") +
      ".docx";
    const boundary = randomUUID();
    const metadata = JSON.stringify({
      name,
      parents: [linked.folderId],
      mimeType: mime,
    });
    const body = Buffer.concat([
      Buffer.from(
        "--" +
          boundary +
          "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
          metadata +
          "\r\n--" +
          boundary +
          "\r\nContent-Type: " +
          mime +
          "\r\n\r\n",
      ),
      bytes,
      Buffer.from("\r\n--" + boundary + "--\r\n"),
    ]);
    const uploaded = await google(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,md5Checksum,size",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + access_token,
          "Content-Type": "multipart/related; boundary=" + boundary,
        },
        body: new Uint8Array(body),
      },
    );
    check(
      uploaded.id &&
        Number(uploaded.size) === bytes.length &&
        uploaded.md5Checksum === createHash("md5").update(bytes).digest("hex"),
      "Could not verify the Drive copy.",
      424,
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
