// Treat transport and server failures separately from login and form errors.
export async function serviceFetch(
  url: string,
  options: RequestInit,
  bootstrap = false,
) {
  const unavailable = () => {
    window.dispatchEvent(
      new CustomEvent("kryadha-unavailable", {
        detail: {
          health: new URL("/health", new URL(url, location.href)).href,
          reload: bootstrap,
        },
      }),
    );
  };
  let response: Response;
  try {
    const timeout =
      !options.signal &&
      (!options.method || options.method === "GET") &&
      typeof AbortSignal.timeout === "function";
    response = await fetch(
      url,
      timeout ? { ...options, signal: AbortSignal.timeout(30000) } : options,
    );
  } catch (error) {
    if (!options.signal?.aborted) unavailable();
    throw error;
  }
  if (response.status >= 500 || response.status === 408) unavailable();
  return response;
}
