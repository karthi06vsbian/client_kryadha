import type { Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { db, check } from "./db.js";
import {
  accessToken,
  google,
  uploadDrive,
  configured,
  mime,
} from "./google.js";

const digest = (data: Uint8Array) =>
  createHash("sha256").update(data).digest("hex");
export async function queueFile(
  tx: Prisma.TransactionClient,
  label: string,
  name: string,
  bytes: Buffer,
) {
  const storageKey = "drive:" + randomUUID();
  await tx.driveObject.create({
    data: {
      storageKey,
      name: label + "-" + name.slice(-125),
      bytes: new Uint8Array(bytes),
      checksum: digest(bytes),
    },
  });
  return storageKey;
}

export async function queueDraft(
  tx: Prisma.TransactionClient,
  userId: number,
  revision: number,
) {
  const storageKey = "draft:" + userId;
  const retryAt = new Date(Date.now() + 10000);
  await tx.driveObject.upsert({
    where: { storageKey },
    create: {
      storageKey,
      draftId: userId,
      revision,
      name: "Worker-" + userId + "-Workspace.docx",
      retryAt,
    },
    update: { pending: true, revision, retryAt },
  });
}

export async function readUpload(storageKey: string) {
  const file = await db.driveObject.findUniqueOrThrow({
    where: { storageKey },
  });
  if (file.bytes) return Buffer.from(file.bytes);
  const linked = await db.companyDrive.findUnique({ where: { id: 1 } });
  check(
    configured && linked && file.remoteId && !file.pending && !file.draftId,
    "Drive unavailable",
    424,
  );
  return downloadDrive(await accessToken(linked), file.remoteId, file.checksum);
}

export async function downloadDrive(
  token: string,
  remoteId: string,
  checksum: string | null,
) {
  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files/" +
      encodeURIComponent(remoteId) +
      "?alt=media",
    {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    },
  ).catch(() => null);
  check(response?.ok && response.body, "Drive download unavailable", 424);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    check(size <= 12 * 1024 * 1024, "Drive file changed", 424);
    chunks.push(Buffer.from(part));
  }
  const bytes = Buffer.concat(chunks);
  check(digest(bytes) === checksum, "Drive file changed", 424);
  return bytes;
}

// Lease one row at a time. A restart releases unfinished work after two minutes.
export async function syncDrive() {
  if (!configured) return;
  const linked = await db.companyDrive.findUnique({ where: { id: 1 } });
  if (!linked) return;
  let token: string | undefined;
  for (let i = 0; i < 10; i++) {
    const item = await db.driveObject.findFirst({
      where: { pending: true, retryAt: { lte: new Date() } },
      orderBy: { retryAt: "asc" },
      select: { storageKey: true, revision: true, retryAt: true },
    });
    if (!item) return;
    const { storageKey, revision } = item;
    const lease = new Date(Date.now() + 120000);
    const claim = await db.driveObject.updateMany({
      where: { ...item, pending: true },
      data: { retryAt: lease },
    });
    if (!claim.count) continue;
    try {
      const file = await db.driveObject.findUniqueOrThrow({
        where: { storageKey },
      });
      if (file.revision !== revision) continue;
      let bytes: Buffer | null = file.bytes && Buffer.from(file.bytes);
      if (file.draftId) {
        const doc = await db.employeeDraft.findUnique({
          where: { userId: file.draftId },
        });
        if (doc?.revision !== revision) continue;
        const { default: convert } = await import("html-to-docx");
        const word = await convert(doc.content || "<p></p>");
        bytes = Buffer.isBuffer(word)
          ? word
          : Buffer.from(await word.arrayBuffer());
      }
      check(bytes);
      token ??= await accessToken(linked);
      let remoteId = file.remoteId;
      if (!remoteId) {
        const result = await google(
          "https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive",
          {
            headers: { Authorization: "Bearer " + token },
          },
        );
        const generated = result.ids?.[0];
        check(typeof generated === "string" && /^[\w-]+$/.test(generated));
        remoteId = generated;
        const reserved = await db.driveObject.updateMany({
          where: { storageKey, remoteId: null },
          data: { remoteId },
        });
        if (!reserved.count) continue;
      }
      await uploadDrive(
        token,
        linked.folderId,
        file.name,
        bytes,
        file.draftId ? mime : "application/octet-stream",
        remoteId,
        !!file.remoteId,
      );
      await db.driveObject.updateMany({
        where: { storageKey, revision, retryAt: lease },
        data: { pending: false, bytes: null },
      });
    } catch {
      console.error("Drive sync pending retry", storageKey);
      if (!token) return;
    }
  }
}
