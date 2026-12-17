// Store only the public fallback. Never cache portal pages or user data.
const cacheName = "kryadha-connection-v6";
const fallback = "/offline.html";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.add(new Request(fallback, { cache: "reload" }));
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("kryadha-connection-") && name !== cacheName)
          await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (
    request.mode !== "navigate" ||
    request.method !== "GET" ||
    new URL(request.url).origin !== location.origin
  )
    return;
  event.respondWith(
    (async () => {
      let response;
      try {
        if (new URL(request.url).pathname === fallback) {
          const cached = await (await caches.open(cacheName)).match(fallback);
          if (cached) return cached;
        }
        response = await fetch(request);
        if (response.status < 500 && response.status !== 408) return response;
      } catch {}
      const offline = await (await caches.open(cacheName)).match(fallback);
      return offline || response || Response.error();
    })(),
  );
});
