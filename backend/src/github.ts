import { Router } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { audit, check, db } from "./db.js";
import { id } from "./admin.js";
import { refresh } from "./presence.js";

const slug = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9._-]+$/);

export const repoInputSchema = z
  .object({
    teamId: id,
    projectId: id.nullish(),
    repoUrl: z.string().trim().max(300).optional(),
    owner: slug.optional(),
    repo: slug.optional(),
    branch: slug.default("main"),
    webhookSecret: z.string().trim().min(12).max(128).optional(),
  })
  .transform((val, ctx) => {
    let owner = val.owner;
    let repo = val.repo;
    if (val.repoUrl) {
      const m = val.repoUrl
        .replace(/\.git$/i, "")
        .replace(/\/+$/, "")
        .match(/github\.com[/:]([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)$/i);
      if (!m) {
        ctx.addIssue({
          code: "custom",
          path: ["repoUrl"],
          message: "Use a valid GitHub repository URL (https://github.com/owner/repo)",
        });
        return z.NEVER;
      }
      owner = m[1];
      repo = m[2];
    }
    if (!owner || !repo) {
      ctx.addIssue({
        code: "custom",
        path: ["repoUrl"],
        message: "Provide a GitHub URL or owner and repo",
      });
      return z.NEVER;
    }
    return {
      teamId: val.teamId,
      projectId: val.projectId ?? null,
      owner,
      repo,
      branch: val.branch,
      webhookSecret: val.webhookSecret ?? null,
    };
  });

export type GitHubFetch = typeof fetch;
let githubFetchImpl: GitHubFetch = fetch;
export function setGitHubFetch(fn: GitHubFetch) {
  githubFetchImpl = fn;
}

async function resolveUserMap(logins: string[]) {
  const unique = [...new Set(logins.filter(Boolean).map((l) => l.toLowerCase()))];
  if (!unique.length) return new Map<string, number>();
  const users = await db.user.findMany({
    where: {
      active: true,
      OR: [
        { githubUsername: { in: unique } },
        { username: { in: unique } },
      ],
    },
    select: { id: true, username: true, githubUsername: true },
  });
  const map = new Map<string, number>();
  for (const u of users) {
    if (u.githubUsername) map.set(u.githubUsername.toLowerCase(), u.id);
    map.set(u.username.toLowerCase(), u.id);
  }
  return map;
}

async function ghGet<T>(path: string): Promise<T> {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "kryadha-portal",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await githubFetchImpl(`https://api.github.com${path}`, {
    headers,
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  check(
    res?.ok,
    res ? `GitHub API returned ${res.status}` : "GitHub API unreachable",
    502,
  );
  return (await res.json()) as T;
}

export async function syncRepository(repoRow: {
  id: number;
  owner: string;
  repo: string;
  branch: string;
}) {
  type GhCommit = {
    sha: string;
    html_url?: string;
    author?: { login?: string } | null;
    commit: {
      message: string;
      author?: { name?: string; date?: string } | null;
    };
  };
  type GhPull = {
    number: number;
    title: string;
    state: string;
    merged_at?: string | null;
    html_url?: string;
    created_at: string;
    updated_at: string;
    user?: { login?: string } | null;
  };

  const [commits, pulls] = await Promise.all([
    ghGet<GhCommit[]>(
      `/repos/${encodeURIComponent(repoRow.owner)}/${encodeURIComponent(repoRow.repo)}/commits?sha=${encodeURIComponent(repoRow.branch)}&per_page=50`,
    ),
    ghGet<GhPull[]>(
      `/repos/${encodeURIComponent(repoRow.owner)}/${encodeURIComponent(repoRow.repo)}/pulls?state=all&per_page=50`,
    ),
  ]);

  const logins = [
    ...commits.map((c) => c.author?.login || c.commit.author?.name || ""),
    ...pulls.map((p) => p.user?.login || ""),
  ];
  const userMap = await resolveUserMap(logins);

  const ops = [
    ...commits.map((c) => {
      const login = (
        c.author?.login ||
        c.commit.author?.name ||
        "unknown"
      ).slice(0, 100);
      const userId = userMap.get(login.toLowerCase()) ?? null;
      const title = c.commit.message.split("\n")[0].slice(0, 300);
      const occurredAt = c.commit.author?.date
        ? new Date(c.commit.author.date)
        : new Date();
      return db.gitHubEvent.upsert({
        where: {
          repositoryId_kind_externalId: {
            repositoryId: repoRow.id,
            kind: "commit",
            externalId: c.sha.slice(0, 100),
          },
        },
        create: {
          repositoryId: repoRow.id,
          kind: "commit",
          externalId: c.sha.slice(0, 100),
          authorLogin: login,
          authorName: c.commit.author?.name?.slice(0, 170) ?? null,
          userId,
          title,
          state: repoRow.branch,
          url: c.html_url?.slice(0, 500) ?? null,
          commitCount: 1,
          occurredAt,
        },
        update: { userId, title, authorLogin: login },
      });
    }),
    ...pulls.map((p) => {
      const login = (p.user?.login || "unknown").slice(0, 100);
      const userId = userMap.get(login.toLowerCase()) ?? null;
      const state = p.merged_at ? "merged" : p.state;
      const occurredAt = new Date(p.updated_at || p.created_at);
      return db.gitHubEvent.upsert({
        where: {
          repositoryId_kind_externalId: {
            repositoryId: repoRow.id,
            kind: "pull_request",
            externalId: String(p.number),
          },
        },
        create: {
          repositoryId: repoRow.id,
          kind: "pull_request",
          externalId: String(p.number),
          authorLogin: login,
          userId,
          title: p.title.slice(0, 300),
          state,
          url: p.html_url?.slice(0, 500) ?? null,
          commitCount: 1,
          occurredAt,
        },
        update: { userId, state, title: p.title.slice(0, 300), occurredAt },
      });
    }),
  ];

  await db.$transaction([
    ...ops,
    db.teamRepository.update({
      where: { id: repoRow.id },
      data: { lastSyncedAt: new Date() },
    }),
  ]);
  return { commitsSynced: commits.length, pullsSynced: pulls.length };
}

export const github = Router();

github.get("/github/repos", async (req, res) => {
  const a = req.actor;
  check(!a.admin, "Access denied", 403);
  const rows = await db.teamRepository.findMany({
    where: a.global ? {} : { teamId: { in: a.teams } },
    select: {
      id: true,
      teamId: true,
      projectId: true,
      owner: true,
      repo: true,
      branch: true,
      addedById: true,
      lastSyncedAt: true,
      createdAt: true,
      webhookSecret: true,
    },
    orderBy: { id: "desc" },
  });
  res.json(
    rows.map(({ webhookSecret, ...rest }) => ({
      ...rest,
      hasWebhook: Boolean(webhookSecret),
    })),
  );
});

github.post("/github/repos", async (req, res) => {
  const a = req.actor;
  check(
    a.role === "TEAM_LEADER",
    "Only a Team Leader can add a repository",
    403,
  );
  const data = repoInputSchema.parse(req.body);
  const team = await db.team.findFirst({
    where: { id: data.teamId, status: "Active", leaderId: a.id },
    select: { id: true },
  });
  check(team, "You can only link repositories to your own active team", 403);

  if (data.projectId) {
    const link = await db.projectTeam.findFirst({
      where: { teamId: data.teamId, projectId: data.projectId },
    });
    check(link, "Selected project is not assigned to this team", 400);
  }

  const created = await db.teamRepository.create({
    data: {
      teamId: data.teamId,
      projectId: data.projectId,
      owner: data.owner,
      repo: data.repo,
      branch: data.branch,
      webhookSecret: data.webhookSecret,
      addedById: a.id,
    },
    select: {
      id: true,
      teamId: true,
      projectId: true,
      owner: true,
      repo: true,
      branch: true,
      addedById: true,
      lastSyncedAt: true,
      createdAt: true,
    },
  });

  await audit(
    a,
    "GitHub repository linked",
    "TeamRepository",
    created.id,
    true,
    { repo: `${created.owner}/${created.repo}`, teamId: created.teamId },
  );

  let sync: { commitsSynced: number; pullsSynced: number; error?: string } = {
    commitsSynced: 0,
    pullsSynced: 0,
  };
  try {
    sync = await syncRepository(created);
  } catch (e) {
    sync.error = (e as Error).message;
  }

  res.status(201).json({ repository: created, sync });
});

github.post("/github/repos/:id/sync", async (req, res) => {
  const a = req.actor;
  check(!a.admin, "Access denied", 403);
  const repoId = id.parse(req.params.id);
  const row = await db.teamRepository.findFirstOrThrow({
    where: {
      id: repoId,
      ...(a.global ? {} : { teamId: { in: a.teams } }),
    },
    select: { id: true, owner: true, repo: true, branch: true },
  });
  const sync = await syncRepository(row);
  refresh();
  res.json(sync);
});

github.delete("/github/repos/:id", async (req, res) => {
  const a = req.actor;
  check(
    a.role === "TEAM_LEADER",
    "Only a Team Leader can remove a repository",
    403,
  );
  const repoId = id.parse(req.params.id);
  const row = await db.teamRepository.findUniqueOrThrow({
    where: { id: repoId },
    include: { team: { select: { leaderId: true } } },
  });
  check(
    row.team.leaderId === a.id,
    "Only the Team Leader of this team can remove its repository",
    403,
  );
  await db.teamRepository.delete({ where: { id: repoId } });
  await audit(
    a,
    "GitHub repository removed",
    "TeamRepository",
    repoId,
    true,
    { repo: `${row.owner}/${row.repo}`, teamId: row.teamId },
  );
  res.json({ ok: true });
});

export const githubWebhook = Router();

githubWebhook.post("/:repoId", async (req, res) => {
  const repoId = id.parse(req.params.repoId);
  const repoRow = await db.teamRepository.findUnique({
    where: { id: repoId },
    select: { id: true, webhookSecret: true, branch: true },
  });
  check(repoRow, "Repository not found", 404);
  check(repoRow.webhookSecret, "Webhook secret not configured", 403);

  const raw = req.body as Buffer;
  check(Buffer.isBuffer(raw), "Expected raw JSON payload", 400);
  const sig = String(req.headers["x-hub-signature-256"] || "");
  const expected =
    "sha256=" +
    createHmac("sha256", repoRow.webhookSecret).update(raw).digest("hex");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  check(
    sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf),
    "Invalid webhook signature",
    401,
  );

  const event = String(req.headers["x-github-event"] || "");
  const payload = JSON.parse(raw.toString("utf8")) as Record<string, unknown>;

  if (event === "push") {
    const pusher =
      (payload.sender as { login?: string } | undefined)?.login ||
      (payload.pusher as { name?: string } | undefined)?.name ||
      "unknown";
    const commits = Array.isArray(payload.commits)
      ? (payload.commits as {
          id: string;
          message: string;
          url?: string;
          timestamp?: string;
          author?: { username?: string; name?: string };
        }[])
      : [];
    const deliveryId = String(req.headers["x-github-delivery"] || Date.now());
    const refBranch = String(payload.ref || "").replace(/^refs\/heads\//, "");
    const logins = [
      pusher,
      ...commits.map((c) => c.author?.username || c.author?.name || ""),
    ];
    const userMap = await resolveUserMap(logins);

    await db.$transaction([
      db.gitHubEvent.upsert({
        where: {
          repositoryId_kind_externalId: {
            repositoryId: repoRow.id,
            kind: "push",
            externalId: deliveryId.slice(0, 100),
          },
        },
        create: {
          repositoryId: repoRow.id,
          kind: "push",
          externalId: deliveryId.slice(0, 100),
          authorLogin: pusher.slice(0, 100),
          userId: userMap.get(pusher.toLowerCase()) ?? null,
          title: `Push (${commits.length} commit${commits.length === 1 ? "" : "s"}) to ${refBranch || repoRow.branch}`.slice(
            0,
            300,
          ),
          state: refBranch || repoRow.branch,
          commitCount: commits.length || 1,
          occurredAt: new Date(),
        },
        update: {},
      }),
      ...commits.map((c) => {
        const login = (
          c.author?.username ||
          c.author?.name ||
          pusher
        ).slice(0, 100);
        return db.gitHubEvent.upsert({
          where: {
            repositoryId_kind_externalId: {
              repositoryId: repoRow.id,
              kind: "commit",
              externalId: c.id.slice(0, 100),
            },
          },
          create: {
            repositoryId: repoRow.id,
            kind: "commit",
            externalId: c.id.slice(0, 100),
            authorLogin: login,
            authorName: c.author?.name?.slice(0, 170) ?? null,
            userId: userMap.get(login.toLowerCase()) ?? null,
            title: c.message.split("\n")[0].slice(0, 300),
            state: refBranch || repoRow.branch,
            url: c.url?.slice(0, 500) ?? null,
            commitCount: 1,
            occurredAt: c.timestamp ? new Date(c.timestamp) : new Date(),
          },
          update: {},
        });
      }),
      db.teamRepository.update({
        where: { id: repoRow.id },
        data: { lastSyncedAt: new Date() },
      }),
    ]);
    refresh();
  } else if (event === "pull_request") {
    const pr = payload.pull_request as
      | {
          number: number;
          title: string;
          state: string;
          merged?: boolean;
          html_url?: string;
          updated_at?: string;
          user?: { login?: string };
        }
      | undefined;
    if (pr) {
      const login = (pr.user?.login || "unknown").slice(0, 100);
      const userMap = await resolveUserMap([login]);
      const state = pr.merged ? "merged" : pr.state;
      await db.$transaction([
        db.gitHubEvent.upsert({
          where: {
            repositoryId_kind_externalId: {
              repositoryId: repoRow.id,
              kind: "pull_request",
              externalId: String(pr.number),
            },
          },
          create: {
            repositoryId: repoRow.id,
            kind: "pull_request",
            externalId: String(pr.number),
            authorLogin: login,
            userId: userMap.get(login.toLowerCase()) ?? null,
            title: pr.title.slice(0, 300),
            state,
            url: pr.html_url?.slice(0, 500) ?? null,
            commitCount: 1,
            occurredAt: pr.updated_at ? new Date(pr.updated_at) : new Date(),
          },
          update: {
            state,
            title: pr.title.slice(0, 300),
            occurredAt: pr.updated_at ? new Date(pr.updated_at) : new Date(),
          },
        }),
        db.teamRepository.update({
          where: { id: repoRow.id },
          data: { lastSyncedAt: new Date() },
        }),
      ]);
      refresh();
    }
  }

  res.json({ ok: true });
});
