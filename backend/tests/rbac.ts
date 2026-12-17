import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express, { type ErrorRequestHandler } from "express";
import bcrypt from "bcryptjs";
import { ZodError } from "zod";
import {
  db,
  roles,
  permissionCatalog,
  roleMetadata,
  roleScopeKey,
  extractRolePermissions,
  hasPermission,
  permit,
  type Actor,
} from "../src/db.js";
import { auth } from "../src/auth.js";
import { admin } from "../src/admin.js";
import { publicCertificates } from "../src/portal.js";

function makeActor(overrides: Partial<Actor> = {}): Actor {
  return {
    id: 1,
    sid: 10,
    role: "ADMIN",
    ip: "127.0.0.1",
    permissions: [...roles.ADMIN],
    teams: [],
    projects: [],
    scopedRoles: [
      {
        role: "ADMIN",
        roleId: 1,
        teamId: null,
        projectId: null,
        permissions: [...roles.ADMIN],
      },
    ],
    global: false,
    admin: true,
    ...overrides,
  };
}

function stubDb(patches: Record<string, unknown>) {
  const originals = new Map<string, unknown>();
  const target = db as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(patches)) {
    originals.set(key, target[key]);
    target[key] = value;
  }
  return () => {
    for (const [key, value] of originals) {
      target[key] = value;
    }
  };
}

async function withApp(
  getActor: () => Actor,
  run: (base: string) => Promise<void>,
) {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", auth);
  app.use("/api", publicCertificates);
  app.use(
    "/api",
    (req, _res, next) => {
      req.actor = getActor();
      next();
    },
    admin,
  );
  const errors: ErrorRequestHandler = (e, _req, res, next) => {
    if (res.headersSent) return next(e);
    const status =
      e instanceof ZodError
        ? 400
        : e.code === "P2025"
          ? 404
          : e.code === "P2002" || e.code === "P2034"
            ? 409
            : e.status || 500;
    res.status(status).json({
      error:
        e instanceof ZodError
          ? e.issues[0].path.join(".") + " " + e.issues[0].message
          : status === 404
            ? "Record unavailable"
            : e.message,
    });
  };
  app.use(errors);

  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}/api`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

test("db RBAC helpers enforce scope keys, role ceilings, and scoped permissions", () => {
  assert.equal(roleScopeKey(), "GLOBAL");
  assert.equal(roleScopeKey(4), "TEAM:4");
  assert.equal(roleScopeKey(null, 9), "PROJECT:9");
  assert.equal(roleScopeKey(4, 9), "TEAM:4:PROJECT:9");

  assert.equal(permissionCatalog.length, 9);
  assert.ok(roleMetadata.ADMIN.rank > roleMetadata.FOUNDER.rank);

  assert.deepEqual(
    extractRolePermissions({
      name: "CHIEF",
      permissions: ["assign", "award"],
      rolePermissions: [
        { isCeiling: true, isEnabled: true, permission: { code: "assign" } },
        { isCeiling: true, isEnabled: false, permission: { code: "supervise" } },
        { isCeiling: false, isEnabled: true, permission: { code: "award" } },
        { isCeiling: true, isEnabled: true, permission: { code: "admin" } },
      ],
    }),
    ["assign"],
  );

  assert.deepEqual(
    extractRolePermissions({
      name: "WORKER",
      permissions: ["work", "admin"],
      rolePermissions: [],
    }),
    ["work"],
  );

  const scopedChief = makeActor({
    id: 3,
    role: "CHIEF",
    admin: false,
    global: false,
    permissions: ["assign", "review", "work"],
    teams: [10],
    projects: [20],
    scopedRoles: [
      {
        role: "CHIEF",
        roleId: 3,
        teamId: 10,
        projectId: null,
        permissions: ["assign", "review"],
      },
      {
        role: "WORKER",
        roleId: 5,
        teamId: null,
        projectId: 20,
        permissions: ["work"],
      },
    ],
  });

  assert.equal(hasPermission(scopedChief, "assign", { teamId: 10 }), true);
  assert.equal(hasPermission(scopedChief, "assign", { teamId: 11 }), false);
  assert.equal(hasPermission(scopedChief, "work", { projectId: 20 }), true);
  assert.equal(hasPermission(scopedChief, "work", { teamId: 10 }), false);
  assert.throws(() => permit(scopedChief, "assign", { teamId: 11 }), {
    status: 403,
  });
});

test("self-registration validates input, hashes at cost 12, forces pendingApproval, audits, and blocks login until verified", async (t) => {
  let createdUserData: Record<string, unknown> | null = null;
  let auditData: Record<string, unknown> | null = null;
  let failedIncremented = false;

  const restore = stubDb({
    $queryRaw: async () => [{ id: 1 }],
    $transaction: async (fn: (tx: typeof db) => unknown) => fn(db),
    user: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        if ("OR" in where && Array.isArray(where.OR)) {
          const hasDup = where.OR.some(
            (clause: Record<string, unknown>) =>
              clause.username === "takenuser" ||
              clause.email === "taken@example.test",
          );
          if (hasDup) return { id: 99 };
          if (createdUserData && where.OR.some((c: Record<string, unknown>) => c.username === "pendinguser")) {
            return {
              id: 55,
              username: "pendinguser",
              active: false,
              pendingApproval: true,
              lockedUntil: null,
              failed: 0,
              passwordHash: createdUserData.passwordHash,
            };
          }
        }
        return null;
      },
      update: async () => {
        failedIncremented = true;
        return {};
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        createdUserData = data;
        return {
          id: 55,
          username: data.username,
          employeeId: data.employeeId,
          active: data.active,
          pendingApproval: data.pendingApproval,
        };
      },
    },
    audit: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        auditData = data;
        return { id: 1 };
      },
    },
  });
  t.after(restore);

  await withApp(
    () => makeActor(),
    async (base) => {
      const badPass = await fetch(`${base}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "New User",
          username: "newuser",
          email: "new@example.test",
          password: "short",
        }),
      });
      assert.equal(badPass.status, 400);

      const dup = await fetch(`${base}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Dup User",
          username: "takenuser",
          email: "new@example.test",
          password: "ValidPassword123!",
        }),
      });
      assert.equal(dup.status, 409);

      const ok = await fetch(`${base}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "New Researcher",
          username: "pendinguser",
          email: "Pending@Example.Test",
          password: "ValidPassword123!",
          roleId: 1,
          active: true,
          pendingApproval: false,
        }),
      });
      assert.equal(ok.status, 201);
      assert.equal(ok.headers.getSetCookie().length, 0);
      const body = await ok.json();
      assert.equal(body.active, false);
      assert.equal(body.pendingApproval, true);
      assert.equal(body.passwordHash, undefined);

      assert.ok(createdUserData);
      assert.equal(createdUserData.active, false);
      assert.equal(createdUserData.pendingApproval, true);
      assert.equal(createdUserData.force, false);
      assert.equal(createdUserData.email, "pending@example.test");
      assert.deepEqual(createdUserData.role, { connect: { name: "WORKER" } });
      assert.match(String(createdUserData.passwordHash), /^\$2[ab]\$12\$/);
      assert.ok(
        await bcrypt.compare(
          "ValidPassword123!",
          String(createdUserData.passwordHash),
        ),
      );
      assert.equal(auditData?.action, "Registration submitted");
      assert.equal(auditData?.security, true);

      const loginRes = await fetch(`${base}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          login: "pendinguser",
          password: "ValidPassword123!",
        }),
      });
      assert.equal(loginRes.status, 401);
      assert.equal(loginRes.headers.getSetCookie().length, 0);
      assert.equal(failedIncremented, false);
    },
  );
});

test("admin registration verification, role ceiling + session revocation, last-admin protection, and team sync", async (t) => {
  let actor = makeActor();
  const updatedRolePerms: { id: number; isEnabled: boolean }[] = [];
  let sessionRevokeWhere: Record<string, unknown> | null = null;
  const userRoleUpserts: Record<string, unknown>[] = [];
  const userRoleDeletes: Record<string, unknown>[] = [];
  const teamMemberCreates: Record<string, unknown>[] = [];
  const notifications: Record<string, unknown>[] = [];
  let verifiedUserUpdate: Record<string, unknown> | null = null;

  const restore = stubDb({
    $queryRaw: async () => [{ id: 1 }],
    $transaction: async (fn: (tx: typeof db) => unknown) => fn(db),
    role: {
      findUniqueOrThrow: async ({ where }: { where: { id?: number; name?: string } }) => {
        if (where.id === 1 || where.name === "ADMIN") {
          return {
            id: 1,
            name: "ADMIN",
            permissions: ["admin", "security"],
            rolePermissions: [],
          };
        }
        if (where.id === 3 || where.name === "CHIEF") {
          return {
            id: 3,
            name: "CHIEF",
            permissions: ["assign", "review", "supervise", "work"],
            rolePermissions: [
              { id: 11, isCeiling: true, isEnabled: true, permission: { code: "assign" } },
              { id: 12, isCeiling: true, isEnabled: true, permission: { code: "review" } },
              { id: 13, isCeiling: true, isEnabled: true, permission: { code: "supervise" } },
              { id: 14, isCeiling: false, isEnabled: false, permission: { code: "award" } },
              { id: 15, isCeiling: true, isEnabled: true, permission: { code: "work" } },
            ],
          };
        }
        if (where.id === 4 || where.name === "TEAM_LEADER") {
          return {
            id: 4,
            name: "TEAM_LEADER",
            permissions: ["assign", "review", "work"],
            rolePermissions: [],
          };
        }
        return {
          id: 5,
          name: "WORKER",
          permissions: ["work"],
          rolePermissions: [],
        };
      },
      update: async () => ({}),
    },
    rolePermission: {
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: { isEnabled: boolean };
      }) => {
        updatedRolePerms.push({ id: where.id, isEnabled: data.isEnabled });
        return {};
      },
    },
    session: {
      updateMany: async ({ where }: { where: Record<string, unknown> }) => {
        sessionRevokeWhere = where;
        return { count: 1 };
      },
    },
    user: {
      findMany: async () => [
        {
          id: 55,
          username: "pendinguser",
          name: "Pending User",
          active: false,
          pendingApproval: true,
          roleId: 5,
        },
      ],
      findUniqueOrThrow: async ({ where }: { where: { id: number } }) => {
        if (where.id === 55) {
          return { id: 55, pendingApproval: true };
        }
        if (where.id === 56) {
          return { id: 56, pendingApproval: false };
        }
        if (where.id === 2) {
          return {
            id: 2,
            employeeId: "KR-1002",
            username: "admin2",
            email: "admin2@example.test",
            name: "Last Admin",
            phone: "",
            designation: "Admin",
            joined: new Date(),
            active: true,
            pendingApproval: false,
            roleId: 1,
            role: { id: 1, name: "ADMIN" },
            userRoles: [
              { role: { name: "ADMIN" }, expiresAt: null },
            ],
          };
        }
        throw Object.assign(new Error("Not found"), { code: "P2025" });
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        if ("OR" in where && "id" in where && typeof where.id === "object") {
          // hasOtherActiveAdmin check -> simulate no other active ADMIN
          return null;
        }
        if ("pendingApproval" in where) {
          // saveTeam active chief/leader lookup
          return { id: Number(where.id), active: true };
        }
        return null;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        verifiedUserUpdate = data;
        return {
          id: where.id,
          ...data,
        };
      },
    },
    team: {
      findUniqueOrThrow: async () => ({
        id: 7,
        name: "Alpha",
        description: "Test",
        chiefId: 3,
        leaderId: 4,
        status: "Active",
      }),
      findFirstOrThrow: async () => ({ id: 7, status: "Active" }),
      findFirst: async () => null,
      update: async ({ data }: { data: Record<string, unknown> }) => ({
        id: 7,
        ...data,
      }),
      create: async ({ data }: { data: Record<string, unknown> }) => ({
        id: 7,
        ...data,
      }),
    },
    teamMember: {
      deleteMany: async () => ({ count: 0 }),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        teamMemberCreates.push(data);
        return data;
      },
    },
    userRole: {
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
        userRoleDeletes.push(where);
        return { count: 1 };
      },
      upsert: async ({ create }: { create: Record<string, unknown> }) => {
        userRoleUpserts.push(create);
        return create;
      },
    },
    notification: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        notifications.push(data);
        return data;
      },
    },
    audit: {
      create: async () => ({ id: 1 }),
    },
  });
  t.after(restore);

  await withApp(
    () => actor,
    async (base) => {
      actor = makeActor({ role: "WORKER", admin: false, permissions: ["work"] });
      assert.equal((await fetch(`${base}/registrations`)).status, 403);

      actor = makeActor();
      const regList = await (await fetch(`${base}/registrations`)).json();
      assert.equal(regList.total, 1);
      assert.equal(regList.items[0].pendingApproval, true);

      // Trying to approve a non-pending user returns 409
      const nonPending = await fetch(`${base}/registrations/56/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved: true, roleId: 5 }),
      });
      assert.equal(nonPending.status, 409);

      // Approve pending user 55 as WORKER on team 7
      const approveRes = await fetch(`${base}/registrations/55/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved: true, roleId: 5, teamId: 7 }),
      });
      assert.equal(approveRes.status, 200);
      assert.deepEqual(verifiedUserUpdate, {
        roleId: 5,
        active: true,
        pendingApproval: false,
        force: false,
      });
      assert.equal(teamMemberCreates[0]?.teamId, 7);
      assert.equal(userRoleUpserts[0]?.scopeKey, "TEAM:7");
      assert.equal(notifications[0]?.title, "Registration approved");

      // Reject pending user 55
      const rejectRes = await fetch(`${base}/registrations/55/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved: false, reason: "Duplicate" }),
      });
      assert.equal(rejectRes.status, 200);
      assert.deepEqual(verifiedUserUpdate, {
        active: false,
        pendingApproval: false,
      });

      // Ceiling check: "award" has isCeiling: false on CHIEF -> 400
      const ceilingBlocked = await fetch(`${base}/roles/3`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: ["assign", "award", "work"] }),
      });
      assert.equal(ceilingBlocked.status, 400);

      // Valid role permission update revokes active sessions and updates RolePermission.isEnabled
      const roleOk = await fetch(`${base}/roles/3`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: ["assign", "work"] }),
      });
      assert.equal(roleOk.status, 200);
      assert.deepEqual(updatedRolePerms, [
        { id: 11, isEnabled: true },
        { id: 12, isEnabled: false },
        { id: 13, isEnabled: false },
        { id: 14, isEnabled: false },
        { id: 15, isEnabled: true },
      ]);
      assert.equal(sessionRevokeWhere?.revoked, false);

      // Last-admin protection: disabling user 2 when no other active admin exists -> 409
      const lastAdminDisable = await fetch(`${base}/users/2`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: false }),
      });
      assert.equal(lastAdminDisable.status, 409);

      // Team update syncs UserRole when chiefId changes from 3 -> 30
      userRoleDeletes.length = 0;
      userRoleUpserts.length = 0;
      const teamPatch = await fetch(`${base}/teams/7`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chiefId: 30 }),
      });
      assert.equal(teamPatch.status, 200);
      assert.ok(
        userRoleDeletes.some(
          (d) => d.userId === 3 && d.scopeKey === "TEAM:7",
        ),
      );
      assert.ok(
        userRoleUpserts.some(
          (u) => u.userId === 30 && u.scopeKey === "TEAM:7",
        ),
      );
    },
  );
});

test("certificate verification lookup is public, reports valid/revoked/404, and exposes no PII", async (t) => {
  const issuedAt = new Date("2026-12-01T00:00:00Z");
  const restore = stubDb({
    certificate: {
      findUniqueOrThrow: async ({
        where,
      }: {
        where: { verification: string };
      }) => {
        if (where.verification === "valid-cert-001") {
          return {
            award: "Top Researcher",
            verification: "valid-cert-001",
            revoked: false,
            createdAt: issuedAt,
            employee: { name: "Kavin Anand" },
            project: { name: "Vision benchmark" },
          };
        }
        if (where.verification === "revoked-cert-002") {
          return {
            award: "Top Designer",
            verification: "revoked-cert-002",
            revoked: true,
            createdAt: issuedAt,
            employee: { name: "Tara Iyer" },
            project: null,
          };
        }
        throw Object.assign(new Error("Record unavailable"), { code: "P2025" });
      },
    },
  });
  t.after(restore);

  await withApp(
    () => makeActor({ id: 0, role: "WORKER", admin: false }),
    async (base) => {
      const validRes = await fetch(
        `${base}/certificates/verify/valid-cert-001`,
      );
      assert.equal(validRes.status, 200);
      const validBody = await validRes.json();
      assert.deepEqual(validBody, {
        valid: true,
        revoked: false,
        award: "Top Researcher",
        verification: "valid-cert-001",
        issuedAt: issuedAt.toISOString(),
        recipientName: "Kavin Anand",
        projectName: "Vision benchmark",
      });

      const revokedRes = await fetch(
        `${base}/certificates/verify/revoked-cert-002`,
      );
      assert.equal(revokedRes.status, 200);
      const revokedBody = await revokedRes.json();
      assert.equal(revokedBody.valid, false);
      assert.equal(revokedBody.revoked, true);
      assert.equal(revokedBody.projectName, null);

      const missingRes = await fetch(`${base}/certificates/verify/does-not-exist`);
      assert.equal(missingRes.status, 404);

      const badFormatRes = await fetch(`${base}/certificates/verify/bad%20code!`);
      assert.equal(badFormatRes.status, 400);
    },
  );
});
