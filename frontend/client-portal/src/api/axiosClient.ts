import { serviceFetch } from "../../../shared/serviceFetch";
export const base =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:4101/api/client";
export async function request<T = unknown>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
  const file = body instanceof FormData;
  const response = await serviceFetch(
    base + path,
    {
      method,
      credentials: "include",
      headers: body && !file ? { "Content-Type": "application/json" } : {},
      body: file ? body : body ? JSON.stringify(body) : undefined,
    },
    path === "/me",
  );
  const result = await response.json().catch(() => null);
  if (response.status === 401 && path !== "/login" && path !== "/me")
    window.dispatchEvent(new Event("client-expired"));
  if (!response.ok || !result)
    throw Error(result?.error || "Could not load the client portal.");
  return result;
}
export const extractApiErrorMessage = (
  err: unknown,
  fallback = "Request failed",
) => (err instanceof Error ? err.message : fallback);
