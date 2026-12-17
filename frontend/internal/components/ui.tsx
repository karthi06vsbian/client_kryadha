import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { X, ChevronLeft, ChevronRight, Inbox, Plus } from "lucide-react";
import { type State, host, type Person, type Log, stamp } from "../lib/api";
export type Dialog = {
  kind: string;
  id?: number;
  refId?: number;
  value?: string;
};
export type Context = {
  d: State;
  open: (kind: string, id?: number, refId?: number, value?: string) => void;
  go: (page: string) => void;
  save: (path: string, data: unknown, method?: string) => Promise<void>;
  toast: (msg: string) => void;
  reload: () => void;
  person: (id?: number) => string;
  can: (s: string) => boolean;
};
export const C = createContext<Context>(null!);
export const usePortal = () => useContext(C);
export function Brand() {
  return (
    <div className="brand">
      <svg width="38" height="38" viewBox="0 0 40 40" fill="currentColor">
        <path d="M3 4h9v15L26 4h11L22 20l15 16H25L12 21v15H3z" />
        <path opacity=".52" d="M26 20l10-10v20z" />
      </svg>
      <div>
        KRYADHA<small>R&amp;D LABS</small>
      </div>
    </div>
  );
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const x = el.current!;
    x.showModal();
    return () => x.close();
  }, []);
  return (
    <dialog ref={el} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Avatar({ p }: { p: Person }) {
  return p.photo ? (
    <img alt="" className="avatar" src={host + "/api" + p.photo} />
  ) : (
    <span className={"avatar a" + (p.id % 5)}>
      {p.name
        .split(" ")
        .slice(0, 2)
        .map((v) => v[0])
        .join("")}
    </span>
  );
}
export function Badge({ value }: { value: string }) {
  return <span className={"badge " + value.replaceAll(" ", "")}>{value}</span>;
}
export function Progress({ n }: { n: number }) {
  return (
    <div className="flex gap-3 items-center">
      <div className="track">
        <div style={{ width: n + "%" }} />
      </div>
      <small>{n}%</small>
    </div>
  );
}
export function Empty({ text = "Nothing here yet" }: { text?: string }) {
  return (
    <div className="empty">
      <Inbox />
      {text}
    </div>
  );
}
export function Add({
  kind,
  label,
  refId,
}: {
  kind: string;
  label: string;
  refId?: number;
}) {
  const { open } = usePortal();
  return (
    <button className="primary" onClick={() => open(kind, undefined, refId)}>
      <Plus />
      {label}
    </button>
  );
}
export function Table({
  heads,
  rows,
  size = 10,
}: {
  heads: string[];
  rows: ReactNode[][];
  size?: number;
}) {
  const [p, set] = useState(0),
    max = Math.max(0, Math.ceil(rows.length / size) - 1),
    page = Math.min(p, max);
  if (!rows.length) return <Empty text="No matching records" />;
  return (
    <>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {heads.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(page * size, page * size + size).map((row, i) => (
              <tr key={i}>
                {row.map((x, j) => (
                  <td key={j}>{x}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {max > 0 && (
        <footer>
          <small>
            {page * size + 1}–{Math.min(rows.length, (page + 1) * size)} of{" "}
            {rows.length}
          </small>
          <button
            disabled={page === 0}
            onClick={() => set(page - 1)}
            aria-label="Previous"
          >
            <ChevronLeft />
          </button>
          <button
            disabled={page === max}
            onClick={() => set(page + 1)}
            aria-label="Next"
          >
            <ChevronRight />
          </button>
        </footer>
      )}
    </>
  );
}
export function History({ logs }: { logs: Log[] }) {
  const { person } = usePortal();
  return (
    <Table
      heads={["Activity", "By", "Details", "Time"]}
      rows={logs.map((l) => [
        l.action,
        person(l.actorId),
        l.detail ||
          (l.entity || "") + " " + (l.entityId || "") + " " + (l.ip || ""),
        stamp(l.createdAt),
      ])}
    />
  );
}
export function Tabs({
  tabs,
  value,
  set,
}: {
  tabs: string[];
  value: string;
  set: (s: string) => void;
}) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <button
          key={t}
          className={value === t ? "chosen" : ""}
          onClick={() => set(t)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
