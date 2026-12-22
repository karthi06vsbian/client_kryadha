import { useEffect, useState } from "react";
import { Sparkles, Send, ChevronDown, ChevronUp, FileCheck2 } from "lucide-react";
import { api } from "../lib/api";

type ChatMessage = { id: string | number; role: string; content: string };
type Conversation = {
  id: number;
  title: string;
  message_conversation: ChatMessage[];
};
type AiStatus = {
  configured: boolean;
  serviceConnected?: boolean;
  knowledgeChunks?: number;
  llmConfigured?: boolean;
  provider: string;
  model: string;
};
type LocalDraftScan = {
  words: number;
  missing: string[];
  placeholders: number;
};

const DEFAULT_PROMPTS = [
  "What sections are required for a patent disclosure?",
  "How should I write claims and antecedent basis?",
  "Check my live draft against patent rules",
  "What should never be included before submitting?",
];

const SECTION_CHECKS: [string, RegExp][] = [
  ["Title", /\btitle\b/i],
  ["Field", /\bfield\b/i],
  ["Background", /\b(background|prior\s+art)\b/i],
  ["Summary", /\bsummary\b/i],
  ["Drawings", /\b(brief\s+description|drawings?|fig\.)\b/i],
  ["Detailed Description", /\bdetailed\s+description\b/i],
  ["Claims", /\bclaims?\b/i],
  ["Abstract", /\babstract\b/i],
];

function scanDraftLocally(raw: string): LocalDraftScan {
  const plain = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!plain) return { words: 0, missing: SECTION_CHECKS.map(([k]) => k), placeholders: 0 };
  const words = plain.match(/\S+/g)?.length ?? 0;
  const missing = SECTION_CHECKS.filter(([, re]) => !re.test(plain)).map(([k]) => k);
  const placeholders = plain.match(/\b(TBD|TODO|FIXME)\b|\[insert[^\]]*\]|\?\?\?/gi)?.length ?? 0;
  return { words, missing, placeholders };
}

export function AiAssistant({
  taskId,
  getDraft,
}: {
  taskId?: number;
  getDraft?: () => string;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<AiStatus>();
  const [conversationId, setConversationId] = useState<number>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chips, setChips] = useState<string[]>(DEFAULT_PROMPTS);
  const [localScan, setLocalScan] = useState<LocalDraftScan | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
    if (getDraft) setLocalScan(scanDraftLocally(getDraft()));
    api<AiStatus>("/ai/status")
      .then(setStatus)
      .catch(() => {});
    api<Conversation[]>(
      "/ai/conversations" + (taskId ? `?taskId=${taskId}` : ""),
    )
      .then((rows) => {
        if (rows[0]) {
          setConversationId(rows[0].id);
          setMessages(rows[0].message_conversation);
        }
      })
      .catch(() => {});
  }, [open, taskId]);

  async function ask(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setErr("");
    setBusy(true);
    setInput("");
    const currentDraft = getDraft?.();
    if (currentDraft !== undefined) setLocalScan(scanDraftLocally(currentDraft));
    setMessages((prev) => [
      ...prev,
      { id: "u-" + Date.now(), role: "user", content: q },
    ]);
    try {
      const res = await api<{
        conversationId: number;
        reply: string;
        structured?: { follow_up_chips?: string[] };
      }>("/ai/chat", {
        conversationId,
        taskId,
        message: q,
        draftExcerpt: currentDraft,
      });
      setConversationId(res.conversationId);
      if (res.structured?.follow_up_chips?.length) {
        setChips(res.structured.follow_up_chips);
      }
      setMessages((prev) => [
        ...prev,
        { id: "a-" + Date.now(), role: "assistant", content: res.reply },
      ]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ai-drawer">
      <div className="between">
        <button className="link" onClick={() => setOpen(!open)}>
          <Sparkles size={16} />
          <strong>Patent &amp; Docs AI Assistant</strong>
          {status && (
            <small>
              ·{" "}
              {status.serviceConnected
                ? `AI Engine (${status.knowledgeChunks ?? 0} sections)`
                : `${status.provider.toUpperCase()} (${status.model})`}
            </small>
          )}
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        {open && getDraft && (
          <button
            className="outline"
            type="button"
            disabled={busy}
            onClick={() => {
              setLocalScan(scanDraftLocally(getDraft()));
              void ask("Check my live draft against KRYADHA patent rules and point out missing sections or issues.");
            }}
          >
            <FileCheck2 size={14} /> Check live draft
          </button>
        )}
      </div>
      {open && (
        <>
          {status && !status.configured && (
            <small style={{ color: "var(--danger)", display: "block", marginTop: 6 }}>
              Start ai-service (port 8100) or set GROQ_API_KEY in backend/.env to enable replies.
            </small>
          )}
          {localScan && localScan.words > 0 && (
            <small style={{ color: "var(--soft)", display: "block", marginTop: 6 }}>
              Live editor check (0 tokens): {localScan.words} words
              {localScan.missing.length
                ? ` · Missing [P1]: ${localScan.missing.slice(0, 4).join(", ")}${localScan.missing.length > 4 ? ` +${localScan.missing.length - 4}` : ""}`
                : " · All 8 [P1] sections detected"}
              {localScan.placeholders > 0
                ? ` · ${localScan.placeholders} TBD/TODO placeholder(s)`
                : ""}
            </small>
          )}
          <div className="ai-chips">
            {chips.map((p) => (
              <button key={p} disabled={busy} onClick={() => void ask(p)}>
                {p}
              </button>
            ))}
          </div>
          {messages.length > 0 && (
            <div className="ai-messages">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`ai-msg ${m.role === "user" ? "user" : "assistant"}`}
                >
                  {m.content}
                </div>
              ))}
            </div>
          )}
          {err && <p style={{ color: "var(--danger)", margin: "6px 0" }}>{err}</p>}
          <form
            className="ai-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(input);
            }}
          >
            <input
              placeholder="Ask about your live draft, patent structure, claims, or live trackers..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={busy}
            />
            <button className="primary" type="submit" disabled={busy || !input.trim()}>
              <Send size={15} /> {busy ? "Thinking…" : "Ask"}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
