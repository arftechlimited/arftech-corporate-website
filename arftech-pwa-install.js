(() => {
  "use strict";

  if (window.__arftechPwaInstallInitialized) return;
  window.__arftechPwaInstallInitialized = true;

  const isStandalone = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  const isAndroid = /android/i.test(window.navigator.userAgent || "");
  if (!isAndroid) return;

  // Publish the web-app manifest and register its worker only on Android.
  // Desktop browsers retain the normal responsive website, not an installable
  // desktop app. The installed Android app launches in standalone portrait mode.
  if (!document.querySelector('link[rel="manifest"]')) {
    const manifest = document.createElement("link");
    manifest.rel = "manifest";
    manifest.href = "/manifest.webmanifest";
    document.head.append(manifest);
  }

  const standalone = isStandalone();
  if (standalone) {
    document.documentElement.dataset.arftechAppMode = "standalone";
    const viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) viewport.content = "width=device-width, initial-scale=1, viewport-fit=cover";
  }

  if ("serviceWorker" in navigator) {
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
      message.textContent = "If your browser supports app installation, use its Install option in the address bar or browser menu. On Android, open this page in Google Chrome.";
    }
    if (typeof dialog.showModal === "function") dialog.showModal();
    else window.alert(message.textContent);
  });

  window.addEventListener("appinstalled", () => {
    button.remove();
    installPrompt = null;
  });
})();