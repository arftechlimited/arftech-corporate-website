/*
 * ARFTECH customer PWA service worker.
 * Deliberately does not cache or intercept requests in this first release.
 * Wallet, authentication, checkout, orders and service transactions must
 * always use the live network and existing server-side verification.
 */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
