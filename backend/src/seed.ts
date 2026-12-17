import {
  db,
  roles,
  permissionCatalog,
  roleMetadata,
  roleScopeKey,
  check,
  type Role,
} from "./db.js";
import bcrypt from "bcryptjs";
const init = process.argv.includes("--bootstrap");
check(
  process.env.NODE_ENV !== "production" || init,
  "Development seed disabled",
);
if (
  init &&
  process.argv.includes("--if-empty") &&
  (await db.user.count()) > 0
) {
  await db.$disconnect();
  console.log("Existing accounts found. Skipping bootstrap.");
  process.exit(0);
}
if (init) {
  check(process.env.BOOTSTRAP_EMAIL?.includes("@"), "Set BOOTSTRAP_EMAIL");
  check(
    Buffer.byteLength(process.env.BOOTSTRAP_PASSWORD || "") <= 72,
    "Use at most 72 password bytes",
  );
}
const secret = init
  ? process.env.BOOTSTRAP_PASSWORD
  : process.env.SEED_PASSWORD;
check(
  secret && secret.length >= 12,
  "Supply SEED_PASSWORD or BOOTSTRAP_PASSWORD",
);
const hash = await bcrypt.hash(secret, 12);
const permissionsByCode = new Map<string, number>();
for (const perm of permissionCatalog) {
  const row = await db.permission.upsert({
    where: { code: perm.code },
    create: perm,
    update: {
      resource: perm.resource,
      action: perm.action,
      description: perm.description,
    },
  });
  permissionsByCode.set(perm.code, row.id);
}
const rolesByName = new Map<Role, number>();
for (const [name, permissions] of Object.entries(roles) as [Role, string[]][]) {
  const meta = roleMetadata[name];
  const roleRow = await db.role.upsert({
    where: { name },
    create: {
      name,
      permissions,
      scopeType: meta.scopeType,
      rank: meta.rank,
      isSystem: true,
    },
    update: {
      scopeType: meta.scopeType,
      rank: meta.rank,
      isSystem: true,
    },
  });
  rolesByName.set(name, roleRow.id);
  for (const code of permissions) {
    const permissionId = permissionsByCode.get(code)!;
    await db.rolePermission.upsert({
      where: {
        roleId_permissionId: { roleId: roleRow.id, permissionId },
      },
      create: {
        roleId: roleRow.id,
        permissionId,
        isCeiling: true,
        isEnabled: true,
      },
      update: {
        isCeiling: true,
      },
    });
  }
}
check((await db.user.count()) === 0, "Seed only an empty database");
const date = (days: number) => new Date(Date.now() + 86400000 * days);
const list = [
  ["admin", "Ira Raman", "ADMIN", "Systems administrator"],
  ["founder", "Arjun Nair", "FOUNDER", "Founder"],
  ["chief", "Meera Rao", "CHIEF", "Research director"],
  ["chief2", "Ravi Dev", "CHIEF", "Engineering director"],
  ["leader", "Nila Das", "TEAM_LEADER", "Research lead"],
  ["leader2", "Asha Roy", "TEAM_LEADER", "Product lead"],
  ["leader3", "Dev Kumar", "TEAM_LEADER", "Platform lead"],
  ["worker", "Kavin Anand", "WORKER", "Research engineer"],
  ["worker2", "Tara Iyer", "WORKER", "Designer"],
  ["worker3", "Adi Raj", "WORKER", "Backend engineer"],
  ["worker4", "Maya Sen", "WORKER", "AI engineer"],
];
const users: number[] = [];
for (const [username, name, role, designation] of init
  ? list.slice(0, 1)
  : list) {
  users.push(
    (
      await db.user.create({
        data: {
          username,
          name: init ? "Portal administrator" : name,
          employeeId: "KR-" + (1001 + users.length),
          role: { connect: { name: role } },
          email: init
            ? process.env.BOOTSTRAP_EMAIL!
            : username + "@example.test",
          phone: "",
          designation,
          joined: date(-60),
          passwordHash: hash,
          force: init,
        },
      })
    ).id,
  );
}
const assignRole = (
  userId: number,
  role: Role,
  teamId?: number,
  assignedById = users[0],
) => {
  const roleId = rolesByName.get(role)!;
  const scopeKey = roleScopeKey(teamId);
  return db.userRole.upsert({
    where: { userId_roleId_scopeKey: { userId, roleId, scopeKey } },
    create: {
      userId,
      roleId,
      teamId: teamId ?? null,
      scopeKey,
      assignedById,
    },
    update: {},
  });
};
await assignRole(users[0], "ADMIN");
if (!init) {
  await assignRole(users[1], "FOUNDER");
  for (let i = 0; i < 3; i++) {
    const chiefId = users[i === 0 ? 2 : 3],
      leaderId = users[i + 4],
      worker = users[i + 7];
    const t = await db.team.create({
      data: {
        name: ["Applied AI", "Product Design", "Infrastructure"][i],
        chiefId,
        leaderId,
        description: [
          "Vision and model evaluation",
          "Interface research and design",
          "Data and cloud systems",
        ][i],
      },
    });
    await assignRole(chiefId, "CHIEF", t.id);
    await assignRole(leaderId, "TEAM_LEADER", t.id);
    for (const userId of i ? [worker] : [worker, users[10]]) {
      await db.teamMember.create({ data: { userId, teamId: t.id } });
      await assignRole(userId, "WORKER", t.id);
    }
    const p = await db.project.create({
      data: {
        name: ["Vision benchmark", "Lab console", "Telemetry pipeline"][i],
        code: "RD-0" + (i + 1),
        description: t.description,
        requirements: "Document findings and submit a reproducible handoff.",
        leadId: leaderId,
        chiefId,
        priority: "High",
        start: date(-12),
        deadline: date(12 + i),
        status: "Active",
        projectTeam_project: { create: { teamId: t.id } },
      },
    });
    for (let j = 0; j < 3; j++) {
      const title = [
        [
          "Compare inference latency",
          "Review sample labels",
          "Prepare training notes",
        ],
        ["Explore navigation", "Audit tablet layouts", "Review accessibility"],
        [
          "Implement queue adapter",
          "Map event contracts",
          "Create deployment plan",
        ],
      ][i][j];
      const assigneeId = j === 2 ? leaderId : worker,
        creatorId = chiefId,
        teamId = t.id;
      const task = await db.task.create({
        data: {
          projectId: p.id,
          title,
          description: p.description,
          requirements: p.requirements,
          teamId,
          assigneeId,
          creatorId,
          priority: j ? "Normal" : "High",
          status: j === 0 ? "In Progress" : "Assigned",
          progress: j ? 0 : 45 + i * 10,
          start: date(-3),
          deadline: date(i + j + 1),
          mode: i === 2 || j === 0 ? "CODE" : "DOCUMENT",
          assignment_task: {
            create: {
              assigneeId,
              actorId: creatorId,
              teamId,
              reason: "Initial assignment",
            },
          },
        },
      });
      await db.notification.create({
        data: {
          userId: assigneeId,
          taskId: task.id,
          title: "Task assigned",
          message: title,
        },
      });
    }
    await db.schedule.create({
      data: {
        day: i,
        userId: worker,
        available: true,
        start: "09:00",
        end: "13:00",
      },
    });
    await db.credit.create({
      data: {
        employeeId: worker,
        issuerId: chiefId,
        points: 5,
        reason: "Research onboarding",
      },
    });
  }
}
await db.$disconnect();
