import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, host } from "../lib/api";
import { usePortal } from "./ui";

export function DriveSettings() {
  const { toast } = usePortal();
  const { data, refetch, error } = useQuery({
    queryKey: ["drive-status"],
    refetchInterval: 30000,
    queryFn: () =>
      api<{
        configured: boolean;
        pendingCount: number;
        folderId?: string;
        redirect_uri: string;
      }>("/drive/status"),
  });
  const [busy, set] = useState(false);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (!query.has("state")) return;
    history.replaceState(history.state, "", location.pathname);
    const code = query.get("code");
    if (!code) {
      toast("Drive connection cancelled.");
      return;
    }
    set(true);
    api("/drive/finish", { code, state: query.get("state") })
      .then(() => {
        toast("Company Drive connected");
        void refetch();
      })
      .catch((e) => toast(e.message))
      .finally(() => set(false));
  }, []);
  async function connect() {
    set(true);
    try {
      location.assign((await api<{ url: string }>("/drive/start", {})).url);
    } catch (e) {
      toast((e as Error).message);
      set(false);
    }
  }
  return (
    <section>
      <h2>Company Google Drive</h2>
      <p>
        Connect a private company folder for worker drafts, task and project
        files, profile photos and client attachments. Uploads stay in the
        database until Drive verifies each copy. Keep the folder private and
        leave uploaded files unchanged so portal downloads keep working.
      </p>
      {data && (
        <p role="status">
          {data.configured && data.folderId
            ? "Drive linked"
            : "Drive not connected"}
          {" · "}
          {data.pendingCount} pending sync
        </p>
      )}
      {error && <p>{error.message}</p>}
      {data && !data.configured && (
        <p>
          Setup required. Enable Google Drive API and configure the web OAuth
          client on the server. Authorized redirect URI{" "}
          <code style={{ overflowWrap: "anywhere" }}>{data.redirect_uri}</code>
        </p>
      )}
      {data?.folderId && (
        <p>
          <a
            className="link"
            href={
              "https://drive.google.com/drive/folders/" +
              encodeURIComponent(data.folderId)
            }
            target="_blank"
            rel="noreferrer"
          >
            Open company folder ↗
          </a>
        </p>
      )}
      {data?.configured && (
        <button className="primary" disabled={busy} onClick={connect}>
          {busy
            ? "Connecting…"
            : data.folderId
              ? "Reconnect Google Drive"
              : "Connect Google Drive"}
        </button>
      )}
    </section>
  );
}

type Archive = {
  connected: boolean;
  files: { id: number; name: string; expiresAt: string }[];
};
export function DriveFiles({
  revision,
  ready,
}: {
  revision: number;
  ready: boolean;
}) {
  const { d, toast } = usePortal();
  const [busy, set] = useState(false);
  const { data, error, refetch } = useQuery({
    queryKey: ["drive-files", d.me.id],
    queryFn: () => api<Archive>("/drive/files"),
    refetchInterval: 30000,
  });
  async function archive() {
    set(true);
    try {
      await api("/drive/save", { revision });
      toast("Saved to company Drive");
      await refetch();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <section>
      <div className="docbar">
        <h2>Saved Word files</h2>
        {data?.connected && (
          <button
            className="primary"
            onClick={archive}
            disabled={!ready || busy || !revision}
          >
            {busy ? "Uploading…" : "Save to Drive"}
          </button>
        )}
      </div>
      {error && (
        <button className="link" onClick={() => refetch()}>
          Retry loading saved files
        </button>
      )}
      {data && !data.connected && (
        <p>Company Drive setup pending. Your draft stays saved here.</p>
      )}
      <p>
        When connected, your draft syncs automatically to one Word document.
        Save to Drive creates an extra snapshot. Website snapshot downloads
        expire after 7 days.
      </p>
      {data?.files.map((f) => (
        <div key={f.id} className="docbar">
          <a
            style={{ overflowWrap: "anywhere" }}
            className="link"
            href={host + "/api/drive/files/" + f.id}
          >
            {f.name}
          </a>
          <small>
            Auto-delete from website ·{" "}
            {new Date(f.expiresAt).toLocaleString("en-IN")}
          </small>
        </div>
      ))}
    </section>
  );
}
