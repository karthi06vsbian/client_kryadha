import { useEffect, useState } from "react";
import { Sparkles, Send, ChevronDown, ChevronUp } from "lucide-react";
import { api } from "../lib/api";

type ChatMessage = { id: string | number; role: string; content: string };
type Conversation = {
  id: number;
  title: string;
  message_conversation: ChatMessage[];
};
type AiStatus = { configured: boolean; provider: string; model: string };

const PROMPTS = [
  "What sections are required for a patent disclosure?",
  "How should I write claims and antecedent basis?",
  "How do I number figures and reference numerals?",
  "What should never be included before submitting?",
];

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
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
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
    setMessages((prev) => [
      ...prev,
      { id: "u-" + Date.now(), role: "user", content: q },
    ]);
    try {
      const res = await api<{
        conversationId: number;
        reply: string;
      }>("/ai/chat", {
        conversationId,
        taskId,
        message: q,
        draftExcerpt: getDraft?.(),
      });
      setConversationId(res.conversationId);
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
              · {status.provider.toUpperCase()} ({status.model})
            </small>
          )}
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        {open && status && !status.configured && (
          <small style={{ color: "var(--danger)" }}>
            Set GROQ_API_KEY in backend/.env to enable live replies
          </small>
        )}
      </div>
      {open && (
        <>
          <div className="ai-chips">
            {PROMPTS.map((p) => (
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
              placeholder="Ask about patent structure, claims, numerals, or guidelines..."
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
