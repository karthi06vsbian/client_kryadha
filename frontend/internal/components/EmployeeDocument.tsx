import { DriveFiles } from "./Drive";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileText, Eye, Save } from "lucide-react";
import { api, stamp } from "../lib/api";
import { usePortal } from "./ui";
import { Rich } from "./Workspace";
import { AiAssistant } from "./AiAssistant";

type Draft = { content: string; revision: number; updatedAt: string | null };
export default function EmployeeDocument({ employee }: { employee?: number }) {
  const { d } = usePortal();
  const owner = employee ?? d.me.id;
  const path = "/drafts/" + owner;
  const initial = useRef(true);
  const { data, error, refetch } = useQuery<Draft>({
    queryKey: ["employee-document", d.me.id, owner],
    gcTime: 0,
    queryFn: async () => {
      const row = await api<Draft>(
        path + (employee && initial.current ? "?open=1" : ""),
      );
      initial.current = false;
      return row;
    },
    refetchInterval: employee ? 5000 : false,
    refetchOnReconnect: !!employee,
  });
  useEffect(() => {
    if (!employee) return;
    const changed = (event: Event) => {
      if ((event as CustomEvent).detail === owner)
        void refetch({ cancelRefetch: false });
    };
    window.addEventListener("draft-change", changed);
    return () => window.removeEventListener("draft-change", changed);
  }, [employee, owner, refetch]);
  if (error && (employee || !data))
    return (
      <div className="pad">
        <p>{error.message}</p>
        <button onClick={() => refetch()}>Retry</button>
      </div>
    );
  if (!data) return <div className="skeleton" />;
  if (employee)
    return (
      <div className="pad manuscript">
        <div className="actions">
          <Eye size={17} />
          <strong>Live · Read only</strong>
          <small>
            {data.updatedAt
              ? "Updated " + stamp(data.updatedAt)
              : "No saved text yet"}
          </small>
        </div>
        <div
          className="rich preview"
          dangerouslySetInnerHTML={{ __html: data.content }}
        />
      </div>
    );
  return <Writer initial={data} path={path} />;
}

function Writer({ initial, path }: { initial: Draft; path: string }) {
  const { toast, go } = usePortal();
  const state = useRef({
    ...initial,
    dirty: false,
    busy: false,
    timer: 0,
    limit: 0,
    conflict: false,
  }).current;
  const [status, set] = useState(
    initial.updatedAt ? "Saved" : "Ready to write",
  );
  const [savedBytes, setSavedBytes] = useState(
    () => new Blob([initial.content]).size,
  );
  const [savedAt, setSavedAt] = useState(initial.updatedAt);
  function manualSave() {
    if (state.busy || state.conflict) return;
    if (!state.dirty && state.revision > 0) {
      toast("All changes are saved on the website.");
      return;
    }
    state.dirty = true;
    void flush();
  }
  const [failed, fail] = useState(false);
  const [exporting, exportState] = useState(false);
  const [words, count] = useState<number>();
  function clear() {
    window.clearTimeout(state.timer);
    window.clearTimeout(state.limit);
    state.limit = 0;
  }
  async function flush(leaving = false) {
    if (!state.dirty || state.busy || state.conflict) return;
    clear();
    const { content, revision } = state;
    state.busy = true;
    set("Saving…");
    let success = false;
    try {
      const row = await api<{
        revision: number;
        updatedAt: string;
        bytes: number;
      }>(
        path,
        { content, revision },
        "PUT",
        true,
        leaving && new Blob([content]).size < 45000,
      );
      state.revision = row.revision;
      setSavedBytes(row.bytes);
      setSavedAt(row.updatedAt);
      state.dirty = state.content !== content;
      success = true;
      fail(false);
      set(state.dirty ? "Editing…" : "Saved");
    } catch (e) {
      const reason = (e as Error).message;
      state.conflict = reason.includes("Another tab");
      fail(true);
      set("Not saved · " + reason);
    } finally {
      state.busy = false;
      if (success && state.dirty) void flush(leaving);
    }
  }
  function change(content: string) {
    state.content = content;
    state.dirty = true;
    if (state.conflict) return;
    set("Editing…");
    window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => void flush(), 600);
    if (!state.limit) state.limit = window.setTimeout(() => void flush(), 1000);
  }
  useEffect(() => {
    const save = () => void flush();
    const hide = () => {
      if (document.hidden) void flush(true);
    };
    const warn = (e: BeforeUnloadEvent) => {
      if (state.dirty) {
        void flush(true);
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        manualSave();
      }
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("online", save);
    window.addEventListener("keydown", shortcut);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clear();
      void flush(true);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("online", save);
      window.removeEventListener("keydown", shortcut);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  async function download() {
    exportState(true);
    try {
      const blob = await api<Blob>(path + "/word", { content: state.content });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "Workspace.docx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      exportState(false);
    }
  }
  return (
    <div className="manuscript">
      <div className="docbar">
        <div>
          <h1>Workspace</h1>
          <p>Write here. Your admin can read this document live.</p>
        </div>
        <div className="actions">
          <button className="outline" onClick={() => go("tasks")}>
            My tasks
          </button>
          <button
            className="primary"
            onClick={manualSave}
            disabled={state.busy || state.conflict}
          >
            <Save size={16} />
            Save
          </button>
          <button className="outline" disabled={exporting} onClick={download}>
            <Download size={16} />
            {exporting ? "Preparing…" : "Download Word"}
          </button>
        </div>
      </div>
      <section>
        <div className="docbar">
          <div className="actions">
            <FileText size={18} />
            <strong>Workspace.docx</strong>
          </div>
          <small role="status">{status}</small>
          {failed && !state.conflict && (
            <button className="link" onClick={() => void flush()}>
              Retry save
            </button>
          )}
        </div>
        <Rich initial={initial.content} change={change} words={count} />
        <small>
          {words ?? 0} words · Autosave on
          {savedAt && (
            <>
              {" "}
              · Saved on website at {new Date(
                savedAt,
              ).toLocaleTimeString()} ·{" "}
              {savedBytes < 1000
                ? savedBytes + " B"
                : (savedBytes / 1000).toFixed(1) + " KB"}
            </>
          )}
        </small>
      </section>
      <DriveFiles
        revision={state.revision}
        ready={status === "Saved" && !state.dirty && !state.busy && !!words}
      />
      <AiAssistant getDraft={() => state.content} />
    </div>
  );
}
