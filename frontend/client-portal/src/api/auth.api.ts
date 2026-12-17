import { request } from "./axiosClient";
export type Account = {
  id: number;
  login: string;
  name: string;
  company: string;
};
export const authApi = {
  login: (login: string, password: string) =>
    request<Account>("/login", { login, password }),
  me: () => request<Account>("/me"),
  logout: (all = false) => request(all ? "/logout-all" : "/logout", {}),
  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    request("/password", data),
};
