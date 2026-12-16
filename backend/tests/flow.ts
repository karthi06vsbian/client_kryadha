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
