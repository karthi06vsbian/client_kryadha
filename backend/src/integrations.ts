import { Router } from "express";
import { z } from "zod";
import { db, projectWhere } from "./db.js";

// Called by a trusted transport after sender authentication. Never accept a raw public webhook here.
const envelope = z.object({
  externalId: z.string().min(1).max(150),
  kind: z.enum([
    "nda.uploaded",
    "requirement.submitted",
    "message.received",
    "lobby.entered",
    "project.approved",
    "deliverable.published",
  ]),
  clientRef: z.string().trim().min(1).max(150),
  data: z.record(z.string(), z.string().max(4096)),
});
export async function enqueueClientEvent(input: unknown) {
  const { externalId, kind, clientRef, data } = envelope.parse(input);
  const project = await db.project.findUnique({
    where: { clientRef },
    select: { id: true },
  });
  return db.event.upsert({
    where: { externalId },
    create: {
      externalId,
      kind,
      payload: { clientRef, data },
      projectId: project?.id,
    },
    update: {},
  });
}
export const integrations = Router();
integrations.get("/meetings", async (req, res) => {
  const now = new Date(),
    actor = req.actor;
  res.json(
    await db.invitation.findMany({
      where: {
        userId: actor.id,
        expires: { gt: now },
        meeting: { expires: { gt: now }, project: projectWhere(actor) },
      },
      select: {
        expires: true,
        meeting: { select: { code: true, projectId: true, expires: true } },
      },
    }),
  );
});
