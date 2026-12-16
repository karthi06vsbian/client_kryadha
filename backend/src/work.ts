import { Router, type Request, type Response } from "express";
import { z } from "zod";
import sanitize from "sanitize-html";
import {
  db,
  check,
  taskFor,
  projectFor,
  permit,
  audit,
  notify,
  action,
  type Actor,
} from "./db.js";
import { id, text, long } from "./admin.js";
export const work = Router();
const common = {
  description: long,
  requirements: long,
  priority: z.enum(["Low", "Normal", "High", "Critical"]),
  start: z.coerce.date(),
  deadline: z.coerce.date(),
};
const project = z.object({
  ...common,
  name: text,
  code: text,
  teamIds: z.array(id).min(1),
  leadId: id,
  chiefId: id,
  clientRef: z.string().max(150).nullable(),
  status: z.enum([
    "Planning",
    "Active",
    "On Hold",
    "Review",
    "Completed",
    "Archived",
  ]),
});
const task = z.object({
  ...common,
  title: text,
  projectId: id,
  teamId: id,
  assigneeId: id,
  parentId: id.nullish(),
  mode: z.enum(["DOCUMENT", "CODE"]),
});
work.post("/projects", saveProject).patch("/projects/:id", saveProject);
async function saveProject(req: Request, res: Response) {
  const a = req.actor;
  permit(a, "projects");
  const pid = req.params.id ? id.parse(req.params.id) : undefined;
  const old = pid
    ? await db.project.findUniqueOrThrow({
        where: { id: pid },
        include: { projectTeam_project: true },
      })
    : null;
  const { teamIds, ...data } = project.parse({
    ...old,
    teamIds: old?.projectTeam_project.map((t) => t.teamId),
    ...req.body,
  });
  check(data.start <= data.deadline, "Invalid dates", 400);
  data.clientRef = data.clientRef || null;
  const teams = await db.team.findMany({
    where: { id: { in: teamIds }, status: "Active" },
  });
  check(
    teams.length === teamIds.length &&
      teams.some((t) => t.chiefId === data.chiefId) &&
      teams.some((t) => t.leaderId === data.leadId),
    "Select a chief and lead from the assigned teams",
    400,
  );
  if (pid)
    check(
      !(await db.task.findFirst({
        where: { projectId: pid, teamId: { notIn: teamIds } },
      })),
      "Cannot remove teams with tasks",
      409,
    );
  const links = { create: teamIds.map((teamId) => ({ teamId })) };
  const p = pid
    ? await db.project.update({
        where: { id: pid },
        data: { ...data, projectTeam_project: { deleteMany: {}, ...links } },
      })
    : await db.project.create({
        data: { ...data, projectTeam_project: links },
      });
  await Promise.all(
    [...new Set(teams.flatMap((t) => [t.chiefId, t.leaderId]))].map((u) =>
      notify(u, "Project assigned", p.name),
    ),
  );
  await audit(a, pid ? "Project updated" : "Project created", "Project", p.id);
  await action(a, "Project saved", { projectId: p.id }, p.name);
  res.json(p);
}
work.post("/tasks", async (req, res) => {
  const a = req.actor;
  permit(a, "assign");
  const data = task.parse(req.body);
  const { projectId, teamId, assigneeId, parentId } = data;
  const p = await projectFor(a, projectId);
  check(
    !["Archived", "Completed", "On Hold"].includes(p.status) &&
      data.start <= data.deadline &&
      data.deadline <= p.deadline,
    "Check project status and deadline",
    400,
  );
  check(
    a.teams.includes(teamId) &&
      (await db.projectTeam.findFirst({
        where: { teamId, projectId, team: { status: "Active" } },
      })),
  );
  if (parentId) {
    const parent = await taskFor(a, parentId);
    check(
      parent.projectId === projectId &&
        parent.teamId === teamId &&
        parent.status !== "Completed",
      "Invalid parent task",
      400,
    );
  }
  await assignee(a, assigneeId, teamId);
  const t = await db.task.create({
    data: {
      ...data,
      creatorId: a.id,
      assignment_task: {
        create: {
          assigneeId,
          teamId,
          actorId: a.id,
          reason: "Initial assignment",
        },
      },
    },
  });
  await notify(assigneeId, "Task assigned", t.title, t.id);
  await record(a, t.id, "Task assigned", t.title);
  res.json(t);
});
async function assignee(a: Actor, uid: number, teamId: number) {
  const t = await db.team.findUniqueOrThrow({ where: { id: teamId } });
  const u = await db.user.findFirstOrThrow({
    where: { id: uid, active: true },
    include: { role: true },
  });
  check(
    (u.role.name === "WORKER" &&
      (await db.teamMember.findFirst({ where: { teamId, userId: uid } }))) ||
      (a.global && t.chiefId === uid) ||
      (a.role !== "TEAM_LEADER" && t.leaderId === uid),
    "Choose an authorized team member",
    403,
  );
}
async function record(
  a: Actor,
  taskId: number,
  event: string,
  detail?: string,
) {
  await Promise.all([
    action(a, event, { taskId }, detail),
    audit(a, event, "Task", taskId),
  ]);
}
async function checkTarget(a: Actor, userId: number) {
  if (a.global) return;
  const target = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { role: { select: { name: true } } },
  });
  check(
    target.role.name === "WORKER" ||
      (a.role === "CHIEF" && target.role.name === "TEAM_LEADER"),
    "Only subordinate assignments can be managed",
    403,
  );
}
function editable(a: Actor, t: { assigneeId: number; status: string }) {
  permit(a, "work");
  check(
    t.assigneeId === a.id && !["Completed", "Under Review"].includes(t.status),
    "Task is read only",
    403,
  );
}
work.patch("/tasks/:id", async (req, res) => {
  const a = req.actor,
    t = await taskFor(a, id.parse(req.params.id));
  if (req.body.assigneeId) {
    permit(a, "assign");
    await checkTarget(a, t.assigneeId);
    check(!["Under Review", "Completed"].includes(t.status));
    const uid = id.parse(req.body.assigneeId);
    await assignee(a, uid, t.teamId);
    await db.task.update({
      where: { id: t.id, status: t.status },
      data: {
        assigneeId: uid,
        assignment_task: {
          create: {
            actorId: a.id,
            assigneeId: uid,
            teamId: t.teamId,
            reason: text.parse(req.body.reason),
          },
        },
      },
    });
    await notify(uid, "Task assigned", t.title, t.id);
    await record(a, t.id, "Task reassigned", req.body.reason);
  } else {
    editable(a, t);
    const data = z
      .object({
        progress: z.number().int().min(0).max(100),
        status: z.enum(["In Progress", "Blocked"]),
      })
      .parse(req.body);
    await db.task.update({
      where: { id: t.id, status: t.status, assigneeId: a.id },
      data,
    });
    await record(
      a,
      t.id,
      "Progress updated",
      data.status + " · " + data.progress + "%",
    );
    await notify(t.creatorId, "Task updated", t.title, t.id);
  }
  res.json({ ok: true });
});
work.post("/tasks/:id/comments", async (req, res) => {
  const a = req.actor,
    t = await taskFor(a, id.parse(req.params.id)),
    message = long.min(1).parse(req.body.message);
  const c = await db.comment.create({
    data: { taskId: t.id, authorId: a.id, message },
  });
  await notify(
    a.id === t.assigneeId ? t.creatorId : t.assigneeId,
    "New comment",
    t.title,
    t.id,
  );
  await record(a, t.id, "Comment added");
  res.json(c);
});
work.get("/tasks/:id", async (req, res) => {
  const a = req.actor,
    t = await taskFor(a, id.parse(req.params.id)),
    taskId = t.id;
  const [comments, submissions, assignments, corrections, document, activity] =
    await Promise.all([
      db.comment.findMany({ where: { taskId }, orderBy: { id: "asc" } }),
      db.submission.findMany({ where: { taskId }, orderBy: { id: "desc" } }),
      db.assignment.findMany({ where: { taskId } }),
      db.correction.findMany({
        where: {
          taskId,
          ...(a.permissions.includes("supervise") ? {} : { employeeId: a.id }),
        },
      }),
      db.document.findUnique({
        where: { taskId },
        include: {
          version_document: {
            select: { id: true, revision: true, reason: true, createdAt: true },
            orderBy: { revision: "desc" },
          },
        },
      }),
      db.activity.findMany({
        where: { taskId },
        orderBy: { id: "desc" },
        take: 100,
      }),
    ]);
  res.json({
    ...t,
    comments,
    submissions,
    assignments,
    corrections,
    document,
    activity,
  });
});
work.get("/tasks/:id/versions/:vid", async (req, res) => {
  const t = await taskFor(req.actor, id.parse(req.params.id));
  res.json(
    await db.version.findFirstOrThrow({
      where: { id: id.parse(req.params.vid), document: { taskId: t.id } },
    }),
  );
});
const doc = z.object({
  content: z.string().max(600000),
  language: z.enum([
    "typescript",
    "javascript",
    "python",
    "java",
    "sql",
    "html",
    "css",
    "json",
    "cpp",
    "markdown",
    "plaintext",
  ]),
  revision: z.number().int().nonnegative(),
});
work
  .put("/tasks/:id/document", save)
  .post("/tasks/:id/submit", save)
  .post("/tasks/:id/apply", save);
async function save(req: Request, res: Response) {
  const a = req.actor,
    t = await taskFor(a, id.parse(req.params.id)),
    taskId = t.id;
  editable(a, t);
  const b = doc.parse(req.body),
    submit = req.path.endsWith("/submit"),
    apply = req.path.endsWith("/apply");
  const content =
    t.mode === "CODE"
      ? b.content
      : sanitize(b.content, {
          allowedTags: [...sanitize.defaults.allowedTags, "u", "s"],
          allowedAttributes: {
            a: ["href"],
            td: ["colspan", "rowspan"],
            th: ["colspan", "rowspan"],
            "*": ["style"],
          },
          allowedStyles: {
            "*": { "text-align": [/^(left|center|right|justify)$/] },
          },
        });
  if (submit)
    check(
      content.replace(/<[^>]*>/g, "").trim() ||
        (t.mode === "CODE" && content.trim()),
      "Add work before submitting",
      400,
    );
  const reason = submit ? "Submission" : apply ? "Before correction" : "Saved";
  const result = await db.$transaction(async (tx) => {
    const current = await tx.task.findFirstOrThrow({
      where: { id: taskId, status: t.status, assigneeId: a.id },
    });
    const d = await tx.document.upsert({
      where: { taskId },
      create: { taskId, content: "", language: b.language },
      update: {},
    });
    check(
      d.revision === b.revision,
      "Another tab saved changes. Copy your work before reloading.",
      409,
    );
    const updated = await tx.document.update({
      where: { id: d.id, revision: b.revision },
      data: { content, language: b.language, revision: { increment: 1 } },
    });
    const version = await tx.version.create({
      data: {
        documentId: d.id,
        authorId: a.id,
        content,
        language: b.language,
        revision: updated.revision,
        reason,
      },
    });
    if (apply) {
      const changed = await tx.correction.updateMany({
        where: {
          id: id.parse(req.body.correctionId),
          taskId,
          employeeId: a.id,
          status: { not: "Applied" },
        },
        data: {
          status: "Applied",
          acknowledgedAt: new Date(),
          appliedAt: new Date(),
          snapshotId: version.id,
        },
      });
      check(changed.count, "Correction already applied", 409);
    }
    if (submit) {
      await tx.submission.create({
        data: {
          taskId,
          authorId: a.id,
          versionId: version.id,
          message: long.min(1).parse(req.body.message),
        },
      });
      await tx.task.update({
        where: { id: taskId, status: current.status },
        data: { status: "Under Review", progress: 100 },
      });
    } else if (t.status === "Assigned")
      await tx.task.update({
        where: { id: taskId },
        data: { status: "In Progress" },
      });
    return { revision: updated.revision };
  });
  if (submit) await notify(t.creatorId, "Work submitted", t.title, taskId);
  await record(
    a,
    taskId,
    submit
      ? "Task submitted"
      : apply
        ? "Correction applied"
        : "Workspace saved",
  );
  res.json(result);
}
work.post("/tasks/:id/review", async (req, res) => {
  const a = req.actor;
  permit(a, "review");
  const t = await taskFor(a, id.parse(req.params.id)),
    taskId = t.id;
  await checkTarget(a, t.assigneeId);
  check(t.assigneeId !== a.id && t.status === "Under Review");
  const { approved, feedback, submissionId } = z
    .object({ approved: z.boolean(), feedback: long.min(1), submissionId: id })
    .parse(req.body);
  await db.$transaction(async (tx) => {
    await tx.submission.update({
      where: { id: submissionId, taskId, status: "Pending" },
      data: {
        status: approved ? "Approved" : "Revision required",
        reviewerId: a.id,
        reviewedAt: new Date(),
        feedback,
      },
    });
    await tx.task.update({
      where: { id: taskId, status: "Under Review" },
      data: approved
        ? { status: "Completed", completedAt: new Date() }
        : {
            status: "Revision Required",
            progress: 85,
            rework: { increment: 1 },
          },
    });
    await tx.review.create({
      data: {
        issuerId: a.id,
        employeeId: t.assigneeId,
        taskId,
        grade: approved ? "Approved" : "Revise",
        reason: feedback,
      },
    });
    if (approved)
      await tx.credit.create({
        data: {
          employeeId: t.assigneeId,
          issuerId: a.id,
          taskId,
          reason: t.title,
          points: Math.max(
            1,
            8 + (Date.now() <= +t.deadline ? 2 : 0) - t.rework,
          ),
        },
      });
  });
  await notify(
    t.assigneeId,
    approved ? "Submission approved · credits earned" : "Revision requested",
    feedback,
    taskId,
  );
  await record(a, taskId, approved ? "Review approved" : "Revision requested");
  res.json({ ok: true });
});
work.post("/tasks/:id/corrections", async (req, res) => {
  const a = req.actor;
  permit(a, "supervise");
  const t = await taskFor(a, id.parse(req.params.id)),
    message = long.min(1).parse(req.body.message);
  check(t.status !== "Completed");
  const c = await db.correction.create({
    data: { taskId: t.id, senderId: a.id, employeeId: t.assigneeId, message },
  });
  await notify(t.assigneeId, "Correction received", message, t.id);
  await record(a, t.id, "Correction sent");
  res.json(c);
});
work.post("/corrections/:id/ack", async (req, res) => {
  const a = req.actor;
  const c = await db.correction.findFirstOrThrow({
    where: { id: id.parse(req.params.id), employeeId: a.id, status: "Sent" },
  });
  await taskFor(a, c.taskId);
  res.json(
    await db.correction.update({
      where: { id: c.id, status: "Sent" },
      data: { status: "Acknowledged", acknowledgedAt: new Date() },
    }),
  );
});
