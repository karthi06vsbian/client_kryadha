import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ZodError } from "zod";
import { db, type Actor } from "../src/db.js";
import { ai, setAiFetch } from "../src/ai.js";

function actor(overrides: Partial<Actor> = {}): Actor {
  return {
    id: 10,
    sid: 1,
    role: "WORKER",
    ip: "127.0.0.1",
    permissions: ["work"],
    teams: [1],
    projects: [1],
    scopedRoles: [{ role: "WORKER", teamId: 1, projectId: null }],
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
  app.use(express.json());
  app.use((req, _res, next) => {
    req.actor = currentActor;
    next();
  });
  app.use("/api", ai);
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

test("AI status and chat require GROQ_API_KEY when ai-service and Groq are unconfigured", async () => {
  const prevKey = process.env.GROQ_API_KEY;
  const prevAiKey = process.env.AI_API_KEY;
  const prevSvc = process.env.AI_SERVICE_URL;
  delete process.env.GROQ_API_KEY;
  delete process.env.AI_API_KEY;
  process.env.AI_SERVICE_URL = "off";
  try {
    await withServer(actor(), async (base) => {
      const statusRes = await fetch(`${base}/ai/status`);
      assert.equal(statusRes.status, 200);
      const status = (await statusRes.json()) as {
        configured: boolean;
        serviceConnected: boolean;
        provider: string;
      };
      assert.equal(status.configured, false);
      assert.equal(status.serviceConnected, false);
      assert.equal(status.provider, "groq");

      const chatRes = await fetch(`${base}/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "What sections are required?" }),
      });
      assert.equal(chatRes.status, 503);
    });
  } finally {
    if (prevKey !== undefined) process.env.GROQ_API_KEY = prevKey;
    if (prevAiKey !== undefined) process.env.AI_API_KEY = prevAiKey;
    if (prevSvc !== undefined) process.env.AI_SERVICE_URL = prevSvc;
    else delete process.env.AI_SERVICE_URL;
  }
});

test("AI chat bridges to FastAPI ai-service with live draftExcerpt and task context", async () => {
  const prevSvc = process.env.AI_SERVICE_URL;
  process.env.AI_SERVICE_URL = "http://127.0.0.1:8100";

  const origTask = db.task.findFirstOrThrow;
  const origProjFind = db.project.findMany;
  const origProjUnique = db.project.findUnique;
  const origConvCreate = db.conversation.create;
  const origConvUpdate = db.conversation.update;
  const origMsgCreate = db.message.create;
  const origTx = db.$transaction;

  let capturedBody: Record<string, unknown> = {};
  (db.task as unknown as Record<string, unknown>).findFirstOrThrow = async () => ({
    id: 7,
    projectId: 3,
    title: "HYDRA Sensor Patent",
    mode: "DOCUMENT",
    requirements: "Follow [P1]-[P6].",
  });
  (db.project as unknown as Record<string, unknown>).findMany = async () => [
    { name: "HYDRA", code: "HYD-01" },
  ];
  (db.project as unknown as Record<string, unknown>).findUnique = async () => ({
    name: "HYDRA",
  });
  (db.conversation as unknown as Record<string, unknown>).create = async () => ({
    id: 55,
    userId: 10,
    taskId: 7,
    title: "HYDRA Sensor Patent",
    message_conversation: [],
  });
  (db.conversation as unknown as Record<string, unknown>).update = async () => ({ id: 55 });
  (db.message as unknown as Record<string, unknown>).create = async (args: { data: unknown }) => args.data;
  (db as unknown as Record<string, unknown>).$transaction = async (ops: Promise<unknown>[]) => Promise.all(ops);

  setAiFetch((async (url, init) => {
    if (String(url).endsWith("/health")) {
      return new Response(
        JSON.stringify({ knowledge_chunks: 39, llm_configured: false, llm_provider: "deterministic" }),
        { status: 200 },
      );
    }
    capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        intent: "patent_rules",
        quick_verdict: "Live draft pre-check (8 words): missing Claims.",
        step_by_step_plan: ["Add Claims section per [P1]."],
        verified_references: [
          { source_type: "knowledge", document_title: "01_patent_book_rules.md", section_ref: "[P1]" },
        ],
        follow_up_chips: ["Show Abstract Rules"],
        provider_used: "deterministic",
      }),
      { status: 200 },
    );
  }) as typeof fetch);

  try {
    await withServer(actor(), async (base) => {
      const statusRes = await fetch(`${base}/ai/status`);
      assert.equal(statusRes.status, 200);
      const st = (await statusRes.json()) as { configured: boolean; serviceConnected: boolean; knowledgeChunks: number };
      assert.equal(st.configured, true);
      assert.equal(st.serviceConnected, true);
      assert.equal(st.knowledgeChunks, 39);

      const chatRes = await fetch(`${base}/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: 7,
          message: "Check my live draft",
          draftExcerpt: "<p>Title: HYDRA</p>",
        }),
      });
      assert.equal(chatRes.status, 200);
      const data = (await chatRes.json()) as {
        conversationId: number;
        reply: string;
        structured: { follow_up_chips: string[] };
      };
      assert.equal(data.conversationId, 55);
      assert.match(data.reply, /Live draft pre-check/);
      assert.deepEqual(data.structured.follow_up_chips, ["Show Abstract Rules"]);
      assert.equal(capturedBody.project_id, "HYDRA");
      assert.equal(capturedBody.draft_excerpt, "<p>Title: HYDRA</p>");
    });
  } finally {
    setAiFetch(fetch);
    db.task.findFirstOrThrow = origTask;
    db.project.findMany = origProjFind;
    db.project.findUnique = origProjUnique;
    db.conversation.create = origConvCreate;
    db.conversation.update = origConvUpdate;
    db.message.create = origMsgCreate;
    db.$transaction = origTx;
    if (prevSvc !== undefined) process.env.AI_SERVICE_URL = prevSvc;
    else delete process.env.AI_SERVICE_URL;
  }
});

test("AI chat grounds Groq request with patent guidelines, task context, and saves messages", async () => {
  const prevKey = process.env.GROQ_API_KEY;
  const prevModel = process.env.GROQ_MODEL;
  const prevSvc = process.env.AI_SERVICE_URL;
  process.env.GROQ_API_KEY = "gsk_test_dummy_key";
  process.env.GROQ_MODEL = "llama-3.3-70b-versatile";
  process.env.AI_SERVICE_URL = "off";

  const createdMessages: { role: string; content: string }[] = [];
  let capturedPrompt = "";

  const origSetting = db.setting.findUnique;
  const origTask = db.task.findFirstOrThrow;
  const origProjFind = db.project.findMany;
  const origProjUnique = db.project.findUnique;
  const origConvCreate = db.conversation.create;
  const origConvUpdate = db.conversation.update;
  const origMsgCreate = db.message.create;
  const origTx = db.$transaction;

  (db.setting as unknown as Record<string, unknown>).findUnique = async () =>
    null;
  (db.task as unknown as Record<string, unknown>).findFirstOrThrow = async () => ({
    id: 7,
    projectId: 3,
    title: "Optical Sensor Patent Draft",
    mode: "DOCUMENT",
    requirements: "Include claims and reference numerals for Fig 1.",
  });
  (db.project as unknown as Record<string, unknown>).findMany = async () => [];
  (db.project as unknown as Record<string, unknown>).findUnique = async () => null;
  (db.conversation as unknown as Record<string, unknown>).create = async () => ({
    id: 42,
    userId: 10,
    taskId: 7,
    title: "Optical Sensor Patent Draft",
    message_conversation: [],
  });
  (db.conversation as unknown as Record<string, unknown>).update = async () => ({
    id: 42,
  });
  (db.message as unknown as Record<string, unknown>).create = async (args: {
    data: { role: string; content: string };
  }) => {
    createdMessages.push(args.data);
    return { id: createdMessages.length, ...args.data };
  };
  (db as unknown as Record<string, unknown>).$transaction = async (
    ops: Promise<unknown>[],
  ) => Promise.all(ops);

  setAiFetch((async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as {
      messages: { role: string; content: string }[];
    };
    capturedPrompt = body.messages[0].content;
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content:
                "Per [P1] and [P3], start claims with an indefinite article and match numerals to Fig. 1.",
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch);

  try {
    await withServer(actor(), async (base) => {
      const res = await fetch(`${base}/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: 7,
          message: "How do I write claims?",
          draftExcerpt: "<h1>Title</h1><p>Sensor 101 detects light.</p>",
        }),
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as {
        conversationId: number;
        reply: string;
        provider: string;
        model: string;
      };
      assert.equal(data.conversationId, 42);
      assert.equal(data.provider, "groq");
      assert.equal(data.model, "llama-3.3-70b-versatile");
      assert.match(data.reply, /\[P1\]/);
      assert.match(capturedPrompt, /\[P1\]/);
      assert.match(capturedPrompt, /Optical Sensor Patent Draft/);
      assert.match(capturedPrompt, /Sensor 101 detects light\./);
      assert.equal(createdMessages.length, 2);
      assert.equal(createdMessages[0].role, "user");
      assert.equal(createdMessages[1].role, "assistant");
    });
  } finally {
    setAiFetch(fetch);
    db.setting.findUnique = origSetting;
    db.task.findFirstOrThrow = origTask;
    db.project.findMany = origProjFind;
    db.project.findUnique = origProjUnique;
    db.conversation.create = origConvCreate;
    db.conversation.update = origConvUpdate;
    db.message.create = origMsgCreate;
    db.$transaction = origTx;
    if (prevKey !== undefined) process.env.GROQ_API_KEY = prevKey;
    else delete process.env.GROQ_API_KEY;
    if (prevModel !== undefined) process.env.GROQ_MODEL = prevModel;
    else delete process.env.GROQ_MODEL;
    if (prevSvc !== undefined) process.env.AI_SERVICE_URL = prevSvc;
    else delete process.env.AI_SERVICE_URL;
  }
});
