import { useEffect, useRef, useState } from "react";
import Editor, { loader } from "@monaco-editor/react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { api, type Detail, stamp } from "../lib/api";
import { Files, ReadOnly, useDetail } from "./Task";
import { AiAssistant } from "./AiAssistant";
import { usePortal } from "./ui";
loader.config({ paths: { vs: "/monaco/vs" } });
export function Rich({
  words,
  initial,
  change,
}: {
  initial: string;
  words?: (n: number) => void;
  change: (s: string) => void;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      TableKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: initial,
    onCreate: ({ editor }) =>
      words?.(editor.getText().match(/\S+/g)?.length ?? 0),
    onUpdate: ({ editor }) => {
      change(editor.getHTML());
      words?.(editor.getText().match(/\S+/g)?.length ?? 0);
    },
  });
  if (!editor) return <div className="skeleton" />;
  const cmd = () => editor.chain().focus();
  const ops: Record<string, () => unknown> = {
    H1: () => cmd().toggleHeading({ level: 1 }).run(),
    H2: () => cmd().toggleHeading({ level: 2 }).run(),
    Bold: () => cmd().toggleBold().run(),
    Italic: () => cmd().toggleItalic().run(),
    Underline: () => cmd().toggleUnderline().run(),
    List: () => cmd().toggleBulletList().run(),
    Numbered: () => cmd().toggleOrderedList().run(),
    Table: () =>
      cmd().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    Link: () => {
      const href = prompt("HTTPS URL");
      if (href?.startsWith("https://")) cmd().setLink({ href }).run();
    },
    Left: () => cmd().setTextAlign("left").run(),
    Center: () => cmd().setTextAlign("center").run(),
    Right: () => cmd().setTextAlign("right").run(),
    Code: () => cmd().toggleCodeBlock().run(),
    Undo: () => cmd().undo().run(),
    Redo: () => cmd().redo().run(),
  };
  return (
    <>
      <div className="tools">
        {Object.entries(ops).map(([name, fn]) => (
          <button key={name} onClick={fn}>
            {name}
          </button>
        ))}
      </div>
      <EditorContent editor={editor} className="rich" />
    </>
  );
}
export default function Workspace({ id }: { id: number }) {
  const { data, error } = useDetail(id);
  if (error) return <p>{error.message}</p>;
  return data ? <Board key={data.id} t={data} /> : <div className="skeleton" />;
}
function Board({ t }: { t: Detail }) {
  const { d, open, reload, go, toast } = usePortal(),
    path = "/tasks/" + t.id;
  const [full, expand] = useState(false),
    [msg, status] = useState("Saved"),
    [summary, set] = useState(""),
    [preview, view] = useState<string>(),
    [language, lang] = useState(t.document?.language || "typescript");
  const [percent, update] = useState(t.progress),
    [generation, reset] = useState(0);
  const draft = useRef({
      content: t.document?.content || "",
      revision: t.document?.revision || 0,
      language,
    }),
    dirty = useRef(false),
    saving = useRef(false);
  const own =
    d.me.id === t.assigneeId &&
    !["Under Review", "Completed"].includes(t.status);
  function change(content: string) {
    draft.current.content = content;
    dirty.current = true;
    status("Unsaved");
  }
  async function persist(
    kind = "document",
    correctionId?: number,
    keepalive = false,
  ) {
    if (!own || saving.current) return false;
    if (!dirty.current && kind === "document") return true;
    saving.current = true;
    status("Saving…");
    const snapshot = { ...draft.current };
    try {
      const data = await api<{ revision: number }>(
        path + "/" + kind,
        { ...snapshot, message: summary, correctionId },
        kind === "document" ? "PUT" : "POST",
        true,
        keepalive,
      );
      draft.current.revision = data.revision;
      dirty.current =
        draft.current.content !== snapshot.content ||
        draft.current.language !== snapshot.language;
      status(dirty.current ? "Unsaved" : "Saved · v" + data.revision);
      if (kind !== "document") {
        reload();
        window.dispatchEvent(new Event("sync-task"));
      }
      return true;
    } catch (e) {
      status("Save failed · " + (e as Error).message);
      return false;
    } finally {
      saving.current = false;
    }
  }
  const saver = useRef(persist);
  saver.current = persist;
  const last = useRef(0);
  useEffect(() => {
    const n = t.corrections.at(-1)?.id || 0;
    if (n > last.current && dirty.current) void saver.current();
    last.current = n;
  }, [t.corrections]);
  useEffect(() => {
    const interval = setInterval(() => void saver.current(), 20000);
    const flush = () => {
      if (dirty.current) void saver.current("document", undefined, true);
    };
    const before = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        flush();
      }
    };
    const hide = () => {
      if (document.hidden) flush();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", before);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", before);
      if (dirty.current) void saver.current();
    };
  }, []);
  return (
    <>
      <div className="heading">
        <div className="eyebrow">
          {t.mode} WORKSPACE · {t.status}
        </div>
        <h1>{t.title}</h1>
        <p>{t.requirements}</p>
        <button className="link" onClick={() => open("taskDetail", t.id)}>
          Discussion & details
        </button>
      </div>
      {t.corrections
        .filter((c) => c.status !== "Applied")
        .map((c) => (
          <section key={c.id}>
            <h3>Reviewed · Apply this correction</h3>
            <p>{c.message}</p>
            <div className="actions">
              {c.status === "Sent" && (
                <button
                  onClick={async () => {
                    try {
                      await api("/corrections/" + c.id + "/ack", {});
                      window.dispatchEvent(new Event("sync-task"));
                    } catch (e) {
                      toast((e as Error).message);
                    }
                  }}
                >
                  Acknowledge
                </button>
              )}
              <button
                className="outline"
                disabled={!own}
                onClick={() => persist("apply", c.id)}
              >
                Snapshot & apply manually
              </button>
            </div>
          </section>
        ))}
      <section className={full ? "fullscreen" : ""}>
        <header>
          <b role="status">{own ? msg : "Read only"}</b>
          <div className="actions">
            <button onClick={() => expand(!full)}>
              {full ? "Exit fullscreen" : "Fullscreen"}
            </button>
            {own && (
              <button className="primary" onClick={() => persist()}>
                Save
              </button>
            )}
          </div>
        </header>
        {!own ? (
          <ReadOnly
            code={t.mode === "CODE"}
            content={t.document?.content || ""}
          />
        ) : t.mode === "CODE" ? (
          <>
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => {
                lang(e.target.value);
                draft.current.language = e.target.value;
                change(draft.current.content);
              }}
            >
              {[
                "typescript",
                "javascript",
                "python",
                "java",
                "cpp",
                "sql",
                "html",
                "css",
                "json",
                "markdown",
                "plaintext",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <Editor
              key={generation}
              height={full ? "80vh" : "52vh"}
              theme={d.me.theme === "dark" ? "vs-dark" : "light"}
              language={language}
              defaultValue={draft.current.content}
              onChange={(s) => change(s || "")}
              options={{
                automaticLayout: true,
                minimap: { enabled: false },
                fontSize: 14,
                wordWrap: "on",
                formatOnPaste: true,
              }}
            />
          </>
        ) : (
          <Rich
            key={generation}
            initial={draft.current.content}
            change={change}
          />
        )}
      </section>
      <section>
        <h2>Versions</h2>
        <select
          aria-label="Version history"
          defaultValue=""
          onChange={async (e) => {
            if (!e.target.value) return view(undefined);
            try {
              view(
                (
                  await api<{ content: string }>(
                    path + "/versions/" + e.target.value,
                  )
                ).content,
              );
            } catch (e) {
              toast((e as Error).message);
            }
          }}
        >
          <option value="">Select a snapshot</option>
          {t.document?.version_document.map((v) => (
            <option key={v.id} value={v.id}>
              v{v.revision} · {v.reason} · {stamp(v.createdAt)}
            </option>
          ))}
        </select>
        {preview !== undefined && (
          <>
            <ReadOnly code={t.mode === "CODE"} content={preview} />
            {own && (
              <button
                className="outline"
                onClick={async () => {
                  if (
                    confirm("Restore this snapshot as your next draft?") &&
                    (await persist())
                  ) {
                    change(preview);
                    reset((g) => g + 1);
                    view(undefined);
                  }
                }}
              >
                Restore to editor
              </button>
            )}
          </>
        )}
        <Files taskId={t.id} editable={own} />
        {own && (
          <>
            <div className="filters">
              <label>
                Progress %
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={percent}
                  onChange={(e) => update(+e.target.value)}
                />
              </label>
              {["In Progress", "Blocked"].map((s) => (
                <button
                  key={s}
                  className="outline"
                  onClick={async () => {
                    try {
                      await api(
                        path,
                        { status: s, progress: percent },
                        "PATCH",
                      );
                      toast("Updated");
                      reload();
                    } catch (e) {
                      toast((e as Error).message);
                    }
                  }}
                >
                  {s === "Blocked" ? "Mark blocked" : "Update progress"}
                </button>
              ))}
            </div>
            <textarea
              placeholder="Submission summary"
              value={summary}
              onChange={(e) => set(e.target.value)}
            />
            <button
              className="primary"
              disabled={!summary.trim()}
              onClick={async () => {
                if (
                  confirm("Submit this version for review?") &&
                  (await persist("submit"))
                )
                  go("tasks");
              }}
            >
              Submit work
            </button>
          </>
        )}
      </section>
      <AiAssistant taskId={t.id} getDraft={() => draft.current.content} />
    </>
  );
}
