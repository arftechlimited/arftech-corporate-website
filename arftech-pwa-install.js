(() => {
  "use strict";

  if (window.__arftechPwaInstallInitialized) return;
  window.__arftechPwaInstallInitialized = true;

  const appRoute = /^\/(account|store|customer-dashboard-live)\.html$/.test(window.location.pathname);
  const isPublicHomepage = window.location.pathname === "/" || window.location.pathname === "/index.html";
  const isStandalone = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  const isAndroid = /android/i.test(window.navigator.userAgent || "");

  // The customer app is deliberately phone-shaped even when a browser asks
  // for a desktop site or is opened on a wide tablet/desktop display.
  if (appRoute) {
    document.documentElement.dataset.arftechAppMode = "mobile";
    const viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) viewport.content = "width=device-width, initial-scale=1, viewport-fit=cover";
  }

  if (appRoute) {
    let networkNotice = null;
    let networkNoticeTimer = null;
    const announceNetworkState = (online) => {
      if (!networkNotice) {
        networkNotice = document.createElement("div");
        networkNotice.className = "arf-pwa-network-notice";
        networkNotice.setAttribute("role", "status");
        networkNotice.setAttribute("aria-live", "polite");
        document.body.prepend(networkNotice);
      }
      window.clearTimeout(networkNoticeTimer);
      networkNotice.textContent = online
        ? "Your device is connected again. Check your order status before retrying any transaction."
        : "Your device appears offline. Purchases are not queued or retried automatically.";
      networkNotice.dataset.state = online ? "reconnected" : "offline";
      networkNotice.hidden = false;
      if (online) networkNoticeTimer = window.setTimeout(() => { networkNotice.hidden = true; }, 6500);
    };
    if (!navigator.onLine) announceNetworkState(false);
    window.addEventListener("offline", () => announceNetworkState(false));
    window.addEventListener("online", () => announceNetworkState(true));
  }

  // Only Android exposes the installable PWA prompt. Other devices still get
  // the mobile customer layout, but retain their browser's native install flow.
  if (!isAndroid) return;

  if (!document.querySelector('link[rel="manifest"]')) {
    const manifest = document.createElement("link");
    manifest.rel = "manifest";
    manifest.href = "/manifest.webmanifest";
    document.head.append(manifest);
  }

  const standalone = isStandalone();
  if (standalone) document.documentElement.dataset.arftechAppMode = "mobile";

  if ("serviceWorker" in navigator) {
    // If a new worker takes control while the public homepage is open,
    // reload it once so customers immediately see the deployed version.
    // Customer account and transaction pages are deliberately not auto-reloaded.
    let refreshingForUpdate = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!isPublicHomepage || refreshingForUpdate) return;
      refreshingForUpdate = true;
      window.location.reload();
    });

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/", updateViaCache: "none" })
        .then((registration) => registration.update().catch(() => {}))
        .catch((error) => console.warn("ARFTECH app setup could not complete yet.", error));
    }, { once: true });
  }

  if (standalone) return;

  let installPrompt = null;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "arf-pwa-install-button";
  button.setAttribute("aria-label", "Install ARFTECH customer app");
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3v11m0 0 4-4m-4 4-4-4M5 16v4h14v-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Install ARFTECH App</span>';
  document.body.append(button);

  const dialog = document.createElement("dialog");
  dialog.className = "arf-pwa-install-dialog";
  dialog.setAttribute("aria-labelledby", "arf-pwa-install-title");
  const heading = document.createElement("h2");
  heading.id = "arf-pwa-install-title";
  heading.textContent = "Install ARFTECH App";
  const message = document.createElement("p");
  const close = document.createElement("button");
  close.type = "button";
  close.className = "arf-pwa-dialog-close";
  close.textContent = "Got it";
  close.addEventListener("click", () => dialog.close());
  dialog.append(heading, message, close);
  document.body.append(dialog);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
  });

  button.addEventListener("click", async () => {
    if (installPrompt) {
      const promptEvent = installPrompt;
      installPrompt = null;
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice && choice.outcome === "accepted") button.remove();
      } catch (error) {
        console.warn("ARFTECH installation prompt was unavailable.", error);
      }
      return;
    }

    const ua = navigator.userAgent || "";
    const isIOS = /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    if (isIOS) {
      message.textContent = "In Safari, tap the Share button, then choose “Add to Home Screen”.";
    } else if (/android/i.test(ua)) {
      message.textContent = "In Chrome, open the three-dot menu and choose “Install app”. If that option is not shown, choose “Add to Home screen”.";
    } else {
      message.textContent = "Use your browser's Install option if available. The ARFTECH customer pages remain in their phone layout.";
    }
    if (typeof dialog.showModal === "function") dialog.showModal();
    else window.alert(message.textContent);
  });

  window.addEventListener("appinstalled", () => {
    button.remove();
    installPrompt = null;
  });
})();
