import {
  createContext,
  useCallback,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { request } from "@/api/axiosClient";
import { LoadingState, ErrorState } from "@/components/ui/States";
import type { ClientProject } from "../../../shared/ClientProject";
type Data = { projects: ClientProject[]; refresh: () => Promise<void> };
const Context = createContext<Data | null>(null);
export function Projects({ children }: { children: ReactNode }) {
  const [data, set] = useState<ClientProject[]>(),
    [error, fail] = useState("");
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++seq.current;
    try {
      const latest = await request<ClientProject[]>("/projects");
      if (id === seq.current) {
        set(latest);
        fail("");
      }
    } catch (e) {
      if (id === seq.current) fail((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const poll = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15000);
    window.addEventListener("focus", refresh);
    window.addEventListener("kryadha-reconnected", refresh);
    return () => {
      clearInterval(poll);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("kryadha-reconnected", refresh);
    };
  }, [refresh]);
  if (error && !data) return <ErrorState message={error} onRetry={refresh} />;
  if (!data) return <LoadingState />;
  return (
    <Context.Provider value={{ projects: data, refresh }}>
      {children}
    </Context.Provider>
  );
}
export function useProjects() {
  return useContext(Context)!;
}
