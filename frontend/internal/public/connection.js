// Shared by the public site, Client Portal and Internal Portal.
(() => {
  if (window.kryadhaConnection) return;
  window.kryadhaConnection = true;
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .catch(() => {});
  }

  // A page opened before the worker first takes control can still go offline.
  let template;
  if (!navigator.serviceWorker?.controller) {
    fetch("/offline.html")
      .then((response) => (response.ok ? response.text() : undefined))
      .then((html) => {
        template = html;
      })
      .catch(() => {});
  }
  // Keep the original page, including in-progress work, mounted underneath.
  let overlay,
    frame,
    health,
    reload = false,
    checking = false;
  function show(problem = {}) {
    if (problem.health) health = problem.health;
    if (problem.reload) reload = true;
    if (overlay || !document.body) return;
    overlay = document.createElement("dialog");
    overlay.setAttribute("aria-label", "Connection lost");
    overlay.style.cssText =
      "position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;background:#080e20;overflow:hidden";
    overlay.addEventListener("cancel", (event) => event.preventDefault());
    frame = document.createElement("iframe");
    frame.title = "Connection lost";
    frame.style.cssText = "display:block;width:100%;height:100%;border:0";
    if (template) frame.srcdoc = template;
    else frame.src = "/offline.html";
    overlay.append(frame);
    document.body.append(overlay);
    overlay.showModal();
  }
  async function retry() {
    if (!overlay || checking || !navigator.onLine) return;
    checking = true;
    try {
      // A successful probe never repeats a form submission.
      const probe = await fetch(health || "/offline.html", {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!probe.ok) return;
      if (reload) return location.reload();
      overlay.close();
      overlay.remove();
      overlay = frame = health = undefined;
      window.dispatchEvent(new Event("kryadha-reconnected"));
    } catch {
      // Keep the retry button available while the service is unreachable.
    } finally {
      checking = false;
    }
  }
  window.addEventListener("offline", () => show());
  window.addEventListener("online", () => {
    setTimeout(retry, 350);
    setTimeout(retry, 1800);
  });
  window.addEventListener("message", (event) => {
    if (
      frame &&
      event.source === frame.contentWindow &&
      event.origin === location.origin &&
      event.data === "kryadha-retry"
    )
      void retry();
  });
  window.addEventListener("kryadha-unavailable", (event) => show(event.detail));
  window.addEventListener(
    "error",
    (event) => {
      const target = event.target;
      // Optional media, fonts and external resources should not block the page.
      if (
        (target === window && event.error) ||
        (target instanceof HTMLScriptElement &&
          target.src &&
          new URL(target.src).origin === location.origin) ||
        (target instanceof HTMLLinkElement &&
          target.rel === "stylesheet" &&
          new URL(target.href).origin === location.origin)
      ) {
        show({ reload: true });
      }
    },
    true,
  );
  window.addEventListener("unhandledrejection", (event) => {
    if (event.reason instanceof Error && event.reason.name !== "AbortError")
      show({ reload: true });
  });
  window.addEventListener("vite:preloadError", () => {
    show({ reload: true });
  });
  function ready() {
    if (!navigator.onLine || reload || health) show();
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", ready);
  else ready();
})();
