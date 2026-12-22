import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { check, db, projectWhere, taskFor } from "./db.js";
import { id } from "./admin.js";

const DEFAULT_GUIDELINES = `
[P1] Required Patent Sections: Title, Field of Invention, Background & Prior Art, Summary, Brief Description of Drawings, Detailed Description, Claims, Abstract (~150 words max).
[P2] Reference Numerals: Use consistent component numerals (e.g. sensor (102)) across drawings, description, and claims.
[P3] Claims & Antecedent Basis: Introduce elements with "a/an" first, then "the/said"; avoid unbounded vague terms.
[P4] Reproducibility: Include concrete parameters, ranges, materials, and alternative embodiments.
[P5] Hygiene & IP: Never include secrets, API keys, raw PII, or TBD/TODO placeholders.
[P6] Portal Workflow: Save draft before clicking Submit work; Download Word exports DOCX.
`.trim();

const aiLimit = rateLimit({
  windowMs: 60000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many AI requests, please wait a moment" },
});

const chatBody = z.object({
  conversationId: id.optional(),
  taskId: id.optional(),
  message: z.string().trim().min(1).max(2000),
  draftExcerpt: z.string().max(12000).optional(),
});

export type ChatFetch = typeof fetch;
let fetchImpl: ChatFetch = fetch;
export function setAiFetch(fn: ChatFetch) {
  fetchImpl = fn;
}

let cachedFileGuidelines: string | null = null;
async function loadGuidelines(): Promise<string> {
  if (cachedFileGuidelines === null) {
    const candidates = [
      resolve(process.cwd(), "docs/patent-guidelines.md"),
      resolve(process.cwd(), "../docs/patent-guidelines.md"),
    ];
    for (const p of candidates) {
      try {
        cachedFileGuidelines = await readFile(p, "utf8");
        break;
      } catch {
        // try next path
      }
    }
    if (cachedFileGuidelines === null) {
      cachedFileGuidelines = DEFAULT_GUIDELINES;
    }
  }
  const extra = await db.setting
    .findUnique({ where: { key: "ai_guidelines" } })
    .catch(() => null);
  return extra?.value
    ? `${cachedFileGuidelines}\n\n## Additional Organization Guidelines\n${extra.value}`
    : cachedFileGuidelines;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 5000);
}

function aiConfig() {
  const provider = (process.env.AI_PROVIDER || "groq").trim().toLowerCase();
  const apiKey = (
    process.env.GROQ_API_KEY ||
    process.env.AI_API_KEY ||
    ""
  ).trim();
  const model = (
    process.env.GROQ_MODEL ||
    process.env.AI_MODEL ||
    "llama-3.3-70b-versatile"
  ).trim();
  const baseUrl = (
    process.env.AI_BASE_URL ||
    (provider === "groq"
      ? "https://api.groq.com/openai/v1/chat/completions"
      : "https://api.groq.com/openai/v1/chat/completions")
  ).trim();
  const rawServiceUrl = process.env.AI_SERVICE_URL;
  const serviceUrl =
    rawServiceUrl === undefined
      ? "http://127.0.0.1:8100"
      : rawServiceUrl.trim().toLowerCase() === "off"
        ? ""
        : rawServiceUrl.trim().replace(/\/+$/, "");
  return { provider, apiKey, model, baseUrl, serviceUrl };
}

type FastApiResponse = {
  intent: string;
  quick_verdict: string;
  step_by_step_plan?: string[];
  verified_references?: {
    source_type: string;
    document_title: string;
    section_ref: string;
  }[];
  follow_up_chips?: string[];
  provider_used?: string;
  blocked?: boolean;
  draft_check?: {
    word_count?: number;
    missing_sections?: string[];
    placeholders_found?: string[];
    has_secret_risk?: boolean;
  } | null;
};

function formatFastApiReply(data: FastApiResponse): string {
  const parts: string[] = [data.quick_verdict];
  if (data.step_by_step_plan?.length) {
    parts.push(
      data.step_by_step_plan.map((step, i) => `${i + 1}. ${step}`).join("\n"),
    );
  }
  if (data.verified_references?.length) {
    const refs = data.verified_references
      .slice(0, 4)
      .map((r) => `${r.document_title} (${r.section_ref})`)
      .join("; ");
    parts.push(`References: ${refs}`);
  }
  return parts.join("\n\n");
}

export const ai = Router();

ai.get("/ai/status", async (_req, res) => {
  const cfg = aiConfig();
  if (cfg.serviceUrl) {
    const healthRes = await fetchImpl(`${cfg.serviceUrl}/health`, {
      signal: AbortSignal.timeout(1500),
    }).catch(() => null);
    if (healthRes?.ok) {
      const health = (await healthRes.json().catch(() => null)) as {
        knowledge_chunks?: number;
        llm_configured?: boolean;
        llm_provider?: string;
      } | null;
      if (health) {
        res.json({
          configured: true,
          serviceConnected: true,
          knowledgeChunks: health.knowledge_chunks ?? 0,
          llmConfigured: Boolean(health.llm_configured || cfg.apiKey),
          provider: health.llm_provider || cfg.provider,
          model: cfg.model,
        });
        return;
      }
    }
  }
  res.json({
    configured: Boolean(cfg.apiKey),
    serviceConnected: false,
    llmConfigured: Boolean(cfg.apiKey),
    provider: cfg.provider,
    model: cfg.model,
  });
});

ai.get("/ai/conversations", async (req, res) => {
  const a = req.actor;
  const taskId = req.query.taskId ? id.parse(req.query.taskId) : undefined;
  if (taskId) await taskFor(a, taskId);
  const rows = await db.conversation.findMany({
    where: { userId: a.id, ...(taskId ? { taskId } : {}) },
    include: {
      message_conversation: {
        orderBy: { id: "asc" },
        take: 40,
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 10,
  });
  res.json(rows);
});

ai.post("/ai/chat", aiLimit, async (req, res) => {
  const a = req.actor;
  const body = chatBody.parse(req.body);
  const cfg = aiConfig();
  check(
    cfg.serviceUrl || cfg.apiKey,
    "AI assistant is not configured. Start ai-service (port 8100) or set GROQ_API_KEY in backend/.env.",
    503,
  );

  const task = body.taskId ? await taskFor(a, body.taskId) : null;
  const ensureConversation = async () =>
    body.conversationId
      ? db.conversation.findFirstOrThrow({
          where: { id: body.conversationId, userId: a.id },
          include: {
            message_conversation: {
              orderBy: { id: "desc" },
              take: 6,
            },
          },
        })
      : db.conversation.create({
          data: {
            userId: a.id,
            taskId: task?.id ?? null,
            title: (task?.title || body.message).slice(0, 120),
          },
          include: {
            message_conversation: {
              orderBy: { id: "desc" },
              take: 6,
            },
          },
        });

  if (cfg.serviceUrl) {
    const assignedProjects = a.global
      ? []
      : await db.project
          .findMany({ where: projectWhere(a), select: { name: true, code: true } })
          .then((rows) => rows.flatMap((p) => [p.name, p.code]))
          .catch(() => [] as string[]);
    const taskProject = task?.projectId
      ? await db.project
          .findUnique({ where: { id: task.projectId }, select: { name: true } })
          .catch(() => null)
      : null;

    const fastRes = await fetchImpl(`${cfg.serviceUrl}/ai/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: body.message,
        user_id: String(a.id),
        role: a.role,
        project_id: taskProject?.name ?? undefined,
        assigned_projects: assignedProjects,
        draft_excerpt: body.draftExcerpt,
        task_title: task?.title,
        task_requirements: task?.requirements,
        use_llm: true,
      }),
      signal: AbortSignal.timeout(15000),
    }).catch(() => null);

    if (fastRes?.ok) {
      const fastData = (await fastRes.json().catch(() => null)) as FastApiResponse | null;
      if (fastData?.quick_verdict) {
        const conversation = await ensureConversation();
        const reply = formatFastApiReply(fastData);
        await db.$transaction([
          db.message.create({
            data: {
              conversationId: conversation.id,
              role: "user",
              content: body.message,
            },
          }),
          db.message.create({
            data: {
              conversationId: conversation.id,
              role: "assistant",
              content: reply,
            },
          }),
          db.conversation.update({
            where: { id: conversation.id },
            data: { updatedAt: new Date() },
          }),
        ]);
        res.json({
          conversationId: conversation.id,
          reply,
          provider: fastData.provider_used || "ai-service",
          model: cfg.model,
          structured: fastData,
        });
        return;
      }
    }
  }

  check(
    cfg.apiKey,
    "AI assistant is not configured. Start ai-service (port 8100) or set GROQ_API_KEY in backend/.env.",
    503,
  );

  const [guidelines, conversation] = await Promise.all([
    loadGuidelines(),
    ensureConversation(),
  ]);

  const history = [...conversation.message_conversation]
    .reverse()
    .map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: m.content,
    }));

  const taskBlock = task
    ? `\n\nActive Task Context:\n- Title: ${task.title}\n- Mode: ${task.mode}\n- Requirements: ${task.requirements.slice(0, 1500)}`
    : "";
  const draftText = body.draftExcerpt ? stripHtml(body.draftExcerpt) : "";
  const draftBlock = draftText
    ? `\n\nCurrent Draft Excerpt:\n${draftText}`
    : "";

  const systemPrompt = `You are KRYADHA's internal R&D & Patent Documentation Assistant.
Follow this strict two-tier rule:
1. Ground your answer in KRYADHA's Reference Guidelines and Active Task Context below whenever applicable, and cite rule IDs like [P1], [P2], etc.
2. If the user's question is NOT covered in KRYADHA's Reference Guidelines, answer helpfully using your general knowledge and clearly label that section: "[General LLM Guidance — not in KRYADHA guidelines]".
3. Keep answers concise, structured, and practical for drafting patent/R&D documentation. Never invent company policies.

KRYADHA Reference Guidelines:
${guidelines}${taskBlock}${draftBlock}`;

  const upstream = await fetchImpl(cfg.baseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.2,
      max_tokens: 900,
      messages: [
        { role: "system", content: systemPrompt },
        ...history,
        { role: "user", content: body.message },
      ],
    }),
    signal: AbortSignal.timeout(30000),
  }).catch(() => null);

  check(upstream?.ok, "AI provider request failed", 502);
  const payload = (await upstream.json().catch(() => null)) as {
    choices?: { message?: { content?: string } }[];
  } | null;
  const reply = payload?.choices?.[0]?.message?.content?.trim();
  check(reply, "Empty response from AI provider", 502);

  await db.$transaction([
    db.message.create({
      data: {
        conversationId: conversation.id,
        role: "user",
        content: body.message,
      },
    }),
    db.message.create({
      data: {
        conversationId: conversation.id,
        role: "assistant",
        content: reply,
      },
    }),
    db.conversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    }),
  ]);

  res.json({
    conversationId: conversation.id,
    reply,
    provider: cfg.provider,
    model: cfg.model,
  });
});
