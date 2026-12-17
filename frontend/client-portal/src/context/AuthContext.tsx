import {
  createContext,
  useState,
  useEffect,
  useContext,
  type ReactNode,
} from "react";
import { authApi, type Account } from "@/api/auth.api";
type Auth = {
  user: Account | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (id: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
};
const Context = createContext<Auth | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Account | null>(null),
    [isLoading, setLoading] = useState(true);
  useEffect(() => {
    let current = true;
    const clear = () => setUser(null);
    window.addEventListener("client-expired", clear);
    authApi
      .me()
      .then((u) => {
        if (current) setUser(u);
      })
      .catch(() => {
        if (current) clear();
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
      window.removeEventListener("client-expired", clear);
    };
  }, []);
  async function logout(all = false) {
    try {
      await authApi.logout(all);
      setUser(null);
    } catch (e) {
      alert((e as Error).message);
    }
  }
  return (
    <Context.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        login: async (id, password) =>
          setUser(await authApi.login(id, password)),
        logout: () => logout(),
        logoutAll: () => logout(true),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useAuth() {
  return useContext(Context)!;
}
