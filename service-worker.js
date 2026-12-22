/*
 * ARFTECH customer PWA service worker.
 * Never cache HTML, authentication, Wallet, checkout, orders, APIs or transaction data.
 * Cache only same-origin static assets and the non-sensitive offline notice.
 */
const SHELL_CACHE = "arftech-pwa-shell-v5";
const ASSET_CACHE = "arftech-pwa-assets-v6";
const OFFLINE_PAGE = "/offline.html";
const ASSET_TIMEOUT_MS = 3500;
const MAX_ASSET_ENTRIES = 80;
const STATIC_DESTINATIONS = new Set(["style", "script", "image", "font"]);

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.add(OFFLINE_PAGE);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) =>
        (key.startsWith("arftech-pwa-shell-") && key !== SHELL_CACHE) ||
        (key.startsWith("arftech-pwa-assets-") && key !== ASSET_CACHE))
      .map((key) => caches.delete(key)));
    await self.clients.claim();

    // Replace an already-open homepage after a new deployment activates.
    // Do not reload customer account, checkout, wallet or order pages.
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    await Promise.all(windows.map(async (client) => {
      try {
        const page = new URL(client.url);
        if (page.origin === self.location.origin &&
            (page.pathname === "/" || page.pathname === "/index.html")) {
          await client.navigate(client.url);
        }
      } catch {
        // A closed or navigating tab should not block service-worker activation.
      }
    }));
  })());
});

async function trimAssetCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_ASSET_ENTRIES) return;
  await Promise.all(keys.slice(0, keys.length - MAX_ASSET_ENTRIES).map((key) => cache.delete(key)));
}

async function fetchStaticAsset(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ASSET_TIMEOUT_MS);

  try {
    const response = await fetch(request, { signal: controller.signal });
    const cacheControl = response.headers.get("cache-control") || "";
    const vary = response.headers.get("vary") || "";
    const explicitlyPrivate = /(?:^|,)\s*(?:private|no-store)(?:\s|,|$)/i.test(cacheControl);
    const variesByCookie = /(?:^|,)\s*cookie\s*(?:,|$)/i.test(vary);
    if (response.ok && response.type === "basic" &&
        !response.headers.has("set-cookie") && !explicitlyPrivate && !variesByCookie) {
      await cache.put(request, response.clone());
      await trimAssetCache(cache);
    }
    return response;
  } catch (error) {
    if (cached) return cached;
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        const offline = await caches.match(OFFLINE_PAGE);
        return offline || new Response("You are offline. Reconnect and try again.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
        });
      }
    })());
    return;
  }

  // Network-first for static resources keeps deployments fresh; a bounded
  // cached copy is used only when the connection fails or is too slow.
  const publicImagePath = /^\/(?:assets|icons)\//.test(url.pathname);
  if (STATIC_DESTINATIONS.has(request.destination) &&
      (request.destination !== "image" || publicImagePath)) {
    event.respondWith(fetchStaticAsset(request));
  }
});


// Push notifications are display-only here. Subscription registration,
// consent enforcement and delivery authorization remain server-side.
function safeNotificationPath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/account.html";
  try {
    const target = new URL(value, self.location.origin);
    if (target.origin !== self.location.origin || target.username || target.password) return "/account.html";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/account.html";
  }
}

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let payload = {};
    try {
      payload = event.data ? event.data.json() : {};
    } catch {
      // Invalid or absent payloads produce a safe generic notification.
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) payload = {};

    const title = typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim().slice(0, 100)
      : "ARFTECH";
    const body = typeof payload.body === "string"
      ? payload.body.trim().slice(0, 240)
      : "";
    const actionUrl = safeNotificationPath(payload.action_url);
    const tag = typeof payload.tag === "string" && /^[a-zA-Z0-9._:-]{1,100}$/.test(payload.tag)
      ? payload.tag
      : "arftech-update";

    await self.registration.showNotification(title, {
      body,
      tag,
      renotify: false,
      data: { action_url: actionUrl },
      icon: "/assets/arftech-pwa-icon.svg",
      badge: "/assets/arftech-pwa-icon.svg"
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const actionUrl = safeNotificationPath(event.notification?.data?.action_url);
  const targetUrl = new URL(actionUrl, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      try {
        const current = new URL(client.url);
        if (current.origin === self.location.origin) {
          await client.navigate(targetUrl);
          return client.focus();
        }
      } catch {
        // Continue to open a fresh same-origin window if an existing one cannot navigate.
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
  })());
});
