"use client";
import { useEffect, useState, useMemo, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { io } from "socket.io-client";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Users,
  Network,
  KeyRound,
  Settings2,
  ShieldCheck,
  History,
  FolderKanban,
  ListChecks,
  Monitor,
  ClipboardCheck,
  CalendarDays,
  ChartNoAxesColumn,
  Medal,
  Bell,
  LogOut,
  Search,
  Menu,
  UserRound,
  PanelTop,
  ChevronRight,
  X,
} from "lucide-react";
import { api, host, home, nice, type State } from "../../lib/api";
import {
  C,
  Brand,
  Avatar,
  type Context,
  type Dialog,
} from "../../components/ui";
import { Login } from "../../components/Login";
import { Pages } from "../../components/Pages";
import { Forms } from "../../components/Forms";
const EmployeeDocument = dynamic(
  () => import("../../components/EmployeeDocument"),
  { ssr: false },
);
const Workspace = dynamic(() => import("../../components/Workspace"), {
  ssr: false,
  loading: () => <div className="skeleton" />,
});
const nav = {
  dashboard: LayoutDashboard,
  members: Users,
  organization: Users,
  teams: Network,
  roles: ShieldCheck,
  credentials: KeyRound,
  projects: FolderKanban,
  tasks: ListChecks,
  workspace: PanelTop,
  supervision: Monitor,
  reviews: ClipboardCheck,
  schedule: CalendarDays,
  performance: ChartNoAxesColumn,
  certificates: Medal,
  notifications: Bell,
  activity: History,
  settings: Settings2,
  profile: UserRound,
};
type Page = keyof typeof nav;
export default function App() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false, refetchOnWindowFocus: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <Shell />
    </QueryClientProvider>
  );
}
function Offline() {
  useEffect(() => {
    function retry(event: MessageEvent) {
      if (event.origin === location.origin && event.data === "kryadha-retry")
        location.reload();
    }
    window.addEventListener("message", retry);
    return () => window.removeEventListener("message", retry);
  }, []);
  return (
    <iframe
      title="Connection lost"
      src="/offline.html"
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        border: 0,
      }}
    />
  );
}
function Shell() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  const path = usePathname(),
    router = useRouter(),
    [, root, sub, extra] = path.split("/");
  const [message, toast] = useState(""),
    [modal, show] = useState<Dialog>(),
    [drawer, toggle] = useState(false),
    [search, setSearch] = useState(""),
    [q, query] = useState(""),
    [expired, expire] = useState(false);
  const {
    data: user,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["me"],
    networkMode: "always",
    queryFn: () =>
      api<{ role: string; path: string; force: boolean }>("/auth/me"),
  });
  const {
    data: d,
    refetch,
    error: err,
  } = useQuery({
    queryKey: ["portal"],
    networkMode: "always",
    queryFn: () => api<State>("/state"),
    enabled: !!user && !user.force && !expired,
    refetchInterval: 30000,
  });
  const lastNotification = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!d) return;
    const latest = d.notifications[0];
    if (
      latest &&
      !latest.seen &&
      d.me.alerts &&
      lastNotification.current !== undefined &&
      latest.id > lastNotification.current
    )
      toast(latest.title);
    lastNotification.current = latest?.id ?? 0;
  }, [d]);
  const reload = () => {
    void refetch();
  };
  const taskId = root === "workspace" && Number(sub) ? Number(sub) : undefined;
  const current = useRef(taskId);
  current.current = taskId;
  const [socketStatus, status] = useState(false);
  useEffect(() => {
    const fn = () => expire(true);
    window.addEventListener("expired", fn);
    return () => window.removeEventListener("expired", fn);
  }, []);
  useEffect(() => {
    if (user && !root) router.replace(user.path);
  }, [user, root, router]);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => toast(""), 4000);
      return () => clearTimeout(t);
    }
  }, [message]);
  useEffect(() => {
    const t = setTimeout(() => query(search.trim().toLowerCase()), 180);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    document.documentElement.dataset.theme = d?.me.theme || "system";
  }, [d?.me.theme]);
  const socket = useMemo(
    () => io(host, { autoConnect: false, withCredentials: true }),
    [],
  );
  useEffect(() => {
    if (!d?.me.id || expired) return;
    let last = 0,
      timeout: ReturnType<typeof setTimeout>;
    const send = () => {
      if (socket.connected && Date.now() - last > 12000) {
        socket.emit("activity", current.current || null);
        last = Date.now();
      }
    };
    const changed = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        reload();
        window.dispatchEvent(new Event("sync-task"));
      }, 300);
    };
    socket
      .on("connect", () => {
        status(true);
        last = 0;
        send();
      })
      .on("disconnect", () => status(false))
      .on("draft-changed", (id: number) =>
        window.dispatchEvent(new CustomEvent("draft-change", { detail: id })),
      )
      .on("invalidate", changed)
      .connect();
    window.addEventListener("pointerdown", send);
    window.addEventListener("keydown", send);
    return () => {
      clearTimeout(timeout);
      socket.off().disconnect();
      window.removeEventListener("pointerdown", send);
      window.removeEventListener("keydown", send);
    };
  }, [d?.me.id, expired, socket]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (socket.connected) socket.emit("activity", taskId || null);
    }, 900);
    return () => clearTimeout(t);
  }, [taskId, socket]);
  if (isLoading) return <div className="skeleton" />;
  if (error instanceof TypeError || (!d && err instanceof TypeError))
    return <Offline />;
  if (error || expired || user?.force)
    return (
      <Login
        force={user?.force && !expired}
        expired={(!!user && expired) || (!!root && !user)}
      />
    );
  if (err && !d)
    return (
      <main>
        <h2>{err.message}</h2>
        <button onClick={reload}>Retry</button>
      </main>
    );
  if (!d || !user || !root) return <div className="skeleton" />;
  const { me } = d,
    admin = me.role === "ADMIN",
    worker = me.role === "WORKER",
    can = (p: string) => me.permissions.includes(p);
  const pages: Page[] = admin
    ? [
        "dashboard",
        "members",
        "teams",
        "roles",
        "credentials",
        "certificates",
        "activity",
        "settings",
        "notifications",
        "profile",
      ]
    : [
        "dashboard",
        "organization",
        ...(!worker ? ["teams" as const] : []),
        "projects",
        "tasks",
        ...(can("work") ? ["workspace" as const] : []),
        ...(can("supervise") ? ["supervision" as const] : []),
        ...(can("review") ? ["reviews" as const] : []),
        "schedule",
        "performance",
        "certificates",
        ...(can("global") ? ["activity" as const] : []),
        "notifications",
        "profile",
      ];
  const page = (taskId ? "workspace" : sub || "dashboard") as Page;
  const open: Context["open"] = (kind, id, refId, value) => {
    setSearch("");
    show({ kind, id, refId, value });
  };
  const go = (p: string) => {
    toggle(false);
    setSearch("");
    router.push(
      p.startsWith("/") ? p : user.path + (p === "dashboard" ? "" : "/" + p),
    );
  };
  const save: Context["save"] = async (url, data, method) => {
    try {
      const r = await api<{ temporaryPassword?: string }>(url, data, method);
      if (r.temporaryPassword)
        show({ kind: "temporary", value: r.temporaryPassword });
      else show(undefined);
      toast("Changes saved");
      reload();
    } catch (e) {
      toast((e as Error).message);
      throw e;
    }
  };
  const person = (id?: number) =>
    d.members.find((p) => p.id === id)?.name || "Team member";
  const unread = d.notifications.filter((n) => !n.seen).length;
  const results = [
    ...d.members.map((m) => ({
      name: m.name + " · " + m.employeeId,
      view: "person",
      id: m.id,
    })),
    ...d.teams.map((t) => ({ name: t.name, view: "teamDetail", id: t.id })),
    ...d.projects.map((p) => ({
      name: p.name,
      view: "projectDetail",
      id: p.id,
    })),
    ...d.tasks.map((t) => ({ name: t.title, view: "taskDetail", id: t.id })),
  ]
    .filter((x) => x.name.toLowerCase().includes(q))
    .slice(0, 9);
  const label = (p: Page) =>
    (
      ({
        roles: "Roles & permissions",
        activity: "Activity logs",
        settings: "System settings",
        tasks: worker ? "My tasks" : "Tasks",
        teams: admin || can("global") ? "Teams" : "My teams",
        dashboard: "Overview",
      }) as Partial<Record<Page, string>>
    )[p] || nice(p);
  const valid =
    !extra &&
    pages.includes(page) &&
    (root === home[me.role] || (taskId && can("work"))) &&
    (!taskId || d.tasks.some((t) => t.id === taskId));
  return (
    <C.Provider value={{ d, open, go, save, toast, reload, person, can }}>
      <div className="app">
        {drawer && (
          <button
            className="scrim"
            onClick={() => toggle(false)}
            aria-label="Close navigation"
          />
        )}
        <aside className={"rail " + (drawer ? "shown" : "")}>
          <Brand />
          <div className="eyebrow">
            {admin ? "Administration" : "Lab workspace"}
          </div>
          <nav>
            {pages
              .filter((p) => !["profile", "notifications"].includes(p))
              .map((p) => {
                const Icon = nav[p];
                return (
                  <button
                    key={p}
                    className={p === page ? "selected" : ""}
                    onClick={() => go(p)}
                  >
                    <Icon />
                    {label(p)}
                  </button>
                );
              })}
          </nav>
          <div className="railBottom">
            <button onClick={() => go("profile")}>
              <Avatar p={me} />
              <span>
                {me.name}
                <small>{nice(me.role)}</small>
              </span>
            </button>
            <button
              title="Sign out"
              aria-label="Sign out"
              onClick={() => open("logout")}
            >
              <LogOut />
            </button>
          </div>
        </aside>
        <div className="body">
          <header className="top">
            <button
              className="mobile"
              aria-label="Navigation"
              onClick={() => toggle(true)}
            >
              <Menu />
            </button>
            <div className="crumb">
              {nice(me.role)} <ChevronRight />{" "}
              <b>{valid ? label(page) : "Unavailable"}</b>
            </div>
            <div className="search">
              <Search />
              <input
                aria-label="Global search"
                placeholder="Search the lab…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSearch("");
                }}
              />
              {search && (
                <button aria-label="Clear" onClick={() => setSearch("")}>
                  <X />
                </button>
              )}
              {q && (
                <div className="results">
                  {results.map((x) => (
                    <button
                      key={x.view + x.id}
                      onClick={() => open(x.view, x.id)}
                    >
                      {x.name}
                    </button>
                  ))}
                  {!results.length && <p>No results</p>}
                </div>
              )}
            </div>
            <button
              aria-label="Notifications"
              className="bell"
              onClick={() => go("notifications")}
            >
              <Bell />
              {unread > 0 && <sup>{unread}</sup>}
            </button>
            <button aria-label="Profile" onClick={() => go("profile")}>
              <Avatar p={me} />
            </button>
          </header>
          <main>
            {err && <div className="feedback">{err.message}</div>}
            <motion.div
              key={path}
              initial={{ opacity: 0.35, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
            >
              {!valid ? (
                <section>
                  <h1>
                    {page in nav ? "Access restricted" : "404 · Page not found"}
                  </h1>
                  <button onClick={() => go("dashboard")}>
                    Return to overview
                  </button>
                </section>
              ) : taskId ? (
                <Workspace id={taskId} />
              ) : page === "workspace" ? (
                <EmployeeDocument />
              ) : (
                <Pages page={page} title={label(page)} />
              )}
            </motion.div>
            <div className="footnote">
              <span className={socketStatus ? "dot" : ""} />
              {socketStatus ? "Connected" : "Connecting"} · {d.org} · Portal
              activity and workspace saves are visible to authorized
              supervisors.
            </div>
          </main>
        </div>
        {modal && (
          <Forms
            key={JSON.stringify(modal)}
            m={modal}
            close={() => show(undefined)}
          />
        )}
        {message && (
          <div className="toast" role="status">
            {message}
          </div>
        )}
      </div>
    </C.Provider>
  );
}
