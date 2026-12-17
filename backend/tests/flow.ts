import { test } from "node:test";
import assert from "node:assert/strict";
import "dotenv/config";
const origin = process.env.FRONTEND_URL!,
  base = "http://127.0.0.1:" + process.env.PORT + "/api";
function client() {
  let cookie = "";
  return async (
    path: string,
    body?: object,
    method = body ? "POST" : "GET",
    status = 200,
  ) => {
    const r = await fetch(base + path, {
      method,
      headers: { origin, cookie, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json();
    if (r.headers.getSetCookie().length)
      cookie = r.headers
        .getSetCookie()
        .map((s) => s.split(";")[0])
        .join("; ");
    assert.equal(r.status, status, path + " " + (data.error || ""));
    return data;
  };
}
test("role isolation and full assignment lifecycle", async () => {
  const pass = process.env.SEED_PASSWORD;
  assert.ok(pass && process.env.NODE_ENV !== "production");
  const admin = client(),
    founder = client(),
    chief = client(),
    leader = client(),
    worker = client(),
    other = client();
  await admin("/state", undefined, "GET", 401);
  for (const [c, login, path] of [
    [admin, "admin", "admin"],
    [founder, "founder", "founder"],
    [chief, "chief", "chief"],
    [leader, "leader", "leader"],
    [worker, "worker", "workspace"],
    [other, "chief2", "chief"],
  ] as const) {
    const u = await c("/auth/login", { login, password: pass });
    assert.equal(u.path, "/" + path);
    await c("/auth/refresh", {});
    const state = await c("/state");
    assert.ok(!JSON.stringify(state).includes("passwordHash"));
  }
  await worker("/users", {}, "POST", 403);
  const data = await admin("/state"),
    member = (name: string) =>
      data.members.find((m: { username: string }) => m.username === name).id;
  const key = "qa" + Date.now();
  const team = await admin("/teams", {
    name: key,
    chiefId: member("chief"),
    leaderId: member("leader"),
    status: "Active",
    description: "Acceptance test",
  });
  const u = await admin("/users", {
    name: "Workflow Test",
    username: key,
    employeeId: key + "a",
    email: key + "@example.test",
    password: pass,
    joined: new Date(),
    phone: "",
    designation: "QA",
    active: true,
    roleId: data.roles.find((r: { name: string }) => r.name === "WORKER").id,
    teamId: team.id,
  });
  const user = client();
  assert.equal(
    (await user("/auth/login", { login: key, password: pass })).force,
    true,
  );
  await user("/state", undefined, "GET", 403);
  await user("/auth/password", { current: pass, password: pass + "-changed" });
  await user("/auth/login", { login: key, password: pass + "-changed" });
  const common = {
    start: new Date(),
    deadline: new Date(Date.now() + 5 * 86400000),
    description: "Test",
    requirements: "Test",
    priority: "High",
  };
  const p = await founder("/projects", {
    ...common,
    code: key,
    name: key,
    chiefId: team.chiefId,
    leadId: team.leaderId,
    clientRef: null,
    status: "Active",
    teamIds: [team.id],
  });
  const t = await leader("/tasks", {
    ...common,
    title: key,
    projectId: p.id,
    teamId: team.id,
    assigneeId: u.id,
    mode: "DOCUMENT",
  });
  const route = "/tasks/" + t.id;
  await other(route, undefined, "GET", 404);
  await worker(route, undefined, "GET", 404);
  await user(route, { status: "In Progress", progress: 45 }, "PATCH");
  const doc = { content: "<p>Completed</p>", language: "html", revision: 0 };
  await user(route + "/document", doc, "PUT");
  await user(route + "/document", doc, "PUT", 409);
  const correction = await chief(route + "/corrections", {
    message: "Add tests",
  });
  await user("/corrections/" + correction.id + "/ack", {});
  await user(route + "/apply", {
    ...doc,
    revision: 1,
    correctionId: correction.id,
  });
  await user(route + "/submit", { ...doc, revision: 2, message: "Review" });
  await user(route + "/review", {}, "POST", 403);
  const sub = (await chief(route)).submissions[0];
  await chief(route + "/review", {
    submissionId: sub.id,
    approved: true,
    feedback: "Verified",
  });
  assert.equal((await user(route)).status, "Completed");
  await admin("/users/" + u.id + "/reset-password", {});
  await user("/state", undefined, "GET", 401);
  await admin("/users/" + u.id, { active: false }, "PATCH");
  await founder("/projects/" + p.id, { status: "Archived" }, "PATCH");
  await admin("/teams/" + team.id, { status: "Archived" }, "PATCH");
  await admin("/auth/logout", {});
  await admin("/state", undefined, "GET", 401);
});

test("role mapping, ceilings, session revocation, last-admin protection, registration verification, and certificate lookup", async () => {
  const pass = process.env.SEED_PASSWORD;
  assert.ok(pass && process.env.NODE_ENV !== "production");
  const admin = client(),
    founder = client(),
    chief = client(),
    chief2 = client(),
    worker = client();

  await admin("/auth/login", { login: "admin", password: pass });
  await founder("/auth/login", { login: "founder", password: pass });
  await chief("/auth/login", { login: "chief", password: pass });
  await chief2("/auth/login", { login: "chief2", password: pass });
  await worker("/auth/login", { login: "worker", password: pass });

  const state = await admin("/state");
  const roleByName = (name: string) =>
    state.roles.find((r: { name: string }) => r.name === name);
  const memberId = (username: string) =>
    state.members.find((m: { username: string }) => m.username === username).id;
  const adminRole = roleByName("ADMIN"),
    founderRole = roleByName("FOUNDER"),
    chiefRole = roleByName("CHIEF"),
    workerRole = roleByName("WORKER");
  const activeTeam = state.teams[0],
    activeProject = state.projects[0];

  // 1. Permission ceilings & session revocation on PATCH /roles/:id
  await admin("/roles/" + adminRole.id, { permissions: ["admin"] }, "PATCH", 400);
  await admin(
    "/roles/" + founderRole.id,
    { permissions: ["projects"] },
    "PATCH",
    400,
  );
  await admin(
    "/roles/" + workerRole.id,
    { permissions: ["work", "assign"] },
    "PATCH",
    400,
  );

  const originalChiefPerms: string[] = [...chiefRole.permissions];
  await admin(
    "/roles/" + chiefRole.id,
    { permissions: ["assign", "review", "supervise", "work"] },
    "PATCH",
  );
  await chief("/state", undefined, "GET", 401);
  await chief("/auth/refresh", {}, "POST", 401);
  await chief("/auth/login", { login: "chief", password: pass });
  const updatedChiefState = await chief("/state");
  assert.ok(!updatedChiefState.me.permissions.includes("award"));
  assert.ok(updatedChiefState.me.permissions.includes("supervise"));
  await chief(
    "/performance",
    {
      employeeId: memberId("worker"),
      reason: "Should fail without award",
      points: 5,
      extraordinary: false,
      eligible: false,
    },
    "POST",
    403,
  );
  await admin(
    "/roles/" + chiefRole.id,
    { permissions: originalChiefPerms },
    "PATCH",
  );
  await chief("/state", undefined, "GET", 401);
  await chief("/auth/login", { login: "chief", password: pass });
  assert.ok((await chief("/state")).me.permissions.includes("award"));
  // Permission changes revoke every session for this role, including the second chief.
  await chief2("/state", undefined, "GET", 401);
  await chief2("/auth/login", { login: "chief2", password: pass });

  // 2. Last-admin protection & UserRole sync on saveMember
  const key = "rbac" + Date.now();
  await admin("/users/" + state.me.id, { active: false }, "PATCH", 400);
  await admin(
    "/users/" + state.me.id,
    { roleId: workerRole.id },
    "PATCH",
    400,
  );
  const admin2User = await admin("/users", {
    name: "Second Admin",
    username: key + "adm2",
    employeeId: key + "ADM2",
    email: key + "adm2@example.test",
    password: pass,
    joined: new Date(),
    phone: "",
    designation: "Admin",
    active: true,
    roleId: adminRole.id,
  });
  const admin2 = client();
  assert.equal(
    (await admin2("/auth/login", { login: key + "adm2", password: pass }))
      .force,
    true,
  );
  await admin2("/auth/password", { current: pass, password: pass + "-2nd" });
  await admin2("/auth/login", {
    login: key + "adm2",
    password: pass + "-2nd",
  });
  assert.equal((await admin2("/state")).me.role, "ADMIN");
  await admin("/users/" + admin2User.id, { active: false }, "PATCH");
  await admin2("/state", undefined, "GET", 401);

  // 3. Team UserRole sync on saveTeam
  const syncedTeam = await admin("/teams", {
    name: key + "-team",
    chiefId: memberId("chief"),
    leaderId: memberId("leader"),
    status: "Active",
    description: "Role mapping team test",
  });
  assert.ok(
    (await chief("/state")).teams.some(
      (t: { id: number }) => t.id === syncedTeam.id,
    ),
  );
  await admin(
    "/teams/" + syncedTeam.id,
    { chiefId: memberId("chief2") },
    "PATCH",
  );
  assert.ok(
    !(await chief("/state")).teams.some(
      (t: { id: number }) => t.id === syncedTeam.id,
    ),
  );
  assert.ok(
    (await chief2("/state")).teams.some(
      (t: { id: number }) => t.id === syncedTeam.id,
    ),
  );
  await admin("/teams/" + syncedTeam.id, { status: "Archived" }, "PATCH");

  // 4. Self-registration -> Admin verification -> Login flow (approve & reject)
  const reg1 = client(),
    reg2 = client();
  const reg1User = await reg1(
    "/auth/register",
    {
      name: "Pending Approve",
      username: key + "u1",
      employeeId: key + "E1",
      email: key + "u1@example.test",
      password: pass,
      phone: "1234567890",
      designation: "Researcher",
    },
    "POST",
    201,
  );
  assert.equal(reg1User.pendingApproval, true);
  assert.equal(reg1User.active, false);
  await reg1("/state", undefined, "GET", 401);

  const reg2User = await reg2(
    "/auth/register",
    {
      name: "Pending Reject",
      username: key + "u2",
      email: key + "u2@example.test",
      password: pass,
      roleId: adminRole.id,
      active: true,
    },
    "POST",
    201,
  );
  assert.equal(reg2User.pendingApproval, true);
  assert.equal(reg2User.active, false);

  await reg1("/auth/login", { login: key + "u1", password: pass }, "POST", 401);
  await worker("/registrations", undefined, "GET", 403);

  const pending = await admin("/registrations");
  assert.ok(
    pending.items.some((u: { id: number }) => u.id === reg1User.id) &&
      pending.items.some((u: { id: number }) => u.id === reg2User.id),
  );

  await admin("/registrations/" + reg2User.id + "/verify", {
    approved: false,
    reason: "Rejected in test",
  });
  await reg2("/auth/login", { login: key + "u2", password: pass }, "POST", 401);

  await admin("/registrations/" + reg1User.id + "/verify", {
    approved: true,
    roleId: workerRole.id,
    teamId: activeTeam.id,
  });
  const pendingAfter = await admin("/registrations");
  assert.ok(
    !pendingAfter.items.some((u: { id: number }) => u.id === reg1User.id) &&
      !pendingAfter.items.some((u: { id: number }) => u.id === reg2User.id),
  );

  const logged = await reg1("/auth/login", {
    login: key + "u1",
    password: pass,
  });
  assert.equal(logged.force, false);
  assert.equal(logged.path, "/workspace");
  const reg1State = await reg1("/state");
  assert.equal(reg1State.me.role, "WORKER");
  assert.ok(
    reg1State.teams.some((t: { id: number }) => t.id === activeTeam.id),
  );
  await admin("/users/" + reg1User.id, { active: false }, "PATCH");

  // 5. Certificate verification lookup (public, revoked, 404, no PII)
  const cert = await founder("/certificates", {
    employeeId: memberId("worker"),
    award: "Excellence " + key,
    reason: "Private internal reason " + key,
    projectId: activeProject.id,
  });
  const pub = client();
  const verified = await pub("/certificates/verify/" + cert.verification);
  assert.equal(verified.valid, true);
  assert.equal(verified.revoked, false);
  assert.equal(verified.award, cert.award);
  assert.equal(verified.verification, cert.verification);
  assert.ok(verified.issuedAt);
  assert.equal(verified.recipientName, "Kavin Anand");
  assert.equal(verified.projectName, activeProject.name);
  assert.equal(verified.reason, undefined);
  assert.equal(verified.email, undefined);
  assert.equal(verified.phone, undefined);
  assert.equal(verified.employeeId, undefined);
  assert.ok(!JSON.stringify(verified).includes("example.test"));

  await admin("/certificates/" + cert.id, { revoked: true }, "PATCH");
  const revokedView = await pub("/certificates/verify/" + cert.verification);
  assert.equal(revokedView.valid, false);
  assert.equal(revokedView.revoked, true);

  await pub("/certificates/verify/missing-" + key, undefined, "GET", 404);
});
