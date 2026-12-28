/* Dinacharya service worker (SPEC 9, 12): shows reminders sent by web push, opens
   the right page when one is tapped (or acts on it with "Done" or "+1 glass", or snoozes it for 10 minutes),
   and keeps the last-loaded app usable offline.

   Caching rules (same-origin GET requests only; never non-ok or redirected responses):
   - /_next/static/*, /pwa-icon/*, /icon, /apple-icon: cache first (hashed, immutable).
   - Page navigations: network first; offline, the cached page, else the cached /today.
   - /api/* except /api/cron, /api/telegram and /api/backup: network first, the cached
     copy when offline. Keys are the URL only (one person's device), newest 200 kept.
   - A {type: "clear-cache"} message (sent on sign-out) drops the page and API caches. */

const VERSION = "v1";
const STATIC = `static-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const API = `api-${VERSION}`;
const API_LIMIT = 200;
const NO_CACHE_API = ["/api/cron", "/api/telegram", "/api/backup"];

const isStatic = (path) =>
  path.startsWith("/_next/static/") || path.startsWith("/pwa-icon/") || path === "/icon" || path === "/apple-icon";
const isCachedApi = (path) => path.startsWith("/api/") && !NO_CACHE_API.some((p) => path === p || path.startsWith(`${p}/`));

async function put(cacheName, request, response) {
  // A redirect (e.g. to /login when signed out) must not be stored as the page itself.
  if (!response || !response.ok || response.redirected || response.type === "opaque") return;
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  if (cacheName === API) {
    const keys = await cache.keys();
    // keys() returns insertion order; drop the oldest beyond the limit.
    await Promise.all(keys.slice(0, Math.max(0, keys.length - API_LIMIT)).map((k) => cache.delete(k)));
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  await put(STATIC, request, response.clone());
  return response;
}

async function networkFirst(request, cacheName, fallbackUrl) {
  // URL-only key: the Authorization header must not split the cache.
  const key = new Request(request.url);
  try {
    const response = await fetch(request);
    await put(cacheName, key, response.clone());
    return response;
  } catch (error) {
    const hit = (await caches.match(key, { cacheName })) || (fallbackUrl && (await caches.match(fallbackUrl, { cacheName })));
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(networkFirst(request, PAGES, "/today"));
  else if (isStatic(url.pathname)) event.respondWith(cacheFirst(request));
  else if (isCachedApi(url.pathname)) event.respondWith(networkFirst(request, API));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "clear-cache") {
    event.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(API)]));
  }
});

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const keep = [STATIC, PAGES, API];
      await Promise.all((await caches.keys()).filter((k) => !keep.includes(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Dinacharya";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      tag: data.tag || undefined,
      icon: "/pwa-icon/192",
      badge: "/pwa-icon/192",
      data: { url: data.url || "/today", snooze: data.snooze || null },
      // Android and desktop show the buttons; iPhone shows the notification without them.
      actions: [
        ...(data.snooze && data.done ? [{ action: "done", title: typeof data.done === "string" ? data.done : "✓ Done" }] : []),
        ...(data.snooze ? [{ action: "snooze", title: "Snooze 10 min" }] : []),
      ],
    }),
  );
});

// The notification's buttons: the signed token is the permission (no sign-in in here).
async function tapButton(action, token) {
  try {
    const response = await fetch(`/api/reminders/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    if (response.ok) return;
  } catch {
    // offline: fall through to say so
  }
  await self.registration.showNotification(action === "done" ? "Couldn't save that" : "Couldn't snooze", {
    body: "Open Dinacharya to see the reminder.",
    icon: "/pwa-icon/192",
    badge: "/pwa-icon/192",
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const token = event.notification.data && event.notification.data.snooze;
  if ((event.action === "snooze" || event.action === "done") && token) {
    event.waitUntil(tapButton(event.action, token));
    return;
  }
  const path = (event.notification.data && event.notification.data.url) || "/today";
  const target = new URL(path, self.location.origin);
  if (target.origin !== self.location.origin) return; // only ever open our own pages
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === target.origin && "focus" in client) {
          await client.focus();
          return client.navigate(target.href);
        }
      }
      return self.clients.openWindow(target.href);
    })(),
  );
});
