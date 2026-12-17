import { compressPhoto } from "./photo.js";
import { Router } from "express";
import multer from "multer";
import { queueFile, readUpload } from "./storage.js";

import { resolve, extname, basename } from "node:path";
import { db, check, taskFor, projectFor, permit } from "./db.js";
import { id } from "./admin.js";
export const files = Router();
const root = resolve(process.env.FILE_STORAGE || "uploads");
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1, fields: 4 },
});
files.post("/files", upload.single("file"), async (req, res) => {
  const a = req.actor,
    f = req.file,
    photo = req.body.photo === "true";
  check(f && f.size > 0, "Choose a file", 400);
  const taskId = req.body.taskId ? id.parse(req.body.taskId) : undefined,
    projectId = req.body.projectId ? id.parse(req.body.projectId) : undefined;
  check(
    +photo + Number(!!taskId) + Number(!!projectId) === 1,
    "Select one destination",
    400,
  );
  if (taskId) {
    const t = await taskFor(a, taskId);
    check(t.assigneeId === a.id || a.permissions.includes("review"));
  }
  if (projectId) {
    permit(a, "assign");
    await projectFor(a, projectId);
  }
  const ext = extname(f.originalname).toLowerCase(),
    sig = f.buffer.subarray(0, 16).toString("hex");
  const types: Record<string, string> = {
    ".pdf": "25504446",
    ".zip": "504b0304",
    ".docx": "504b0304",
    ".xlsx": "504b0304",
    ".jpg": "ffd8ff",
    ".jpeg": "ffd8ff",
    ".png": "89504e470d0a1a0a",
    ".step": "49534f2d3130333033",
    ".stp": "49534f2d3130333033",
    ".dwg": "4143",
  };
  check(
    types[ext] &&
      sig.startsWith(types[ext]) &&
      (!photo || [".jpg", ".jpeg", ".png"].includes(ext)),
    "Unsupported file or invalid signature",
    400,
  );
  const bytes = photo ? await compressPhoto(f.buffer) : f.buffer;
  const name = photo ? "profile.webp" : basename(f.originalname).slice(-170);
  const file = await db.$transaction(async (tx) => {
    const label =
      (photo ? "Photo" : taskId ? "Task-" + taskId : "Project-" + projectId) +
      "-User-" +
      a.id;
    const storageKey = await queueFile(tx, label, name, bytes);
    const file = await tx.file.create({
      data: {
        storageKey,
        taskId,
        projectId,
        name,
        ownerId: a.id,
        size: bytes.length,
        type: photo ? ".webp" : ext,
      },
    });
    if (photo)
      await tx.user.update({
        where: { id: a.id },
        data: { photo: "/files/" + file.id },
      });
    await tx.audit.create({
      data: {
        actorId: a.id,
        ip: a.ip,
        action: "File uploaded",
        entity: "File",
        entityId: file.id,
        security: photo,
      },
    });
    return file;
  });
  res.json({ id: file.id, size: file.size });
});
files.get("/files/:id", async (req, res) => {
  const f = await db.file.findUniqueOrThrow({
    where: { id: id.parse(req.params.id) },
  });
  if (f.taskId) await taskFor(req.actor, f.taskId);
  else if (f.projectId) await projectFor(req.actor, f.projectId);
  else {
    const { peopleWhere } = await import("./db.js");
    check(
      await db.user.findFirst({
        where: {
          ...peopleWhere(req.actor),
          id: f.ownerId,
          photo: "/files/" + f.id,
        },
      }),
    );
    res.type(
      f.type === ".webp" ? "image/webp" : f.type === ".png" ? "png" : "jpg",
    );
    if (f.storageKey.startsWith("drive:"))
      res.send(await readUpload(f.storageKey));
    else res.sendFile(f.storageKey, { root });
    return;
  }
  if (f.storageKey.startsWith("drive:"))
    res.attachment(f.name).send(await readUpload(f.storageKey));
  else res.download(f.storageKey, f.name, { root });
});
