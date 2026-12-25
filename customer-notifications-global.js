(() => {
  "use strict";
  const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
  const API = "https://api.arftech.com.ng";
  let authPromise;
  let auth;
  let busy = false;
  let dialog;
  let list;
  let count;
  let toggle;
  let status;
  let preferencesPanel;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function initAuth() {
    if (!authPromise) authPromise = import("https://esm.sh/@neondatabase/auth@latest?bundle")
      .then(({ createInternalNeonAuth }) => {
        if (typeof createInternalNeonAuth !== "function") throw new Error("Secure sign-in is temporarily unavailable.");
        auth = createInternalNeonAuth(AUTH_URL);
        return auth;
      }).catch(error => { authPromise = null; throw error; });
    return authPromise;
  }
  async function request(path, options = {}) {
    await initAuth();
    const token = await auth.getJWTToken();
    if (typeof token !== "string" || !token) throw new Error("Please sign in to view your notifications.");
    const response = await fetch(API + path, {
      method: options.method || "GET",
      headers: { Authorization: "Bearer " + token, ...(options.body ? { "Content-Type": "application/json" } : {}) },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      cache: "no-store",
      credentials: "omit",
    });
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error("Please sign in to view your notifications.");
      throw new Error(data.message || data.error || "Notifications are temporarily unavailable. Please try again.");
    }
    return data;
  }
  function base64UrlBytes(value) {
    const base64 = String(value).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(value).length + 3) % 4);
    return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
  }
  function beginNotificationPermissionRequest() {
    if (!("Notification" in window)) return Promise.resolve("unsupported");
    if (Notification.permission !== "default") return Promise.resolve(Notification.permission);
    try { return Notification.requestPermission(); }
    catch { return Promise.resolve("denied"); }
  }
  async function enablePush(permissionRequest) {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return false;
    if (!window.isSecureContext || !("PushManager" in window)) return false;
    const permission = await (permissionRequest || Promise.resolve(Notification.permission));
    if (permission !== "granted") return false;
    const keyResponse = await fetch(API + "/api/customer/notifications/push-public-key", { cache: "no-store" });
    if (!keyResponse.ok) throw new Error("Device notifications are temporarily unavailable. Your account inbox is still enabled.");
    const keyData = await keyResponse.json();
    if (!keyData.public_key) throw new Error("Device notifications are not configured yet. Your account inbox is still enabled.");
    const registration = await navigator.serviceWorker.ready;
    if (!registration.pushManager) return false;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlBytes(keyData.public_key),
    });
    await request("/api/customer/notifications/preferences", {
      method: "PUT", body: { marketing_push_opt_in: true },
    });
    try {
      await request("/api/customer/notifications/push-subscription", {
        method: "POST", body: subscription.toJSON(),
      });
    } catch (error) {
      await request("/api/customer/notifications/preferences", {
        method: "PUT", body: { marketing_push_opt_in: false },
      }).catch(() => {});
      throw error;
    }
    return true;
  }
  async function disablePush() {
    if (!("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    await request("/api/customer/notifications/push-subscription", {
      method: "DELETE", body: subscription.toJSON(),
    }).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
  }
  function render(items) {
    list.replaceChildren();
    if (!Array.isArray(items) || !items.length) {
      list.append(el("p", "customer-notification-empty", "You're all caught up. New company updates will appear here."));
      return;
    }
    for (const item of items) {
      const card = el("article", "customer-notification-card" + (item.read_at ? "" : " is-unread"));
      const top = el("div", "customer-notification-card-top");
      top.append(el("span", "customer-notification-category", String(item.category || "update").replaceAll("_", " ")));
      const date = el("time", "customer-notification-date");
      const parsed = item.created_at ? new Date(item.created_at) : null;
      if (parsed && !Number.isNaN(parsed.getTime())) { date.dateTime = parsed.toISOString(); date.textContent = parsed.toLocaleString(); }
      top.append(date);
      const bodyText = String(item.body || "");
      const bodyNode = el("p", "", bodyText.replace("https://wa.me/message/EKTTW3QR2TYYC1", "").trim());
      card.append(top, el("h3", "", item.title || "ARFTECH update"), bodyNode);
      if (bodyText.includes("https://wa.me/message/EKTTW3QR2TYYC1")) {
        const support = el("a", "customer-notification-support-link", "Contact Customer Support on WhatsApp");
        support.href = "https://wa.me/message/EKTTW3QR2TYYC1";
        support.target = "_blank"; support.rel = "noopener noreferrer";
        card.append(support);
      }
      const actions = el("div", "customer-notification-actions");
      if (typeof item.action_url === "string" && item.action_url.startsWith("/") && !item.action_url.startsWith("//")) {
        const link = el("a", "", "View details"); link.href = item.action_url; actions.append(link);
      }
      if (!item.read_at && item.id) {
        const button = el("button", "", "Mark as read"); button.type = "button";
        button.addEventListener("click", async () => {
          button.disabled = true;
          try { await request("/api/customer/notifications/" + encodeURIComponent(item.id) + "/read", { method: "POST" }); await load(); }
          catch (error) { setStatus(error.message, true); button.disabled = false; }
        });
        actions.append(button);
      }
      if (actions.childElementCount) card.append(actions);
      list.append(card);
    }
  }
  function setStatus(message, isError = false) {
    status.textContent = message || "";
    status.dataset.state = isError ? "error" : "success";
  }
  async function load() {
    if (busy) return;
    busy = true;
    setStatus("Loading your notifications…");
    try {
      const [inbox, preferences] = await Promise.all([
        request("/api/customer/notifications?limit=30"),
        request("/api/customer/notifications/preferences"),
      ]);
      render(inbox.notifications || []);
      const unread = Math.max(0, Number(inbox.unread_count) || 0);
      count.textContent = unread > 99 ? "99+" : String(unread);
      count.hidden = unread === 0;
      toggle.checked = preferences.preferences?.marketing_in_app_opt_in === true;
      if (preferencesPanel) {
        preferencesPanel.hidden = toggle.checked && "Notification" in window && Notification.permission === "granted";
      }
      setStatus("");
    } catch (error) {
      list.replaceChildren(el("p", "customer-notification-empty", error.message || "Notifications are temporarily unavailable."));
      setStatus(error.message || "Notifications are temporarily unavailable.", true);
    } finally { busy = false; }
  }
  function buildDialog() {
    dialog = el("dialog", "customer-notifications-section arf-global-notifications");
    dialog.id = "arf-global-notifications-dialog";
    dialog.setAttribute("aria-labelledby", "arf-global-notifications-title");
    const close = el("button", "customer-notification-close", "×");
    close.type = "button"; close.setAttribute("aria-label", "Close notifications");
    close.addEventListener("click", () => closeDialog());
    const heading = el("div", "customer-notifications-heading");
    const intro = el("div");
    intro.append(el("span", "dash-eyebrow", "DIRECT COMPANY UPDATES"), el("h2", "", "Your notifications"));
    intro.lastChild.id = "arf-global-notifications-title";
    const readAll = el("button", "customer-notification-read-all", "Mark all as read");
    readAll.type = "button";
    readAll.addEventListener("click", async () => {
      readAll.disabled = true;
      try { await request("/api/customer/notifications/read-all", { method: "POST" }); await load(); }
      catch (error) { setStatus(error.message, true); }
      finally { readAll.disabled = false; }
    });
    heading.append(intro, readAll);
    list = el("div", "customer-notification-list");
    list.setAttribute("aria-live", "polite");
    const prefs = preferencesPanel = el("div", "customer-notification-preferences");
    const label = el("label", "customer-notification-master");
    toggle = document.createElement("input"); toggle.type = "checkbox";
    const copy = el("span");
    copy.append(el("strong", "", "Enable notifications"), el("small", "", "Receive new products, restocks and ARFTECH announcements in your app and on this device."));
    label.append(toggle, copy);
    prefs.append(label, el("p", "", "Important account and transaction notices remain available."));
    status = el("span", "customer-notification-preference-note");
    status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
    prefs.append(status);
    dialog.append(close, heading, list, prefs);
    dialog.addEventListener("click", event => { if (event.target === dialog) closeDialog(); });
    toggle.addEventListener("change", async () => {
      const enabled = toggle.checked; toggle.disabled = true;
      const permissionRequest = enabled ? beginNotificationPermissionRequest() : null;
      try {
        await request("/api/customer/notifications/preferences", {
          method: "PUT", body: { marketing_in_app_opt_in: enabled },
        });
        if (enabled) {
          let pushWarning = "";
          const pushed = await enablePush(permissionRequest).catch(error => { pushWarning = error.message || "Device alerts could not be enabled. Your account inbox remains active."; return false; });
          if (pushed) {
            prefs.hidden = "Notification" in window && Notification.permission === "granted";
            setStatus("Notifications are enabled.");
          } else setStatus(pushWarning || "Account notifications are enabled. Allow browser notifications to receive alerts on this device.", Boolean(pushWarning));
        } else {
          await disablePush();
          await request("/api/customer/notifications/preferences", { method: "PUT", body: { marketing_in_app_opt_in: false, marketing_push_opt_in: false } });
          setStatus("Promotional notifications are turned off. Important account notices remain available.");
        }
      } catch (error) {
        toggle.checked = !enabled; setStatus(error.message || "Your notification setting could not be saved.", true);
      } finally { toggle.disabled = false; }
    });
    document.body.append(dialog);
  }
  function closeDialog() {
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
  }
  function open() {
    if (!dialog) buildDialog();
    if (!dialog.open) {
      try {
        if (typeof dialog.showModal === "function") dialog.showModal();
        else { dialog.setAttribute("open", ""); dialog.setAttribute("aria-modal", "true"); }
      } catch {
        dialog.setAttribute("open", "");
        dialog.setAttribute("aria-modal", "true");
      }
    }
    void load();
  }
  function addLauncher() {
    if (document.querySelector("#arf-global-notification-launcher")) return;
    const button = document.createElement("button");
    button.id = "arf-global-notification-launcher";
    button.dataset.arfNotificationLauncher = "true";
    button.type = "button"; button.className = "customer-notification-bell arf-global-notification-launcher";
    button.setAttribute("aria-haspopup", "dialog"); button.setAttribute("aria-controls", "arf-global-notifications-dialog"); button.setAttribute("aria-label", "Open notifications");
    button.innerHTML = '<span aria-hidden="true">🔔</span><span>Notification</span><span class="customer-notification-count" hidden>0</span>';
    count = button.querySelector(".customer-notification-count");
    button.addEventListener("click", open);
    window.arftechOpenCustomerNotifications = open;
    const header = document.querySelector(".site-header");
    if (header) {
      const anchor = header.querySelector(".header-shortcuts") || header.querySelector(".menu-toggle");
      header.insertBefore(button, anchor || null);
    }
  }
  let permissionDialog;
  async function maybePromptForNotifications() {
    if (!document.querySelector(".site-header")) return;
    try {
      if (sessionStorage.getItem("arftech-notification-prompt-dismissed") === "1") return;
    } catch {}
    let preferences;
    try {
      const result = await request("/api/customer/notifications/preferences");
      preferences = result.preferences || {};
    } catch { return; }
    const permission = "Notification" in window ? Notification.permission : "unsupported";
    if (preferences.marketing_in_app_opt_in === true &&
        (preferences.marketing_push_opt_in === true || permission === "denied" || permission === "unsupported")) return;
    if (permission === "granted" && preferences.marketing_in_app_opt_in === true &&
        preferences.marketing_push_opt_in === true) return;
    permissionDialog = el("aside", "customer-notification-permission-dialog");
    permissionDialog.setAttribute("role", "region");
    permissionDialog.setAttribute("aria-label", "ARFTECH notification invitation");
    const content = el("div", "customer-notification-permission-content");
    const eyebrow = el("span", "dash-eyebrow", "STAY IN THE LOOP");
    const title = el("h2", "", "Never miss an ARFTECH update");
    title.id = "arf-notification-permission-title";
    const description = el("p", "", "Get notified about new products, restocks, homepage announcements and useful platform updates. You can change your preferences at any time.");
    const actions = el("div", "customer-notification-permission-actions");
    const allow = el("button", "customer-notification-permission-allow", "Allow notifications");
    allow.type = "button";
    const later = el("button", "customer-notification-permission-later", "Not now");
    later.type = "button";
    const note = el("p", "customer-notification-permission-note", "Your device may ask you to confirm permission. ARFTECH cannot turn on device alerts without that approval.");
    const dismiss = () => {
      try { sessionStorage.setItem("arftech-notification-prompt-dismissed", "1"); } catch {}
      permissionDialog?.remove();
      permissionDialog = null;
    };
    later.addEventListener("click", dismiss);
    allow.addEventListener("click", async () => {
      allow.disabled = true;
      allow.textContent = "Enabling…";
      const permissionRequest = beginNotificationPermissionRequest();
      try {
        await request("/api/customer/notifications/preferences", {
          method: "PUT", body: { marketing_in_app_opt_in: true },
        });
        let pushEnabled = false;
        let pushError = "";
        try { pushEnabled = await enablePush(permissionRequest); }
        catch (error) { pushError = error.message || "Device alerts could not be enabled."; }
        dismiss();
        if (!pushEnabled) {
          open();
          setStatus(pushError || (permission === "denied"
            ? "Your ARFTECH inbox is enabled. To receive device alerts, allow notifications in your browser or phone settings."
            : "Your ARFTECH inbox is enabled. Device alerts can be enabled later from notification settings."), Boolean(pushError));
        }
      } catch (error) {
        allow.disabled = false;
        allow.textContent = "Allow notifications";
        note.textContent = error.message || "We couldn't save your notification choice. Please try again.";
      }
    });
    actions.append(allow, later);
    content.append(eyebrow, title, description, actions, note);
    permissionDialog.append(content);
    document.body.append(permissionDialog);

  }

  if (document.querySelector(".site-header")) {
    addLauncher();
    // Seed and load account inbox notices automatically for signed-in customers.
    // Guests are left alone; no push permission is requested.
    void (async () => {
      try {
        await initAuth();
        const token = await auth.getJWTToken();
        if (typeof token === "string" && token) {
          if (!dialog) buildDialog();
          await load();
          await maybePromptForNotifications();
        }
      } catch { /* Sign-in is optional on public pages. */ }
    })();
  }
})();