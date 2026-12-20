import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ZodError } from "zod";
import { db, type Actor } from "../src/db.js";
import {
  github,
  githubWebhook,
  repoInputSchema,
  setGitHubFetch,
} from "../src/github.js";

function actor(overrides: Partial<Actor> = {}): Actor {
  return {
    id: 5,
    sid: 1,
    role: "TEAM_LEADER",
    ip: "127.0.0.1",
    permissions: ["assign", "review", "work"],
    teams: [1],
    projects: [1],
    scopedRoles: [{ role: "TEAM_LEADER", teamId: 1, projectId: null }],
    global: false,
    admin: false,
    ...overrides,
  };
}

async function withServer(
  currentActor: Actor,
  run: (baseUrl: string) => Promise<void>,
) {
  const app = express();
  app.use(
    "/api/github/webhook",
    express.raw({ type: "application/json", limit: "2mb" }),
    githubWebhook,
  );
  app.use(express.json());
  app.use((req, _res, next) => {
    req.actor = currentActor;
    next();
  });
  app.use("/api", github);
  app.use(
    (
      e: Error & { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status = e instanceof ZodError ? 400 : e.status || 500;
      res.status(status).json({ error: e.message });
    },
  );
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

test("repoInputSchema parses GitHub URLs and rejects invalid URLs", () => {
  const parsed = repoInputSchema.parse({
    teamId: 1,
    repoUrl: "https://github.com/karthi06vsbian/client_kryadha.git",
  });
  assert.equal(parsed.owner, "karthi06vsbian");
  assert.equal(parsed.repo, "client_kryadha");
  assert.equal(parsed.branch, "main");
  assert.throws(() =>
    repoInputSchema.parse({
      teamId: 1,
      repoUrl: "https://example.com/not-github",
    }),
  );
});

test("only TEAM_LEADER of own team can add and remove repositories", async () => {
  const origTeamFind = db.team.findFirst;
  const origRepoCreate = db.teamRepository.create;
  const origRepoFindUniqueOrThrow = db.teamRepository.findUniqueOrThrow;
  const origRepoDelete = db.teamRepository.delete;
  const origRepoUpdate = db.teamRepository.update;
  const origAudit = db.audit.create;
  const origUsers = db.user.findMany;
  const origEventUpsert = db.gitHubEvent.upsert;
  const origTx = db.$transaction;

  (db.team as unknown as Record<string, unknown>).findFirst = async (args: {
    where: { id: number; leaderId: number };
  }) => (args.where.id === 1 && args.where.leaderId === 5 ? { id: 1 } : null);
  (db.teamRepository as unknown as Record<string, unknown>).create = async (args: {
    data: Record<string, unknown>;
  }) => ({
    id: 99,
    ...args.data,
    lastSyncedAt: null,
    createdAt: new Date(),
  });
  (db.teamRepository as unknown as Record<string, unknown>).findUniqueOrThrow =
    async () => ({
      id: 99,
      teamId: 1,
      owner: "karthi06vsbian",
      repo: "client_kryadha",
      team: { leaderId: 5 },
    });
  (db.teamRepository as unknown as Record<string, unknown>).delete = async () => ({
    id: 99,
  });
  (db.teamRepository as unknown as Record<string, unknown>).update = async () => ({
    id: 99,
  });
  (db.audit as unknown as Record<string, unknown>).create = async () => ({ id: 1 });
  (db.user as unknown as Record<string, unknown>).findMany = async () => [
    { id: 8, username: "worker", githubUsername: "niranjansakthi" },
  ];
  (db.gitHubEvent as unknown as Record<string, unknown>).upsert = async () => ({
    id: 1,
  });
  (db as unknown as Record<string, unknown>).$transaction = async (
    ops: Promise<unknown>[],
  ) => Promise.all(ops);

  setGitHubFetch((async (url) => {
    if (String(url).includes("/commits")) {
      return new Response(
        JSON.stringify([
          {
            sha: "abc1234",
            author: { login: "niranjansakthi" },
            commit: {
              message: "Initial commit",
              author: { name: "Niranjan", date: "2026-12-20T10:00:00Z" },
            },
          },
        ]),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify([
        {
          number: 12,
          title: "Add GitHub sync",
          state: "open",
          created_at: "2026-12-20T10:00:00Z",
          updated_at: "2026-12-20T10:05:00Z",
          user: { login: "niranjansakthi" },
        },
      ]),
      { status: 200 },
    );
  }) as typeof fetch);

  try {
    // Non-leader cannot add or delete
    for (const role of ["WORKER", "CHIEF", "FOUNDER", "ADMIN"] as const) {
      await withServer(actor({ role, id: 2, admin: role === "ADMIN" }), async (base) => {
        const addRes = await fetch(`${base}/github/repos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId: 1,
            repoUrl: "https://github.com/karthi06vsbian/client_kryadha",
          }),
        });
        assert.equal(addRes.status, 403);

        const delRes = await fetch(`${base}/github/repos/99`, {
          method: "DELETE",
        });
        assert.equal(delRes.status, 403);
      });
    }

    // Team Leader of team 1 can add, sync, and delete
    await withServer(actor({ role: "TEAM_LEADER", id: 5 }), async (base) => {
      const addRes = await fetch(`${base}/github/repos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: 1,
          repoUrl: "https://github.com/karthi06vsbian/client_kryadha",
        }),
      });
      assert.equal(addRes.status, 201);
      const created = (await addRes.json()) as {
        sync: { commitsSynced: number; pullsSynced: number };
      };
      assert.equal(created.sync.commitsSynced, 1);
      assert.equal(created.sync.pullsSynced, 1);

      const delRes = await fetch(`${base}/github/repos/99`, {
        method: "DELETE",
      });
      assert.equal(delRes.status, 200);
    });
  } finally {
    setGitHubFetch(fetch);
    db.team.findFirst = origTeamFind;
    db.teamRepository.create = origRepoCreate;
    db.teamRepository.findUniqueOrThrow = origRepoFindUniqueOrThrow;
    db.teamRepository.delete = origRepoDelete;
    db.teamRepository.update = origRepoUpdate;
    db.audit.create = origAudit;
    db.user.findMany = origUsers;
    db.gitHubEvent.upsert = origEventUpsert;
    db.$transaction = origTx;
  }
});

test("GitHub webhook verifies HMAC signature and records push/commit events", async () => {
  const secret = "super-secret-webhook-key-123";
  const upserts: { kind: string; externalId: string }[] = [];

  const origFindUnique = db.teamRepository.findUnique;
  const origUpdate = db.teamRepository.update;
  const origUsers = db.user.findMany;
  const origUpsert = db.gitHubEvent.upsert;
  const origTx = db.$transaction;

  (db.teamRepository as unknown as Record<string, unknown>).findUnique = async () => ({
    id: 99,
    webhookSecret: secret,
    branch: "main",
  });
  (db.teamRepository as unknown as Record<string, unknown>).update = async () => ({
    id: 99,
  });
  (db.user as unknown as Record<string, unknown>).findMany = async () => [
    { id: 8, username: "worker", githubUsername: "niranjansakthi" },
  ];
  (db.gitHubEvent as unknown as Record<string, unknown>).upsert = async (args: {
    create: { kind: string; externalId: string };
  }) => {
    upserts.push({ kind: args.create.kind, externalId: args.create.externalId });
    return { id: upserts.length };
  };
  (db as unknown as Record<string, unknown>).$transaction = async (
    ops: Promise<unknown>[],
  ) => Promise.all(ops);

  try {
    await withServer(actor(), async (base) => {
      const payload = JSON.stringify({
        ref: "refs/heads/main",
        sender: { login: "niranjansakthi" },
        commits: [
          {
            id: "deadbeef1234",
            message: "feat: real-time push event",
            author: { username: "niranjansakthi", name: "Niranjan" },
          },
        ],
      });
      const badRes = await fetch(`${base}/github/webhook/99`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-GitHub-Event": "push",
          "X-Hub-Signature-256": "sha256=invalid",
        },
        body: payload,
      });
      assert.equal(badRes.status, 401);

      const sig =
        "sha256=" +
        createHmac("sha256", secret).update(Buffer.from(payload)).digest("hex");
      const okRes = await fetch(`${base}/github/webhook/99`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-GitHub-Event": "push",
          "X-GitHub-Delivery": "deliv-1",
          "X-Hub-Signature-256": sig,
        },
        body: payload,
      });
      assert.equal(okRes.status, 200);
      assert.equal(upserts.length, 2);
      assert.equal(upserts[0].kind, "push");
      assert.equal(upserts[1].kind, "commit");
    });
  } finally {
    db.teamRepository.findUnique = origFindUnique;
    db.teamRepository.update = origUpdate;
    db.user.findMany = origUsers;
    db.gitHubEvent.upsert = origUpsert;
    db.$transaction = origTx;
  }
});
