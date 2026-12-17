import { queueDraft } from "./storage.js";
import { Router } from "express";
import { z } from "zod";
import sanitize from "sanitize-html";
import { db, check, permit, audit } from "./db.js";
import { id } from "./admin.js";
import { draftChanged } from "./presence.js";

export const drafts = Router();
const input = z.object({
  revision: z.number().int().nonnegative(),
  content: z.string().max(500000),
});
function clean(html: string) {
  return sanitize(html, {
    allowedTags: [
      "p",
      "strong",
      "em",
      "u",
      "s",
      "a",
      "blockquote",
      "pre",
      "code",
      "br",
      "hr",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "ol",
      "ul",
      "li",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "sub",
      "sup",
    ],
    allowedAttributes: {
      a: ["href"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
      "*": ["style"],
    },
    allowedSchemes: ["https", "http", "mailto"],
    allowProtocolRelative: false,
    allowedStyles: { "*": { "text-align": [/^(left|center|right|justify)$/] } },
  });
}
drafts.get("/drafts/:id", async (req, res) => {
  const a = req.actor,
    userId = id.parse(req.params.id);
  if (a.admin) {
    const target = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { role: { select: { name: true } } },
    });
    check(["CHIEF", "TEAM_LEADER", "WORKER"].includes(target.role.name));
    if (req.query.open === "1")
      await audit(a, "Viewed employee workspace", "User", userId);
  } else {
    permit(a, "work");
    check(a.id === userId);
  }
  const doc = await db.employeeDraft.findUnique({ where: { userId } });
  res.json(doc ?? { content: "", revision: 0, updatedAt: null });
});
drafts.put("/drafts/:id", async (req, res) => {
  const a = req.actor,
    userId = id.parse(req.params.id);
  permit(a, "work");
  check(a.id === userId);
  const { revision, content } = input.parse(req.body);
  const html = clean(content);
  const row = await db.$transaction(async (tx) => {
    if (revision === 0)
      await tx.employeeDraft.createMany({
        data: [{ userId, content: "" }],
        skipDuplicates: true,
      });
    const result = await tx.employeeDraft.updateMany({
      where: { userId, revision },
      data: { content: html, revision: { increment: 1 } },
    });
    check(
      result.count === 1,
      "Another tab changed this document. Copy your edits before reloading.",
      409,
    );
    await queueDraft(tx, userId, revision + 1);
    return tx.employeeDraft.findUniqueOrThrow({
      where: { userId },
      select: { revision: true, updatedAt: true },
    });
  });
  draftChanged(userId);
  res.json({ ...row, bytes: Buffer.byteLength(html, "utf8") });
});
drafts.post("/drafts/:id/word", async (req, res) => {
  const a = req.actor;
  permit(a, "work");
  check(a.id === id.parse(req.params.id));
  const { default: convert } = await import("html-to-docx");
  const content = clean(z.string().max(500000).parse(req.body.content));
  const file = await convert(content || "<p></p>");
  res
    .attachment("Workspace.docx")
    .send(Buffer.isBuffer(file) ? file : Buffer.from(await file.arrayBuffer()));
});
