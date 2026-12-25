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
  let permissionPrompt;
  const PROMPT_SNOOZE_KEY = "arftech-notification-prompt-snooze-until";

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
  function requestPushPermissionFromGesture() {
    if (!("Notification" in window) || !("serviceWorker" in navigator) ||
        !window.isSecureContext || !("PushManager" in window) || Notification.permission === "denied") return null;
    if (Notification.permission === "default") {
      try { return Notification.requestPermission().catch(() => "denied"); }
      catch { return Promise.resolve("denied"); }
    }
    return Promise.resolve(Notification.permission);
  }
  async function enablePush(permissionRequest = null) {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return false;
    if (!window.isSecureContext || !("PushManager" in window)) return false;
    let permission = Notification.permission;
    if (permission === "default") permission = permissionRequest ? await permissionRequest : await Notification.requestPermission();
    else if (permissionRequest) permission = await permissionRequest;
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
  function notificationPromptSnoozed() {
    try { return Number(localStorage.getItem(PROMPT_SNOOZE_KEY) || 0) > Date.now(); }
    catch { return false; }
  }
  function snoozeNotificationPrompt() {
    try { localStorage.setItem(PROMPT_SNOOZE_KEY, String(Date.now() + 30 * 24 * 60 * 60 * 1000)); }
    catch { /* A blocked storage API must not block the notification inbox. */ }
  }
  function buildPermissionPrompt() {
    if (permissionPrompt) return permissionPrompt;
    permissionPrompt = el("dialog", "arf-notification-permission-prompt");
    permissionPrompt.setAttribute("aria-labelledby", "arf-notification-permission-title");
    const content = el("div", "arf-notification-permission-content");
    content.append(el("span", "dash-eyebrow", "STAY CONNECTED"));
    const heading = el("h2", "", "Stay up to date with ARFTECH");
    heading.id = "arf-notification-permission-title";
    content.append(heading, el("p", "", "Get alerts when new products arrive, items are restocked, homepage promotions are published, and important platform updates are available."));
    const actions = el("div", "arf-notification-permission-actions");
    const allow = el("button", "arf-notification-allow", "Allow Notifications");
    allow.type = "button";
    const later = el("button", "arf-notification-later", "Not now");
    later.type = "button";
    later.addEventListener("click", () => { snoozeNotificationPrompt(); permissionPrompt.close(); });
    allow.addEventListener("click", async () => {
      allow.disabled = true;
      // Start the browser permission request immediately within the tap gesture,
      // before any network request can consume the transient user activation.
      const permissionRequest = requestPushPermissionFromGesture();
      try {
        // This clear button click is the customer's explicit promotional opt-in.
        await request("/api/customer/notifications/preferences", {
          method: "PUT", body: { marketing_in_app_opt_in: true },
        });
        let pushed = false;
        let pushMessage = "";
        if ("Notification" in window && "serviceWorker" in navigator &&
            window.isSecureContext && "PushManager" in window && Notification.permission !== "denied") {
          pushed = await enablePush(permissionRequest).catch(error => { pushMessage = error.message || "Device alerts could not be enabled."; return false; });
        }
        permissionPrompt.close();
        if (pushed) {
          try { localStorage.removeItem(PROMPT_SNOOZE_KEY); } catch {}
          setStatus("Promotional notifications are enabled on this device.");
        } else {
          snoozeNotificationPrompt();
          setStatus(pushMessage || "ARFTECH updates are enabled in your account inbox. Device alerts depend on your browser permission and device support.", Boolean(pushMessage));
        }
        await load();
      } catch (error) {
        setStatus(error.message || "Your notification preference could not be saved.", true);
        allow.disabled = false;
      }
    });
    actions.append(allow, later);
    content.append(actions);
    permissionPrompt.append(content);
    permissionPrompt.addEventListener("cancel", snoozeNotificationPrompt);
    permissionPrompt.addEventListener("click", event => {
      if (event.target === permissionPrompt) { snoozeNotificationPrompt(); permissionPrompt.close(); }
    });
    document.body.append(permissionPrompt);
    return permissionPrompt;
  }
  async function maybeShowNotificationPrompt() {
    if (notificationPromptSnoozed()) return;
    if ("Notification" in window && Notification.permission === "denied") return;
    try {
      const result = await request("/api/customer/notifications/preferences");
      const preferences = result.preferences || {};
      if (preferences.marketing_in_app_opt_in === true &&
          (preferences.marketing_push_opt_in === true || !("Notification" in window) || Notification.permission === "denied")) return;
      const prompt = buildPermissionPrompt();
      if (!prompt.open) prompt.showModal();
    } catch {
      // Public browsing and expired sessions must never be interrupted by the prompt.
    }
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
    copy.append(el("strong", "", "Enable notifications"), el("small", "", "Receive ARFTECH updates and offers without separate settings."));
    label.append(toggle, copy);
    prefs.append(label, el("p", "", "Important account and transaction notices remain available."));
    status = el("span", "customer-notification-preference-note");
    status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
    prefs.append(status);
    dialog.append(close, heading, list, prefs);
    dialog.addEventListener("click", event => { if (event.target === dialog) closeDialog(); });
    toggle.addEventListener("change", async () => {
      const enabled = toggle.checked; toggle.disabled = true;
      // Request OS permission during the checkbox interaction, not after the API round trip.
      const permissionRequest = enabled ? requestPushPermissionFromGesture() : null;
      try {
        await request("/api/customer/notifications/preferences", {
          method: "PUT", body: { marketing_email_opt_in: enabled, marketing_in_app_opt_in: enabled },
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
          await request("/api/customer/notifications/preferences", { method: "PUT", body: { marketing_push_opt_in: false } });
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
          // Ask once at a natural app-entry point; the system prompt is opened only
          // after the customer taps the explicit Allow Notifications button.
          await maybeShowNotificationPrompt();
        }
      } catch { /* Sign-in is optional on public pages. */ }
    })();
  }
})();