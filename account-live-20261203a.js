console.info('[ARFTECH] customer dashboard build: 2026-12-02-live-jwt-fix1');
const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
const PLATFORM_API_URL = "https://api.arftech.com.ng";
let auth;
let authClient;
const note = document.querySelector("#account-note");
let authReady;
function ensureAuthReady() {
  if (!authReady) {
    authReady = withCustomerTimeout(
      import("https://esm.sh/@neondatabase/auth@latest?bundle"),
      10000,
      "The secure sign-in service is taking too long to load. Please try again shortly.",
    ).then(({ createInternalNeonAuth }) => {
      if (typeof createInternalNeonAuth !== "function") throw new Error("Neon Auth JWT client did not load correctly.");
      auth = createInternalNeonAuth(AUTH_URL);
      authClient = auth.adapter;
      if (typeof auth.getJWTToken !== "function") throw new Error("Neon Auth JWT method is unavailable.");
      return authClient;
    }).catch(error => {
      // Allow the visible retry action to make a fresh import after a transient
      // network or CDN failure instead of reusing a permanently rejected promise.
      authReady = null;
      auth = null;
      authClient = null;
      throw error;
    });
  }
  return authReady;
}

function showNote(message, state = "") {
  note.textContent = message || "";
  note.dataset.state = state;
}
function showView(name) {
  document.querySelector("#signed-in-view").hidden = name !== "signed-in";
  document.querySelector("#signin-view").hidden = name !== "signin";
  document.querySelector("#session-restore-view").hidden = name !== "restoring";
  showNote("");
  if (name === "signed-in") {
    void loadCustomerNotifications();
    void maybePromptForCustomerNotifications();
    if (location.hash === "#customer-notifications") openCustomerNotificationDialog();
  }
}
function reportError(error) {
  showNote(error?.message || error?.error?.message || "Something went wrong. Please try again.", "error");
}

let customerNotificationLoadInFlight = false;
let customerNotificationPreferenceSaving = false;

function updateCustomerNotificationCount(count) {
  const badge = document.querySelector("#customer-notification-count");
  const bell = document.querySelector("#customer-notification-bell");
  const value = Math.max(0, Number(count) || 0);
  if (badge) { badge.textContent = value > 99 ? "99+" : String(value); badge.hidden = value === 0; }
  if (bell) bell.setAttribute("aria-label", "Notifications, unread count " + value);
}

function renderCustomerNotifications(items) {
  const list = document.querySelector("#customer-notification-list");
  if (!list) return;
  list.replaceChildren();
  if (!Array.isArray(items) || !items.length) {
    const empty = document.createElement("p");
    empty.className = "customer-notification-empty";
    empty.textContent = "You're all caught up. New company updates will appear here.";
    list.append(empty); return;
  }
  for (const item of items) {
    const card = document.createElement("article");
    card.className = "customer-notification-card" + (item.read_at ? "" : " is-unread");
    const top = document.createElement("div"); top.className = "customer-notification-card-top";
    const category = document.createElement("span"); category.className = "customer-notification-category";
    category.textContent = String(item.category || "update").replaceAll("_", " ");
    const date = document.createElement("time"); date.className = "customer-notification-date";
    const created = item.created_at ? new Date(item.created_at) : null;
    date.dateTime = created && !Number.isNaN(created.getTime()) ? created.toISOString() : "";
    date.textContent = created && !Number.isNaN(created.getTime()) ? created.toLocaleString() : "";
    top.append(category, date);
    const title = document.createElement("h3"); title.textContent = String(item.title || "ARFTECH update");
    const bodyText = String(item.body || "");
    const body = document.createElement("p"); body.textContent = bodyText.replace("https://wa.me/message/EKTTW3QR2TYYC1", "").trim();
    card.append(top, title, body);
    if (bodyText.includes("https://wa.me/message/EKTTW3QR2TYYC1")) {
      const support = document.createElement("a"); support.className = "customer-notification-support-link";
      support.href = "https://wa.me/message/EKTTW3QR2TYYC1"; support.target = "_blank"; support.rel = "noopener noreferrer";
      support.textContent = "Contact Customer Support on WhatsApp"; card.append(support);
    }
    const actions = document.createElement("div"); actions.className = "customer-notification-actions";
    if (typeof item.action_url === "string" && item.action_url.startsWith("/") && !item.action_url.startsWith("//")) {
      const open = document.createElement("a"); open.href = item.action_url; open.textContent = "View details"; actions.append(open);
    }
    if (!item.read_at && item.id) {
      const read = document.createElement("button"); read.type = "button"; read.textContent = "Mark as read";
      read.addEventListener("click", async () => {
        read.disabled = true;
        try {
          await customerRequest("/api/customer/notifications/" + encodeURIComponent(item.id) + "/read", { method: "POST" });
          await loadCustomerNotifications();
        } catch (error) {
          read.disabled = false;
          showSectionNote("#customer-notification-preference-note", error.message || "Could not update this notification.", "error");
        }
      });
      actions.append(read);
    }
    if (actions.childElementCount) card.append(actions);
    list.append(card);
  }
}

async function loadCustomerNotifications() {
  if (!activeCustomerUser || customerNotificationLoadInFlight) return;
  customerNotificationLoadInFlight = true;
  const list = document.querySelector("#customer-notification-list");
  try {
    const [inbox, preferences] = await Promise.all([
      customerRequest("/api/customer/notifications?limit=30"),
      customerRequest("/api/customer/notifications/preferences"),
    ]);
    renderCustomerNotifications(inbox.notifications || []);
    updateCustomerNotificationCount(inbox.unread_count);
    const readAll = document.querySelector("#customer-notification-read-all");
    if (readAll) readAll.hidden = !(Number(inbox.unread_count) > 0);
    const enabled = document.querySelector("#customer-notifications-enabled");
    if (enabled && !customerNotificationPreferenceSaving) {
      enabled.checked = preferences.preferences?.marketing_in_app_opt_in === true;
      const preferencePanel = enabled.closest(".customer-notification-preferences");
      if (preferencePanel) {
        preferencePanel.hidden = enabled.checked && "Notification" in window && Notification.permission === "granted";
      }
    }
  } catch {
    if (list && !list.children.length) {
      const message = document.createElement("p");
      message.className = "customer-notification-empty";
      message.textContent = "Notifications are temporarily unavailable. Please try again shortly.";
      list.replaceChildren(message);
    }
    updateCustomerNotificationCount(0);
    showSectionNote("#customer-notification-preference-note", "Notification settings could not be loaded just now.", "error");
  } finally { customerNotificationLoadInFlight = false; }
}

document.querySelector("#customer-notification-read-all")?.addEventListener("click", async (event) => {
  const button = event.currentTarget; button.disabled = true;
  try {
    await customerRequest("/api/customer/notifications/read-all", { method: "POST" });
    await loadCustomerNotifications();
  } catch (error) {
    showSectionNote("#customer-notification-preference-note", error.message || "Could not update your notifications.", "error");
  } finally { button.disabled = false; }
});

function openCustomerNotificationDialog() {
  const dialog = document.querySelector("#customer-notifications");
  if (!dialog) return;
  if (!dialog.open) dialog.showModal();
  void loadCustomerNotifications();
}
document.querySelector("#customer-notification-bell")?.addEventListener("click", openCustomerNotificationDialog);
document.querySelector("#customer-notification-close")?.addEventListener("click", () => {
  document.querySelector("#customer-notifications")?.close();
});
document.querySelector("#customer-notifications")?.addEventListener("click", (event) => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
if (location.hash === "#customer-notifications") {
  const openWhenSignedIn = () => {
    if (activeCustomerUser) openCustomerNotificationDialog();
  };
  window.addEventListener("customer-authenticated", openWhenSignedIn, { once: true });
  window.setTimeout(openWhenSignedIn, 0);
}

function customerPushApplicationKey(value) {
  const base64 = String(value).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(value).length + 3) % 4);
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
}
function beginCustomerNotificationPermissionRequest() {
  if (!("Notification" in window)) return Promise.resolve("unsupported");
  if (Notification.permission !== "default") return Promise.resolve(Notification.permission);
  try { return Notification.requestPermission(); }
  catch { return Promise.resolve("denied"); }
}
async function enableCustomerPushNotifications(permissionRequest) {
  if (!window.isSecureContext || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    throw new Error("This browser cannot receive device notifications. Your account inbox can still be used.");
  }
  const permission = await (permissionRequest || Promise.resolve(Notification.permission));
  if (permission !== "granted") throw new Error("Allow notifications in your browser settings to receive device alerts. Your account inbox remains available.");
  const keyResponse = await fetch(PLATFORM_API_URL + "/api/customer/notifications/push-public-key", { cache: "no-store" });
  if (!keyResponse.ok) throw new Error("Device notifications are temporarily unavailable. Your account inbox remains enabled.");
  const keyData = await keyResponse.json();
  if (!keyData.public_key) throw new Error("Device notifications are not configured yet. Your account inbox remains enabled.");
  const registration = await navigator.serviceWorker.ready;
  if (!registration.pushManager) throw new Error("This device does not support push notifications. Your account inbox remains available.");
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: customerPushApplicationKey(keyData.public_key),
  });
  await customerRequest("/api/customer/notifications/preferences", {
    method: "PUT", body: { marketing_push_opt_in: true },
  });
  try {
    await customerRequest("/api/customer/notifications/push-subscription", {
      method: "POST", body: subscription.toJSON(),
    });
  } catch (error) {
    await customerRequest("/api/customer/notifications/preferences", {
      method: "PUT", body: { marketing_push_opt_in: false },
    }).catch(() => {});
    throw error;
  }
  return true;
}
async function maybePromptForCustomerNotifications() {
  if (!activeCustomerUser) return;
  try {
    if (sessionStorage.getItem("arftech-notification-prompt-dismissed") === "1") return;
  } catch {}
  let preferences;
  try {
    const result = await customerRequest("/api/customer/notifications/preferences");
    preferences = result.preferences || {};
  } catch { return; }
  const permission = "Notification" in window ? Notification.permission : "unsupported";
  if (preferences.marketing_in_app_opt_in === true &&
      (preferences.marketing_push_opt_in === true || permission === "denied" || permission === "unsupported")) return;
  const dialog = document.createElement("aside");
  dialog.className = "customer-notification-permission-dialog";
  dialog.setAttribute("role", "region");
  dialog.setAttribute("aria-label", "ARFTECH notification invitation");
  const content = document.createElement("div"); content.className = "customer-notification-permission-content";
  const eyebrow = document.createElement("span"); eyebrow.className = "dash-eyebrow"; eyebrow.textContent = "STAY IN THE LOOP";
  const title = document.createElement("h2"); title.id = "arf-account-notification-permission-title"; title.textContent = "Never miss an ARFTECH update";
  const description = document.createElement("p"); description.textContent = "Get notified about new products, restocks, homepage announcements and useful platform updates. You can change your preferences at any time.";
  const actions = document.createElement("div"); actions.className = "customer-notification-permission-actions";
  const allow = document.createElement("button"); allow.type = "button"; allow.className = "customer-notification-permission-allow"; allow.textContent = "Allow notifications";
  const later = document.createElement("button"); later.type = "button"; later.className = "customer-notification-permission-later"; later.textContent = "Not now";
  const note = document.createElement("p"); note.className = "customer-notification-permission-note"; note.textContent = "Your phone or browser may ask you to confirm. Device alerts can only be enabled with your approval.";
  const dismiss = () => {
    try { sessionStorage.setItem("arftech-notification-prompt-dismissed", "1"); } catch {}
    dialog.remove();
  };
  later.addEventListener("click", dismiss);
  allow.addEventListener("click", async () => {
    allow.disabled = true; allow.textContent = "Enabling…";
    const permissionRequest = beginCustomerNotificationPermissionRequest();
    try {
      await customerRequest("/api/customer/notifications/preferences", {
        method: "PUT", body: { marketing_in_app_opt_in: true },
      });
      let pushWarning = "";
      try { await enableCustomerPushNotifications(permissionRequest); }
      catch (error) { pushWarning = error?.message || "Device alerts could not be enabled."; }
      dismiss();
      if (pushWarning) showSectionNote("#customer-notification-preference-note",
        "Your ARFTECH inbox is enabled. " + pushWarning, "warning");
    } catch (error) {
      allow.disabled = false; allow.textContent = "Allow notifications";
      note.textContent = error?.message || "We couldn't save your choice. Please try again.";
    }
  });
  actions.append(allow, later); content.append(eyebrow, title, description, actions, note);
  dialog.append(content); document.body.append(dialog);

}

async function disableCustomerPushNotifications() {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  await customerRequest("/api/customer/notifications/push-subscription", {
    method: "DELETE", body: subscription.toJSON(),
  }).catch(() => {});
  await subscription.unsubscribe().catch(() => {});
}

document.querySelector("#customer-notifications-enabled")?.addEventListener("change", async (event) => {
  const input = event.currentTarget;
  const enabled = input.checked;
  input.disabled = true;
  const permissionRequest = enabled ? beginCustomerNotificationPermissionRequest() : null;
  customerNotificationPreferenceSaving = true;
  showSectionNote("#customer-notification-preference-note",
    enabled ? "Enabling notifications on this device…" : "Turning notifications off…");
  try {
    if (enabled) {
      await customerRequest("/api/customer/notifications/preferences", {
        method: "PUT", body: { marketing_in_app_opt_in: true },
      });
      let pushWarning = "";
      try {
        await enableCustomerPushNotifications(permissionRequest);
      } catch (error) {
        pushWarning = error?.message || "Account notifications are enabled; device alerts need browser permission.";
      }
      showSectionNote("#customer-notification-preference-note", pushWarning || "Notifications are enabled.", pushWarning ? "warning" : "success");
    } else {
      await disableCustomerPushNotifications();
      await customerRequest("/api/customer/notifications/preferences", {
        method: "PUT", body: { marketing_in_app_opt_in: false, marketing_push_opt_in: false },
      });
    }
    if (!enabled) showSectionNote("#customer-notification-preference-note",
      "Promotional notifications are turned off. Important account notices remain available.");
  } catch (error) {
    input.checked = !enabled;
    showSectionNote("#customer-notification-preference-note",
      error?.message || "Your notification setting could not be saved.", "error");
  } finally {
    input.disabled = false;
    customerNotificationPreferenceSaving = false;
    void loadCustomerNotifications();
  }
});

async function withCustomerTimeout(promise, milliseconds, message) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function getCustomerAccessToken() {
  await ensureAuthReady();
  const token = await withCustomerTimeout(
    auth.getJWTToken(),
    12000,
    "Your secure customer session took too long to respond. Please refresh the dashboard.",
  );
  if (typeof token !== "string" || !token.length) {
    throw new Error("Your customer access token could not be issued. Please sign in again.");
  }
  return token;
}
async function customerRequest(path, options = {}) {
  const token = await getCustomerAccessToken();
  const method = String(options.method || "GET").toUpperCase();
  const retryableRead = method === "GET";
  let response;
  let lastTransportError;
  for (let attempt = 0; attempt < (retryableRead ? 2 : 1); attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      response = await fetch(PLATFORM_API_URL + path, {
        method,
        headers: {
          Authorization: "Bearer " + token,
          ...(options.body ? { "Content-Type": "application/json" } : {}),
        },
        ...(options.body ? { body: JSON.stringify(options.body) } : {}),
        cache: "no-store",
        signal: controller.signal,
      });
      if (retryableRead && attempt === 0 && [429, 502, 503, 504].includes(response.status)) {
        await response.body?.cancel().catch(() => {});
        await new Promise(resolve => setTimeout(resolve, 300));
        continue;
      }
      break;
    } catch (error) {
      lastTransportError = error;
      if (!retryableRead || attempt > 0) {
        if (error?.name === "AbortError") {
          throw new Error("The secure customer service did not respond in time. Please try again shortly.");
        }
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 300));
    } finally {
      clearTimeout(timer);
    }
  }
  if (!response) {
    if (lastTransportError?.name === "AbortError") {
      throw new Error("The secure customer service did not respond in time. Please try again shortly.");
    }
    throw lastTransportError || new Error("The secure customer service is temporarily unavailable.");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = result.message || result.error || "No error details were returned.";
    const message = result.error === "unauthorized"
      ? "Your Google session is active, but the customer API could not verify its access token."
      : "Customer API returned HTTP " + response.status + " from " + response.url + " (" + detail + ").";
    const requestError = new Error(message);
    requestError.code = result.error || null;
    requestError.status = response.status;
    requestError.payload = result;
    throw requestError;
  }
  return result;
}
window.arftechGetIdentityCatalogue = () => customerRequest("/api/customer/identity/services");
function setText(selector, value) {
  const element = document.querySelector(selector);
  if (element) element.textContent = value ?? "";
}
const CUSTOMER_LOCAL_AVATAR_LEGACY_KEY = "arftech:customer-avatar:device-local:v1";
const CUSTOMER_LOCAL_AVATAR_KEY_PREFIX = "arftech:customer-avatar:device-local:v2:";
function getCustomerLocalAvatarKey(user = activeCustomerUser) {
  // Never use one browser-wide key: shared devices may have multiple customer accounts.
  const principal = user && (user.id || user.sub);
  return principal ? CUSTOMER_LOCAL_AVATAR_KEY_PREFIX + encodeURIComponent(String(principal)) : "";
}
function getCustomerLocalAvatar(user = activeCustomerUser) {
  const key = getCustomerLocalAvatarKey(user);
  if (!key) return "";
  try {
    const value = localStorage.getItem(key) || "";
    return value.startsWith("data:image/") ? value : "";
  } catch { return ""; }
}
// The previous key was shared by every account on this browser and has no reliable owner.
// Remove it rather than showing one customer's image to another customer.
try { localStorage.removeItem(CUSTOMER_LOCAL_AVATAR_LEGACY_KEY); } catch {}
function showAvatar(user) {
  // Customer-selected images stay in this browser, under this signed-in account only.
  const src = getCustomerLocalAvatar(user) || user.image || user.picture || "";
  const fallback = document.querySelector("#customer-avatar-fallback");
  const avatar = document.querySelector("#customer-avatar");
  if (avatar) {
    if (src) {
      avatar.src = src;
      avatar.hidden = false;
      if (fallback) fallback.hidden = true;
    } else {
      avatar.hidden = true;
      avatar.removeAttribute("src");
      if (fallback) fallback.hidden = false;
    }
  }
  const profileAvatar = document.querySelector("#profile-avatar");
  if (profileAvatar) {
    if (src) { profileAvatar.src = src; profileAvatar.hidden = false; }
    else { profileAvatar.hidden = true; profileAvatar.removeAttribute("src"); }
  }
  const clearButton = document.querySelector("#profile-avatar-clear");
  if (clearButton) clearButton.hidden = !getCustomerLocalAvatar();
}
function bindCustomerLocalAvatar() {
  const input = document.querySelector("#profile-avatar-file");
  const clearButton = document.querySelector("#profile-avatar-clear");
  if (!input || input.dataset.bound === "true") return;
  input.dataset.bound = "true";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    const storageKey = getCustomerLocalAvatarKey(activeCustomerUser);
    if (!storageKey) {
      showSectionNote("#profile-note", "Sign in again before saving a profile photo. No photo was uploaded.", "error");
      input.value = "";
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      showSectionNote("#profile-note", "Choose a JPG, PNG or WebP photo no larger than 2 MB.", "error");
      input.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (typeof reader.result !== "string" || !reader.result.startsWith("data:image/")) throw new Error("invalid_image");
        if (!storageKey) throw new Error("customer_identity_unavailable");
        localStorage.setItem(storageKey, reader.result);
        if (getCustomerLocalAvatarKey(activeCustomerUser) === storageKey) {
          showAvatar(activeCustomerUser || {});
          showSectionNote("#profile-note", "Your profile photo is saved on this device for this account only. It has not been uploaded.", "success");
        }
      } catch {
        showSectionNote("#profile-note", "This browser could not save the photo locally. Your profile details were not changed.", "error");
      }
    };
    reader.onerror = () => showSectionNote("#profile-note", "The photo could not be read. Please choose another image.", "error");
    reader.readAsDataURL(file);
  });
  clearButton?.addEventListener("click", () => {
    const storageKey = getCustomerLocalAvatarKey(activeCustomerUser);
    if (storageKey) {
      try { localStorage.removeItem(storageKey); } catch {}
    }
    input.value = "";
    showAvatar(activeCustomerUser || {});
    showSectionNote("#profile-note", "Your profile photo for this account has been removed from this device.", "success");
  });
}
function appendOrderSupportLink(card, category, reference) {
  const safeReference = String(reference || "").trim().slice(0, 120);
  const subject = "ARFTECH support — " + String(category || "account").toUpperCase();
  const body = [
    "Hello ARFTECH Support,",
    "",
    "I need help with this " + String(category || "account") + " record.",
    "Reference: " + (safeReference || "I do not have the reference"),
    "",
    "Please help me review this request.",
    "",
    "I will not include passwords, one-time codes, BVN, NIN or other sensitive identity information in this email.",
  ].join("\n");
  const link = document.createElement("a");
  link.className = "dash-link account-order-support";
  link.href = "mailto:info@arftech.com.ng?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  link.textContent = "Get help with this " + (category === "store order" ? "order" : "service");
  link.setAttribute("aria-label", "Email ARFTECH support about " + (safeReference || category || "this record"));
  card.append(link);
}
function appendStoreOrderProgress(card, order) {
  const payment = String(order.payment_status || order.provider_payment_status || "").toLowerCase();
  const stock = String(order.stock_commit_status || "").toLowerCase();
  const stockJob = String(order.stock_processing_status || "").toLowerCase();
  const dispatchAt = order.dispatched_at ? new Date(order.dispatched_at) : null;
  const validDispatchAt = dispatchAt && !Number.isNaN(dispatchAt.getTime()) ? dispatchAt : null;

  const paymentLabel = payment === "paid" ? "Payment confirmed"
    : ["failed", "reversed", "refunded"].includes(payment) ? "Payment " + payment
    : payment ? "Awaiting payment confirmation" : "Payment status unavailable";
  const stockLabel = stock === "committed" ? "Stock confirmed"
    : stock === "reconciliation_required" || stockJob === "manual_review" ? "Stock review in progress"
    : stock === "pending" || stockJob === "pending" || stockJob === "processing" ? "Stock confirmation pending"
    : payment === "paid" ? "Awaiting stock confirmation" : "After payment confirmation";
  const dispatchLabel = validDispatchAt ? "Dispatched"
    : stock === "committed" ? "Not dispatched yet" : "Awaiting stock confirmation";

  const progress = document.createElement("section");
  progress.className = "account-order-progress";
  progress.setAttribute("aria-label", "Order progress");
  const heading = document.createElement("strong");
  heading.className = "account-order-progress-title";
  heading.textContent = "Order progress";
  progress.append(heading);

  const stages = [
    { title: "Payment", label: paymentLabel, done: payment === "paid", attention: ["failed", "reversed", "refunded"].includes(payment) },
    { title: "Stock processing", label: stockLabel, done: stock === "committed", attention: stock === "reconciliation_required" || stockJob === "manual_review" },
    { title: "Dispatch", label: validDispatchAt ? "Dispatched " + validDispatchAt.toLocaleString() : dispatchLabel, done: Boolean(validDispatchAt), attention: false },
  ];
  const list = document.createElement("ol");
  list.className = "account-order-progress-list";
  for (const stage of stages) {
    const item = document.createElement("li");
    item.className = "account-order-progress-step" + (stage.done ? " is-complete" : "") + (stage.attention ? " needs-attention" : "");
    const name = document.createElement("span");
    name.className = "account-order-progress-name";
    name.textContent = stage.title;
    const state = document.createElement("span");
    state.className = "account-order-progress-state";
    state.textContent = stage.label;
    item.append(name, state);
    list.append(item);
  }
  progress.append(list);
  const note = document.createElement("p");
  note.className = "account-order-progress-note";
  note.textContent = "Payment confirmation, stock processing and dispatch are separate steps. Dispatch is shown only after ARFTECH records dispatch.";
  progress.append(note);
  card.append(progress);
}

function renderOrders(orders, append = false, serviceOrders = []) {
  const container = document.querySelector("#customer-orders");
  if (!append) container.replaceChildren();
  if (!orders.length && !serviceOrders.length && !append) {
    const empty = document.createElement("div");
    empty.className = "dash-empty";
    const heading = document.createElement("strong");
    heading.textContent = "No orders yet";
    const link = document.createElement("a");
    link.href = "store.html";
    link.textContent = "Explore Unique Store";
    empty.append(heading, link);
    container.append(empty);
    return;
  }
  const combinedOrders = [
    ...orders.map(order => ({ ...order, _record_type: "store" })),
    ...serviceOrders.map(order => ({ ...order, _record_type: "service" })),
  ].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  // Render every record in the currently loaded page; older pages are fetched on demand.
  for (const order of combinedOrders) {
    if (order._record_type === "service") {
      const card = document.createElement("article");
      card.className = "account-order";
      const head = document.createElement("div");
      head.className = "account-order-head";
      const number = document.createElement("strong");
      number.textContent = String(order.service_type || "service").toUpperCase() + " · " + (order.provider_reference || order.request_id || "Service request");
      const status = document.createElement("span");
      status.className = "order-status";
      const state = String(order.status || "pending").toLowerCase();
      status.textContent = state === "unknown" ? "Awaiting provider confirmation" : state.replaceAll("_", " ");
      head.append(number, status);
      const details = document.createElement("p");
      const amount = Number(order.amount_kobo || 0) / 100;
      const recipient = String(order.recipient_phone || "");
      details.textContent = money(amount, order.currency || "NGN") + (recipient ? " · " + recipient : "");
      card.append(head, details);
      if (order.bundle_code || order.plan_name) {
        const plan = document.createElement("p");
        plan.textContent = String(order.plan_name || order.bundle_code);
        card.append(plan);
      }
      const date = document.createElement("p");
      date.textContent = order.created_at ? new Date(order.created_at).toLocaleString() : "";
      card.append(date);
      appendOrderSupportLink(card, String(order.service_type || 'digital service'), order.request_id || order.provider_reference);
      container.append(card);
      continue;
    }
    const card = document.createElement("article");
    card.className = "account-order";
    const head = document.createElement("div");
    head.className = "account-order-head";
    const number = document.createElement("strong");
    number.textContent = order.order_number || "Order";
    const status = document.createElement("span");
    status.className = "order-status";
    const rawStatus = String(order.status || "pending").replaceAll("_", " ");
    status.textContent = rawStatus;
    head.append(number, status);
    const currency = order.currency || "NGN";
    const formatOrderAmount = value => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(Number(value || 0));
    const total = document.createElement("p");
    total.className = "account-order-total";
    total.textContent = "Order total · " + formatOrderAmount(order.grand_total);
    const date = document.createElement("p");
    date.textContent = order.created_at ? new Date(order.created_at).toLocaleString() : "";
    card.append(head, total, date);

    const priceRows = [
      ["Items subtotal", order.subtotal],
      ["Discount", order.discount_total, true],
      ["Delivery", order.delivery_total],
      ["Tax", order.tax_total],
    ].filter(([, value]) => value !== null && value !== undefined && Number.isFinite(Number(value)) && Number(value) !== 0);
    if (priceRows.length) {
      const breakdown = document.createElement("dl");
      breakdown.className = "account-order-price-breakdown";
      for (const [label, value, isDiscount] of priceRows) {
        const row = document.createElement("div");
        row.className = "account-order-price-row";
        const name = document.createElement("dt");
        name.textContent = label;
        const amount = document.createElement("dd");
        amount.textContent = (isDiscount ? "−" : "") + formatOrderAmount(value);
        row.append(name, amount);
        breakdown.append(row);
      }
      card.append(breakdown);
    }
    appendStoreOrderProgress(card, order);
    appendOrderSupportLink(card, 'store order', order.order_number || order.id);
    if (Array.isArray(order.items) && order.items.length) {
      const list = document.createElement("ul");
      list.className = "account-order-items";
      for (const item of order.items) {
        const li = document.createElement("li");
        li.textContent = (item.product_name || "Item") + " × " + Number(item.quantity || 0);
        const allocations = Array.isArray(item.batch_allocations) ? item.batch_allocations : [];
        if (allocations.length) {
          const batchList = document.createElement("div");
          batchList.className = "account-order-batches";
          const label = document.createElement("strong");
          label.textContent = "Actual dispatch batch details";
          batchList.append(label);
          for (const allocation of allocations) {
            const detail = document.createElement("small");
            detail.textContent = "Lot " + String(allocation.lot_number || "Not recorded") +
              " · " + Number(allocation.quantity || 0) + " unit(s)" +
              " · MFG " + formatBatchDate(allocation.manufactured_on) +
              " · EXP " + formatBatchDate(allocation.expires_on);
            batchList.append(detail);
          }
          li.append(batchList);
        }
        list.append(li);
      }
      card.append(list);
    }
    container.append(card);
  }
}

function formatBatchDate(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleDateString();
}
function money(value, currency = "NGN") {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(Number(value || 0));
}
function showSectionNote(selector, message, state = "") {
  const el = document.querySelector(selector);
  if (!el) return;
  el.textContent = message || "";
  el.dataset.state = state;
}

function showInsufficientWalletPrompt(selector, error, fallbackRequiredKobo = 0) {
  if (error?.code !== "insufficient_wallet_balance") return false;
  const el = document.querySelector(selector);
  if (!el) return false;
  const details = error.payload || {};
  const available = Number(details.available_balance_kobo);
  const required = Number(details.required_amount_kobo || fallbackRequiredKobo);
  const shortfall = Number(details.shortfall_kobo ?? (required - available));
  const parts = ["Your ARFTECH Wallet balance is insufficient. No debit was made."];
  if (Number.isSafeInteger(available) && available >= 0 &&
      Number.isSafeInteger(required) && required > 0 &&
      Number.isSafeInteger(shortfall) && shortfall > 0) {
    parts.push("Available: " + money(available / 100) + ". Required: " + money(required / 100) + ". Please add at least " + money(shortfall / 100) + ".");
  } else {
    parts.push("Please add funds to your wallet, then try again.");
  }
  const message = document.createElement("span");
  message.textContent = parts.join(" ");
  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "account-action";
  addButton.textContent = "Add money to wallet";
  addButton.style.cssText = "display:block;margin-top:10px";
  addButton.addEventListener("click", () => {
    const fundingButton = document.querySelector("#wallet-funding-panel button");
    if (fundingButton) fundingButton.click();
    else document.querySelector("#open-wallet-funding")?.click();
  });
  el.replaceChildren(message, addButton);
  el.dataset.state = "error";
  return true;
}
async function loadCustomerProfile() {
  try {
    const result = await customerRequest("/api/customer/profile");
    const profile = result.profile || {};
    document.querySelector("#profile-phone").value = profile.phone_number || "";
    document.querySelector("#profile-country").value = profile.country_code || "NG";
    document.querySelector("#profile-currency").value = profile.preferred_currency || "NGN";
    showSectionNote("#profile-note", "");
  } catch (error) {
    showSectionNote("#profile-note", "Profile details could not be loaded yet. " + (error.message || ""), "error");
  }
}

function walletFundingPanel() {
  let panel = document.querySelector("#wallet-funding-panel");
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "wallet-funding-panel";
    panel.className = "dash-stat";
    panel.style.cssText = "margin:18px 0;padding:18px;border:1px solid var(--dash-line);border-radius:14px";
    const walletSection = document.querySelector("#wallet");
    const anchor = document.querySelector("#wallet-transactions");
    if (walletSection && anchor?.parentElement === walletSection) {
      walletSection.insertBefore(panel, anchor);
    } else {
      walletSection?.append(panel);
    }
  }
  return panel;
}

function showWalletPaymentResult(title, message, state = "", details = []) {
  let dialog = document.querySelector("#wallet-payment-result");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "wallet-payment-result";
    dialog.setAttribute("aria-labelledby", "wallet-payment-result-title");
    dialog.setAttribute("aria-describedby", "wallet-payment-result-message");
    dialog.style.cssText = "width:min(92vw,460px);max-width:460px;max-height:min(86vh,720px);overflow:auto;border:1px solid var(--dash-line);border-radius:22px;padding:0;color:var(--dash-text);background:var(--dash-card);box-shadow:0 24px 80px rgba(0,0,0,.32)";
    dialog.innerHTML = '<div class="wallet-result-shell" style="padding:clamp(20px,5vw,30px);text-align:center"><div data-result-icon aria-hidden="true" style="display:grid;place-items:center;width:64px;height:64px;margin:0 auto 16px;border-radius:50%;font-size:2rem;font-weight:800;background:#e7f6ec;color:#14743d">✓</div><span data-result-kicker style="display:block;font-size:.72rem;font-weight:800;letter-spacing:.14em;color:var(--dash-muted);margin-bottom:8px">ARFDIGITAL SERVICE</span><h2 id="wallet-payment-result-title" data-result-title style="font-size:clamp(1.25rem,5vw,1.55rem);line-height:1.2;margin:0 0 10px"></h2><p id="wallet-payment-result-message" data-result-message role="status" aria-live="polite" style="line-height:1.6;margin:0"></p><div data-result-details style="display:grid;gap:0;text-align:left;margin:20px 0;border:1px solid var(--dash-line);border-radius:14px;overflow:hidden"></div><button type="button" data-result-close class="account-action" style="width:100%;min-height:48px">Done</button></div>';
    document.body.append(dialog);
    dialog.querySelector("[data-result-close]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener("cancel", event => { event.preventDefault(); dialog.close(); });
  }
  dialog.querySelector("[data-result-title]").textContent = title;
  dialog.querySelector("[data-result-message]").textContent = message;
  const icon = dialog.querySelector("[data-result-icon]");
  const success = state === "success";
  icon.textContent = success ? "✓" : state === "pending" ? "…" : "!";
  icon.style.background = success ? "#e7f6ec" : state === "pending" ? "#fff5df" : "#fff0f0";
  icon.style.color = success ? "#14743d" : state === "pending" ? "#986000" : "#a32828";
  const detailList = dialog.querySelector("[data-result-details]");
  detailList.replaceChildren();
  for (const item of Array.isArray(details) ? details : []) {
    if (!item || !String(item.label || "").trim() || item.value == null || !String(item.value).trim()) continue;
    const row = document.createElement("div");
    row.style.cssText = "display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding:11px 13px;border-bottom:1px solid var(--dash-line);font-size:.86rem";
    const label = document.createElement("span");
    label.style.cssText = "color:var(--dash-muted);flex:0 0 auto";
    label.textContent = String(item.label);
    const value = document.createElement("strong");
    value.style.cssText = "text-align:right;overflow-wrap:anywhere;min-width:0";
    value.textContent = String(item.value);
    row.append(label, value);
    detailList.append(row);
  }
  if (!detailList.childElementCount) detailList.hidden = true;
  else detailList.hidden = false;
  dialog.dataset.state = state;
  if (!dialog.open) dialog.showModal();
}

function renderWalletFundingPanel() {
  const panel = walletFundingPanel();
  panel.replaceChildren();

  const heading = document.createElement("strong");
  heading.textContent = "Add money to your wallet";
  const copy = document.createElement("p");
  copy.textContent = "Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.";
  copy.style.cssText = "margin:8px 0 14px;color:var(--dash-muted);line-height:1.5";

  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;gap:10px;flex-wrap:wrap";
  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "account-action";
  addButton.textContent = "Add Money";
  const verifyButton = document.createElement("button");
  verifyButton.type = "button";
  verifyButton.className = "account-action";
  verifyButton.textContent = "Verify a Payment";
  actions.append(addButton, verifyButton);

  const limits = document.createElement("small");
  limits.textContent = "Minimum ₦100 · Maximum ₦1,000,000 per checkout";
  limits.style.cssText = "display:block;margin-top:10px;color:var(--dash-muted)";
  panel.append(heading, copy, actions, limits);

  let dialog = document.querySelector("#wallet-funding-dialog");
  // The service centre may place this panel inside the dialog. Move it back before
  // rebuilding so repeated wallet refreshes never orphan the funding controls.
  if (dialog && dialog.contains(panel)) walletQuickAccess()?.append(panel);
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "wallet-funding-dialog";
    dialog.style.cssText = "width:min(92vw,480px);max-width:480px;border:1px solid var(--dash-line);border-radius:18px;padding:0;color:var(--dash-text);background:var(--dash-card);box-shadow:0 24px 80px rgba(0,0,0,.28)";
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
    document.body.append(dialog);
  } else {
    dialog.replaceChildren();
  }
  const shell = document.createElement("div");
  shell.style.cssText = "padding:22px;display:grid;gap:14px";
  const dialogHead = document.createElement("div");
  dialogHead.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:12px";
  const dialogTitle = document.createElement("strong");
  dialogTitle.textContent = "ARFTECH Wallet";
  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "account-action";
  closeButton.textContent = "Close";
  closeButton.addEventListener("click", () => dialog.close());
  dialogHead.append(dialogTitle, closeButton);

  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.style.cssText = "margin:0;color:var(--dash-muted);line-height:1.5";

  const fundingForm = document.createElement("form");
  fundingForm.style.cssText = "display:grid;gap:12px";
  const amountLabel = document.createElement("label");
  amountLabel.textContent = "Amount (NGN)";
  amountLabel.style.cssText = "display:grid;gap:7px;font-size:.9rem;font-weight:700";
  const amountInput = document.createElement("input");
  amountInput.type = "number";
  amountInput.name = "amount";
  amountInput.min = "100";
  amountInput.max = "1000000";
  amountInput.step = "0.01";
  amountInput.required = true;
  amountInput.inputMode = "decimal";
  amountInput.placeholder = "Enter amount (₦100–₦1,000,000)";
  amountInput.autocomplete = "off";
  amountInput.style.cssText = "width:100%;box-sizing:border-box;padding:13px;border:1px solid var(--dash-line);border-radius:10px;font:inherit;background:var(--dash-bg);color:inherit";
  amountLabel.append(amountInput);
  const continueButton = document.createElement("button");
  continueButton.type = "submit";
  continueButton.className = "account-action";
  continueButton.textContent = "Continue to Paystack";
  fundingForm.append(amountLabel, continueButton);

  const verifyForm = document.createElement("form");
  verifyForm.hidden = true;
  verifyForm.style.cssText = "display:none;gap:12px";
  const referenceLabel = document.createElement("label");
  referenceLabel.textContent = "ARFTECH payment reference";
  referenceLabel.style.cssText = "display:grid;gap:7px;font-size:.9rem;font-weight:700";
  const referenceInput = document.createElement("input");
  referenceInput.type = "text";
  referenceInput.name = "reference";
  referenceInput.required = true;
  referenceInput.autocomplete = "off";
  referenceInput.placeholder = "arftech-wallet-…";
  referenceInput.pattern = "arftech-wallet-[a-fA-F0-9]{32}";
  referenceInput.title = "Enter the full ARFTECH wallet payment reference from your Paystack receipt.";
  referenceInput.style.cssText = "width:100%;box-sizing:border-box;padding:13px;border:1px solid var(--dash-line);border-radius:10px;font:inherit;background:var(--dash-bg);color:inherit";
  referenceLabel.append(referenceInput);
  const verifySubmit = document.createElement("button");
  verifySubmit.type = "submit";
  verifySubmit.className = "account-action";
  verifySubmit.textContent = "Verify Payment";
  verifyForm.append(referenceLabel, verifySubmit);

  shell.append(dialogHead, status, fundingForm, verifyForm);
  dialog.append(shell);

  addButton.addEventListener("click", () => {
    fundingForm.hidden = false;
    fundingForm.style.display = "grid";
    verifyForm.hidden = true;
    verifyForm.style.display = "none";
    status.textContent = "Enter the amount you want to add. You will review and pay securely on Paystack.";
    amountInput.value = "";
    if (!dialog.open) dialog.showModal();
    amountInput.focus();
  });
  verifyButton.addEventListener("click", () => {
    fundingForm.hidden = true;
    fundingForm.style.display = "none";
    verifyForm.hidden = false;
    verifyForm.style.display = "grid";
    status.textContent = "Enter the reference from your Paystack receipt. Verification checks the payment directly; it does not charge you again.";
    if (!dialog.open) dialog.showModal();
    referenceInput.focus();
  });

  fundingForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!fundingForm.reportValidity()) return;
    continueButton.disabled = true;
    continueButton.textContent = "Preparing secure checkout…";
    status.textContent = "Connecting securely to Paystack. Please wait and do not submit another request.";
    showSectionNote("#wallet-note", "Preparing your Paystack checkout…");
    try {
      const result = await customerRequest("/api/customer/wallet/fund", {
        method: "POST",
        body: { amount: amountInput.value },
      });
      const checkoutUrl = new URL(String(result?.funding?.authorization_url || ""));
      if (checkoutUrl.protocol !== "https:" || checkoutUrl.hostname !== "checkout.paystack.com") {
        throw new Error("Paystack did not return a valid secure checkout link. Please contact support before trying again.");
      }
      status.textContent = "Checkout is ready. Redirecting you to Paystack…";
      window.location.assign(checkoutUrl.href);
    } catch (error) {
      status.textContent = error.message || "Wallet funding could not be started.";
      showSectionNote("#wallet-note", status.textContent, "error");
      continueButton.disabled = false;
      continueButton.textContent = "Try again";
    }
  });

  verifyForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!verifyForm.reportValidity()) return;
    const reference = referenceInput.value.trim();
    if (!/^arftech-wallet-[a-f0-9]{32}$/i.test(reference)) {
      status.textContent = "That payment reference is not in the expected ARFTECH format.";
      return;
    }
    verifySubmit.disabled = true;
    verifySubmit.textContent = "Verifying…";
    status.textContent = "Checking this payment directly with Paystack. No new payment is being initiated.";
    try {
      const result = await customerRequest("/api/customer/wallet/fund/verify", {
        method: "POST",
        body: { reference },
      });
      dialog.close();
      await loadCustomerWallet();
      showWalletPaymentResult(
        result?.status === "posted" ? "Payment confirmed" : "Payment not yet confirmed",
        result?.status === "posted"
          ? "Paystack confirmed your payment and the ARFTECH Wallet has been updated."
          : result?.message || "Paystack has not confirmed this payment yet. No wallet credit has been made. Please wait before trying another payment.",
        result?.status === "posted" ? "success" : "pending"
      );
    } catch (error) {
      status.textContent = error.message || "We could not verify this payment. Please contact support before paying again.";
      showSectionNote("#wallet-note", status.textContent, "error");
    } finally {
      verifySubmit.disabled = false;
      verifySubmit.textContent = "Verify Payment";
    }
  });

  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.className = "account-action";
  refresh.textContent = "Refresh balance & activity";
  refresh.style.cssText = "margin-top:12px";
  refresh.addEventListener("click", async () => {
    refresh.disabled = true;
    refresh.textContent = "Refreshing…";
    try { await loadCustomerWallet(); }
    finally { refresh.disabled = false; refresh.textContent = "Refresh balance & activity"; }
  });
  panel.append(refresh);
}
function walletAccountPanel() {
  let panel = document.querySelector("#wallet-account-panel");
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "wallet-account-panel";
    panel.className = "dash-stat";
    panel.style.cssText = "margin:18px 0;padding:18px;border:1px solid var(--dash-line);border-radius:14px";
    const walletSection = document.querySelector("#wallet");
    const anchor = document.querySelector("#wallet-transactions");
    if (walletSection && anchor?.parentElement === walletSection) {
      walletSection.insertBefore(panel, anchor);
    } else {
      walletSection?.append(panel);
    }
  }
  return panel;
}
function renderWalletAccount(account) {
  const panel = walletAccountPanel();
  panel.replaceChildren();

  const heading = document.createElement("div");
  heading.className = "wallet-account-heading";
  const title = document.createElement("strong");
  title.className = "wallet-account-title";
  title.textContent = "Dedicated bank account";
  heading.append(title);
  panel.append(heading);

  if (account?.status === "active" && account.account_number) {
    const details = [
      ["Bank", account.bank_name || "Partner bank"],
      ["Account name", account.account_name || "ARFTECH customer"],
      ["Account number", account.account_number],
      ["Currency", account.currency || "NGN"],
    ];
    const grid = document.createElement("div");
    grid.className = "wallet-account-details";
    for (const [label, value] of details) {
      const item = document.createElement("div");
      item.className = "wallet-account-item";
      const name = document.createElement("span");
      name.textContent = label;
      const content = document.createElement("strong");
      content.textContent = String(value);
      if (label === "Account number") {
        item.dataset.accountNumber = "true";
        content.className = "wallet-account-number";
      }
      item.append(name, content);
      grid.append(item);
    }
    panel.append(grid);
    const instruction = document.createElement("p");
    instruction.className = "wallet-account-instruction";
    instruction.textContent = "Transfer to this account to fund your ARFTECH Wallet. Your balance updates after Paystack confirms the payment.";
    panel.append(instruction);
    return;
  }

  const status = document.createElement("span");
  status.className = "wallet-account-status";
  status.textContent = "Not available";
  heading.append(status);
}
async function verifyWalletFundingReturn() {
  const currentUrl = new URL(window.location.href);
  const reference = currentUrl.searchParams.get("reference") || currentUrl.searchParams.get("trxref");
  if (!reference || !/^arftech-wallet-[a-f0-9]{32}$/i.test(reference)) return;
  showSectionNote("#wallet-note", "Confirming your Paystack payment…");
  try {
    const result = await customerRequest("/api/customer/wallet/fund/verify", {
      method: "POST",
      body: { reference },
    });
    await loadCustomerWallet();
    showWalletPaymentResult(
      result?.status === "posted" ? "Payment confirmed" : "Payment awaiting confirmation",
      result?.status === "posted"
        ? "Paystack confirmed your payment and the ARFTECH Wallet has been updated."
        : result?.message || "Paystack has not confirmed this payment yet. No wallet credit has been made. Please wait before trying another payment.",
      result?.status === "posted" ? "success" : "pending"
    );
  } catch (error) {
    showSectionNote("#wallet-note", error.message || "We could not confirm the payment yet. Your wallet will update after Paystack verification.", "error");
    showWalletPaymentResult("Payment verification needs attention", error.message || "We could not confirm this payment yet. No new payment has been made.", "error");
  } finally {
    currentUrl.searchParams.delete("reference");
    currentUrl.searchParams.delete("trxref");
    window.history.replaceState({}, document.title, currentUrl.pathname + currentUrl.search + currentUrl.hash);
  }
}
async function loadCustomerWallet() {
  // Keep Add Money usable even when the balance/history API is temporarily unavailable.
  // Funding initialization is independent of the wallet summary read.
  try {
    renderWalletFundingPanel();
  } catch (error) {
    console.warn("[ARFTECH] Wallet funding panel could not be rendered.", error?.name || "Error");
  }
  const balance = document.querySelector("#wallet-balance");
  const status = document.querySelector("#wallet-status");
  const count = document.querySelector("#wallet-transaction-count");
  const list = document.querySelector("#wallet-transactions");
  try {
    const result = await customerRequest("/api/customer/wallet");
    const wallet = result?.wallet;
    console.info("[ARFTECH] Wallet response summary", {
      hasWallet: Boolean(wallet),
      hasBalance: wallet?.balance !== undefined && wallet?.balance !== null,
      hasTransactions: Array.isArray(result?.transactions),
      transactionCount: Array.isArray(result?.transactions) ? result.transactions.length : null,
    });
    const walletBalance = Number(wallet?.balance);
    if (!wallet || !Number.isFinite(walletBalance) || walletBalance < 0) {
      throw new Error("The wallet service returned an invalid balance response. Please refresh or contact support.");
    }

    // Apply the authoritative wallet summary before rendering optional panels.
    // A funding/account/history UI error must never turn a successful balance
    // response into an "Unavailable" wallet.
    balance.textContent = money(walletBalance, wallet.currency || "NGN");
    const welcomeBalance = document.querySelector("#welcome-wallet-balance");
    const welcomeState = document.querySelector("#welcome-wallet-state");
    if (welcomeBalance) welcomeBalance.textContent = money(walletBalance, wallet.currency || "NGN");
    if (welcomeState) welcomeState.textContent = "Wallet service connected";

    if (count) count.textContent = String(wallet.posted_transactions ?? 0);
    status.textContent = "Wallet service connected";
    const legal = document.querySelector("#wallet .account-legal");
    if (legal) legal.textContent = "Wallet top-ups are credited only after Paystack confirms the payment. ARFTECH cannot manually add funds to your balance.";

    const moneyIn = document.querySelector("#welcome-money-in");
    const moneyOut = document.querySelector("#welcome-money-out");
    const txCount = document.querySelector("#welcome-transactions-count");
    if (txCount) txCount.textContent = String(wallet.posted_transactions ?? 0);

    // Dedicated bank-account details are optional and do not gate the wallet balance.
    try {
      renderWalletAccount(result.account || null);
    } catch (error) {
      console.warn("[ARFTECH] Dedicated account panel could not be rendered.", error?.name || "Error");
    }

    // Transaction history and its summaries are isolated from the balance.
    try {
      const transactions = Array.isArray(result.transactions) ? result.transactions : [];
      const creditKobo = transactions
        .filter(tx => tx.direction === "credit" && String(tx.status || "").toLowerCase() === "posted")
        .reduce((sum, tx) => sum + Number(tx.amount_kobo || 0), 0);
      const debitKobo = transactions
        .filter(tx => tx.direction !== "credit" && String(tx.status || "").toLowerCase() === "posted")
        .reduce((sum, tx) => sum + Number(tx.amount_kobo || 0), 0);
      if (moneyIn) moneyIn.textContent = money(creditKobo / 100, wallet.currency || "NGN");
      if (moneyOut) moneyOut.textContent = money(debitKobo / 100, wallet.currency || "NGN");

      list.replaceChildren();
      if (!transactions.length) {
        const empty = document.createElement("div");
        empty.className = "dash-empty";
        const title = document.createElement("strong");
        title.textContent = "No wallet transactions yet";
        const copy = document.createElement("p");
        copy.textContent = "Your posted wallet activity will appear here.";
        empty.append(title, copy);
        list.append(empty);
      } else {
        for (const tx of transactions) {
          const card = document.createElement("article");
          card.className = "account-order";
          const head = document.createElement("div");
          head.className = "account-order-head";
          const title = document.createElement("strong");
          title.textContent = String(tx.description || tx.transaction_type || "Wallet transaction");
          const amount = document.createElement("strong");
          const sign = tx.direction === "credit" ? "+" : "−";
          amount.textContent = sign + money(Number(tx.amount_kobo || 0) / 100, wallet.currency || "NGN");
          head.append(title, amount);
          const meta = document.createElement("p");
          meta.textContent = [
            String(tx.status || "pending").replaceAll("_", " "),
            tx.created_at ? new Date(tx.created_at).toLocaleString() : ""
          ].filter(Boolean).join(" · ");
          card.append(head, meta);
          list.append(card);
        }
      }
      showSectionNote("#wallet-note", "");
    } catch (error) {
      if (moneyIn) moneyIn.textContent = "—";
      if (moneyOut) moneyOut.textContent = "—";
      list.replaceChildren();
      const empty = document.createElement("div");
      empty.className = "dash-empty";
      const title = document.createElement("strong");
      title.textContent = "Transaction history is temporarily unavailable";
      const copy = document.createElement("p");
      copy.textContent = "Your wallet balance is connected. Please refresh to try loading activity again.";
      empty.append(title, copy);
      list.append(empty);
      console.warn("[ARFTECH] Wallet transaction history could not be rendered.", error?.name || "Error");
    }
  } catch (error) {
    console.warn("[ARFTECH] Wallet summary could not be applied.", error?.name || "Error");
    balance.textContent = "Unavailable";
    const welcomeBalance = document.querySelector("#welcome-wallet-balance");
    const welcomeState = document.querySelector("#welcome-wallet-state");
    if (welcomeBalance) welcomeBalance.textContent = "Unavailable";
    if (welcomeState) welcomeState.textContent = "Wallet data could not be loaded";
    const moneyIn = document.querySelector("#welcome-money-in");
    const moneyOut = document.querySelector("#welcome-money-out");
    const txCount = document.querySelector("#welcome-transactions-count");
    if (moneyIn) moneyIn.textContent = "—";
    if (moneyOut) moneyOut.textContent = "—";
    if (txCount) txCount.textContent = "—";
    if (count) count.textContent = "—";
    status.textContent = "Secure wallet service is temporarily unavailable.";
    showSectionNote("#wallet-note", error.message || "Wallet details could not be loaded.", "error");
    list.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "dash-empty";
    const title = document.createElement("strong");
    title.textContent = "Wallet is not connected yet";
    const copy = document.createElement("p");
    copy.textContent = error?.message || "Wallet details could not be loaded. Please try again.";
    empty.append(title, copy);
    list.append(empty);
  }
}

function normalizeNigerianMobile(value) {
  const digits = String(value || "").replace(/\D/g, "");
  const local = digits.length === 13 && digits.startsWith("234")
    ? "0" + digits.slice(3)
    : digits;
  return /^0[789]\d{9}$/.test(local) ? local : "";
}

const AIRTIME_REQUEST_STORAGE_KEY = "arftech:pending-airtime-request";

document.querySelectorAll('input[name="airtime-network-choice"]').forEach((choice) => {
  choice.addEventListener("change", () => {
    if (choice.checked) document.querySelector("#airtime-network").value = choice.value;
  });
});

document.querySelector("#airtime-purchase-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = document.querySelector("#airtime-purchase-submit");
  const network = document.querySelector("#airtime-network").value;
  const mobileno = normalizeNigerianMobile(document.querySelector("#airtime-mobile").value);
  const amount = Number(document.querySelector("#airtime-amount").value);
  if (!/^0[789]\d{9}$/.test(mobileno) || !Number.isSafeInteger(amount) || amount < 100 || amount > 5000) {
    showSectionNote("#airtime-purchase-note", "Enter a valid 11-digit Nigerian number and an amount from ₦100 to ₦5,000.", "error");
    return;
  }
  const networkName = ({ "100": "Airtel", "101": "MTN", "102": "Glo", "103": "9mobile" })[network];
  button.disabled = true;
  button.textContent = "Checking airtime price…";
  let confirmedPriceKobo;
  try {
    const quoteResult = await customerRequest(
      "/api/customer/airtime/quote?network=" + encodeURIComponent(network) + "&amount=" + encodeURIComponent(String(amount)),
    );
    confirmedPriceKobo = Number(quoteResult.quote?.selling_price_kobo);
    if (!Number.isSafeInteger(confirmedPriceKobo) || confirmedPriceKobo !== amount * 100) {
      throw new Error("The approved Airtime quote is unavailable or does not match the fixed 0% markup policy. No wallet funds were used.");
    }
  } catch (error) {
    showSectionNote("#airtime-purchase-note", error.message || "Airtime price and network readiness could not be verified. No wallet funds were used.", "error");
    button.disabled = false;
    button.textContent = "Review airtime purchase";
    return;
  }
  const confirmedPrice = (confirmedPriceKobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const confirmed = await window.arftechConfirmAirtime?.({
    networkName,
    mobileno,
    amount,
    total: confirmedPrice,
  });
  if (confirmed !== true) {
    button.disabled = false;
    button.textContent = "Review airtime purchase";
    return;
  }

  const fingerprint = [network, mobileno, amount].join("|");
  // Keep idempotency references per exact purchase fingerprint. An older
  // unknown request must not block a different attempt before the API can
  // return the correct insufficient-balance response. The API remains the
  // authority that blocks a funded purchase while an earlier order is unknown.
  const requestStorageKey = AIRTIME_REQUEST_STORAGE_KEY + ":" + encodeURIComponent(fingerprint);
  const storedRequest = sessionStorage.getItem(requestStorageKey);
  let pendingRequest = null;
  try {
    pendingRequest = storedRequest ? JSON.parse(storedRequest) : null;
    if (!pendingRequest) {
      const legacyStoredRequest = sessionStorage.getItem(AIRTIME_REQUEST_STORAGE_KEY);
      if (legacyStoredRequest) {
        try {
          const legacyRequest = JSON.parse(legacyStoredRequest);
          if (legacyRequest && typeof legacyRequest === "object" &&
              (!legacyRequest.fingerprint || legacyRequest.fingerprint === fingerprint)) {
            pendingRequest = legacyRequest;
            sessionStorage.removeItem(AIRTIME_REQUEST_STORAGE_KEY);
          }
        } catch {
          // Migrate the older plain-string request ID without generating a new
          // supplier reference for a reload of that original request.
          pendingRequest = { request_id: legacyStoredRequest, fingerprint };
          sessionStorage.removeItem(AIRTIME_REQUEST_STORAGE_KEY);
        }
      }
    }
  } catch {
    pendingRequest = null;
  }
  if (!pendingRequest || typeof pendingRequest.request_id !== "string" || !pendingRequest.request_id) {
    pendingRequest = { request_id: "ARFTECH-" + crypto.randomUUID().replaceAll("-", ""), fingerprint };
  } else if (!pendingRequest.fingerprint) {
    pendingRequest.fingerprint = fingerprint;
  }
  sessionStorage.setItem(requestStorageKey, JSON.stringify(pendingRequest));
  const requestId = pendingRequest.request_id;
  button.disabled = true;
  button.textContent = "Processing airtime…";
  showSectionNote("#airtime-purchase-note", "Processing your airtime request securely. Please do not close this page.");
  try {
    const result = await customerRequest("/api/customer/airtime/purchase", {
      method: "POST",
      body: { network, mobileno, amount, expected_selling_price_kobo: confirmedPriceKobo, request_id: requestId, network_confirmation: { confirmed: true, network, mobileno } },
    });
    let order = result.order || {};
    // A supplier-accepted request may remain processing after the initial POST.
    // Poll only the authenticated order-status endpoint; never submit the purchase again.
    if (!["success", "failed"].includes(order.status)) {
      for (let attempt = 0; attempt < 12; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5000));
        try {
          const statusResult = await customerRequest("/api/customer/airtime/status?request_id=" + encodeURIComponent(requestId));
          if (statusResult.order) order = statusResult.order;
          if (["success", "failed"].includes(order.status)) break;
        } catch {
          // A temporary status lookup failure must not generate another supplier purchase.
        }
      }
    }
    if (order.status === "success") {
      sessionStorage.removeItem(requestStorageKey);
      showSectionNote("#airtime-purchase-note", "Your airtime purchase was successful.", "success");
      form.reset();
      await loadCustomerWallet();
      showWalletPaymentResult("Airtime purchase successful", networkName + " airtime has been successfully delivered.", "success", [{ label: "Network", value: networkName }, { label: "Recipient", value: mobileno }, { label: "Amount", value: money(amount) }, { label: "ARFTECH reference", value: order.request_id || requestId }]);
    } else if (order.status === "failed") {
      sessionStorage.removeItem(requestStorageKey);
      showSectionNote("#airtime-purchase-note", result.message || "The airtime request was not completed. Your wallet reservation was released.", "error");
      await loadCustomerWallet();
    } else {
      showSectionNote("#airtime-purchase-note", "Arewa Smart is still processing this request. Your wallet amount remains reserved. Do not create a new purchase or change the recipient or amount. Returning to this same request will reuse its original reference and check its status.");
      await loadCustomerWallet();
    }
  } catch (error) {
    const message = error.message || "Airtime purchase could not be completed.";
    if (/insufficient_wallet_balance|An earlier airtime request|reservation was released|invalid_network|invalid_mobile_number|invalid_airtime_amount|invalid_request_id/i.test(String(error.code || "") + " " + message)) {
      sessionStorage.removeItem(requestStorageKey);
    }
    if (!showInsufficientWalletPrompt("#airtime-purchase-note", error, amount * 100)) {
      showSectionNote("#airtime-purchase-note", message + (sessionStorage.getItem(requestStorageKey) ? " Keep this request unchanged; retrying will reuse its original reference." : ""), "error");
    }
    await loadCustomerWallet();
  } finally {
    button.disabled = false;
    button.textContent = "Review airtime purchase";
  }
});

const DATA_NETWORKS = [
  { key: "mtn-data", label: "MTN" },
  { key: "airtel-data", label: "Airtel" },
  { key: "glo-data", label: "Glo" },
  { key: "etisalat-data", label: "9mobile" },
];

function formatDataPlanName(value) {
  let label = String(value || "");

  // Remove supplier wholesale-price segments from the name only. The approved
  // ARFTECH selling price remains in amount_kobo and is rendered separately.
  label = label
    .replace(/\\s*[-–—|:]\\s*(?:[₦#]|\\bN)\\s*[\\d,]+(?:\\.\\d{1,2})?/gi, "")
    .replace(/(?:[₦#]|\\bN)\\s*[\\d,]+(?:\\.\\d{1,2})?/gi, "")
    .replace(/\\b[\\d,]+(?:\\.\\d{1,2})?\\s*Naira\\b/gi, "")
    .replace(/\\s*[-–—|:]\\s*[\\d,]+(?:\\.\\d{1,2})?\\s*$/g, "")
    .replace(/\\s*[-–—|:]\\s*$/g, "")
    .replace(/\\s{2,}/g, " ")
    .trim();

  return label;
}

function renderDataNetworkCard(network, regularPlans, smePlans, regularError, smeError, smeOnly = false) {
  const card = document.createElement("section");
  card.className = "data-network-card";
  card.style.minWidth = "0";
  const heading = document.createElement("div");
  heading.className = "account-order-head";
  const title = document.createElement("strong");
  title.textContent = network.label + (smeOnly ? " SME data plans" : " data plans");
  const count = document.createElement("span");
  count.className = "order-status";
  count.textContent = smeOnly ? smePlans.length + " SME plans" : regularPlans.length + " regular · " + smePlans.length + " SME";
  heading.append(title, count);
  card.append(heading);
  if (regularError || smeError) {
    const status = document.createElement("div");
    status.className = "data-catalogue-network-status";
    status.setAttribute("role", "status");
    if (regularError) {
      const message = document.createElement("p");
      message.textContent = regularError;
      status.append(message);
    }
    if (smeError) {
      const message = document.createElement("p");
      message.textContent = smeError;
      status.append(message);
    }
    card.append(status);
  }
  const addCategory = (label, plans) => {
    if (!plans.length) return;
    const category = document.createElement("div");
    category.className = "data-plan-category";
    const categoryTitle = document.createElement("strong");
    categoryTitle.textContent = label;
    categoryTitle.style.cssText = "display:block;margin:12px 0 4px;color:#145b38;font-size:.86rem";
    const list = document.createElement("div");
    list.className = "data-plan-list";
    for (const plan of plans) {
      const item = document.createElement("div");
      item.className = "data-plan-item";
      const name = document.createElement("span");
      name.className = "data-plan-name";
      name.textContent = formatDataPlanName(plan.name || plan.code);
      const details = document.createElement("div");
      details.style.cssText = "display:grid;gap:3px;min-width:0";
      const availability = document.createElement("small");
      availability.className = "data-plan-availability";
      availability.textContent = plan.purchase_enabled === false
        ? (plan.price_status === "pending" ? "Price pending · not yet available to buy" : "Not yet available to buy")
        : "Available to buy";
      availability.style.cssText = plan.purchase_enabled === false
        ? "color:#8a5a13;font-size:.75rem"
        : "color:#145b38;font-size:.75rem";
      details.append(name, availability);
      const price = document.createElement("strong");
      price.className = "data-plan-price";
      price.textContent = plan.price_status === "pending" ? "Price pending" : money(Number(plan.amount_kobo) / 100);
      item.append(details, price);
      if (plan.purchase_enabled !== false) {
        const choose = document.createElement("button");
        choose.type = "button";
        choose.className = "account-action data-plan-quick-select";
        choose.textContent = "Choose bundle";
        choose.dataset.dataNetwork = network.key;
        choose.dataset.dataPlan = plan.code;
        choose.dataset.dataCategory = label === "SME Cheaper Data" ? "sme_data" : "data";
        item.append(choose);
      }
      list.append(item);
    }
    category.append(categoryTitle, list);
    card.append(category);
  };
  addCategory("Data bundles", regularPlans);
  addCategory("SME Cheaper Data", smePlans);
  if (!regularPlans.length && !smePlans.length) {
    const message = document.createElement("p");
    message.textContent = "No current data bundles are available for this network.";
    card.append(message);
  }
  return card;
}

const DATA_REQUEST_STORAGE_KEY = "arftech:pending-data-request";
const DATA_PLAN_LOOKUP = new Map();
const SME_DATA_NETWORK_KEYS = Object.freeze({ "mtn-data": "mtn", "airtel-data": "airtel", "glo-data": "glo", "etisalat-data": "9mobile" });
let DATA_CATALOGUE_RESULTS = [];

function ensureDataCheckoutControls() {
  const panel = document.querySelector("#data-catalogue-panel");
  const mobile = document.querySelector("#data-mobile");
  if (!panel || !mobile || document.querySelector("#data-checkout-form")) return;
  const label = panel.querySelector('label[for="data-mobile"]');
  if (label) label.textContent = "Recipient phone number";
  mobile.required = true;
  const recipient = document.createElement("div");
  recipient.id = "data-recipient-field";
  recipient.style.cssText = "display:grid;gap:6px";
  recipient.hidden = true;
  if (label) recipient.append(label);
  recipient.append(mobile);
  const form = document.createElement("form");
  form.id = "data-checkout-form";
  form.style.cssText = "display:grid;gap:10px;margin-top:14px;padding:14px;border:1px solid var(--dash-line);border-radius:12px";
  const makeSelect = (id, labelText) => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "display:grid;gap:6px";
    const label = document.createElement("label");
    label.htmlFor = id; label.textContent = labelText; label.style.fontWeight = "700";
    const select = document.createElement("select");
    select.id = id; select.required = true;
    select.style.cssText = "width:100%;box-sizing:border-box;padding:12px;border:1px solid var(--dash-line);border-radius:9px;font:inherit";
    wrap.append(label, select);
    return { wrap, select };
  };
  const networkControl = makeSelect("data-network-select", "Choose network");
  const categoryControl = makeSelect("data-category-select", "Choose data category");
  const planControl = makeSelect("data-plan-select", "Choose an approved plan");
  const networkSelect = networkControl.select;
  const categorySelect = categoryControl.select;
  const planSelect = planControl.select;
  for (const network of DATA_NETWORKS) {
    const option = document.createElement("option"); option.value = network.key; option.textContent = network.label; networkSelect.append(option);
  }
  const button = document.createElement("button");
  button.id = "data-purchase-submit"; button.type = "submit"; button.className = "account-action"; button.textContent = "Review data purchase";
  const note = document.createElement("p");
  note.id = "data-purchase-note"; note.className = "account-note"; note.setAttribute("role", "status"); note.setAttribute("aria-live", "polite");
  form.append(recipient, networkControl.wrap, categoryControl.wrap, planControl.wrap, button, note);
  const catalogue = document.querySelector("#data-network-catalogues");
  panel.insertBefore(form, catalogue || null);
  networkSelect.addEventListener("change", () => {
    populateDataCategoryOptions();
    recipient.hidden = true;
  });
  categorySelect.addEventListener("change", () => {
    populateDataPlanOptions();
    recipient.hidden = true;
  });
  planSelect.addEventListener("change", () => {
    const selected = DATA_PLAN_LOOKUP.get(planSelect.value);
    recipient.hidden = !selected || selected.plan.purchase_enabled === false;
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const selected = DATA_PLAN_LOOKUP.get(planSelect.value);
    const mobileno = normalizeNigerianMobile(mobile.value);
    if (!selected || !mobileno) {
      showSectionNote("#data-purchase-note", "Enter a valid 11-digit Nigerian phone number and select an available plan.", "error");
      return;
    }
    mobile.value = mobileno;
    const confirmed = await window.arftechConfirmData?.({
      networkKey: selected.network.key,
      networkName: selected.network.label,
      planName: formatDataPlanName(selected.plan.name || selected.plan.code),
      mobileno,
      total: money(Number(selected.plan.amount_kobo) / 100),
    });
    if (confirmed !== true) return;
    const fingerprint = selected.category === "sme_data" ? ["sme_data", selected.network.key, selected.plan.code, mobileno].join("|") : [selected.network.key, selected.plan.code, mobileno].join("|");
    // Store idempotency references per exact data purchase. A pending request
    // for another plan or recipient must not block an insufficient-balance
    // check for this attempt; the API still protects funded purchases.
    const requestStorageKey = DATA_REQUEST_STORAGE_KEY + ":" + encodeURIComponent(fingerprint);
    let pending = null;
    try {
      pending = JSON.parse(sessionStorage.getItem(requestStorageKey) || "null");
      if (!pending) {
        const legacyStoredRequest = sessionStorage.getItem(DATA_REQUEST_STORAGE_KEY);
        if (legacyStoredRequest) {
          try {
            const legacyRequest = JSON.parse(legacyStoredRequest);
            if (legacyRequest && typeof legacyRequest === "object" &&
                (!legacyRequest.fingerprint || legacyRequest.fingerprint === fingerprint)) {
              pending = legacyRequest;
              sessionStorage.removeItem(DATA_REQUEST_STORAGE_KEY);
            }
          } catch {
            pending = { request_id: legacyStoredRequest, fingerprint };
            sessionStorage.removeItem(DATA_REQUEST_STORAGE_KEY);
          }
        }
      }
    } catch {
      pending = null;
    }
    if (!pending || typeof pending.request_id !== "string" || !pending.request_id) {
      pending = { request_id: "ARFTECH-" + crypto.randomUUID().replaceAll("-", ""), fingerprint };
    } else if (!pending.fingerprint) {
      pending.fingerprint = fingerprint;
    }
    sessionStorage.setItem(requestStorageKey, JSON.stringify(pending));
    button.disabled = true; button.textContent = "Processing data…";
    showSectionNote("#data-purchase-note", "Processing your data purchase securely. Please do not submit it again.");
    const sme = selected.category === "sme_data";
    const apiNetwork = sme ? SME_DATA_NETWORK_KEYS[selected.network.key] : selected.network.key;
    const endpoint = sme ? "/api/customer/sme-data/purchase?network=" : "/api/customer/data/purchase?network=";
    try {
      const result = await customerRequest(endpoint + encodeURIComponent(apiNetwork), {
        method: "POST",
        body: { network: apiNetwork, mobileno, bundle: selected.plan.code, request_id: pending.request_id, expected_selling_price_kobo: Number(selected.plan.amount_kobo), ...(sme ? { network_confirmation: { confirmed: true, network: apiNetwork, mobileno } } : {}) },
      });
      const order = result.order || {};
      if (order.status === "success") {
        sessionStorage.removeItem(requestStorageKey);
        showSectionNote("#data-purchase-note", "Your data purchase was successful.", "success");
        await loadCustomerWallet();
        showWalletPaymentResult("Data purchase successful", "Your data bundle has been successfully delivered.", "success", [{ label: "Network", value: selected.network.label }, { label: "Bundle", value: formatDataPlanName(selected.plan.name || selected.plan.code) }, { label: "Recipient", value: mobileno }, { label: "Amount", value: money(Number(selected.plan.amount_kobo) / 100) }, { label: "ARFTECH reference", value: order.request_id || pending.request_id }]);
      } else if (order.status === "failed") {
        sessionStorage.removeItem(requestStorageKey);
        showSectionNote("#data-purchase-note", result.message || "The data purchase was not completed. Your wallet reservation was released.", "error");
        await loadCustomerWallet();
      } else {
        showSectionNote("#data-purchase-note", result.message || "Your data request is still being confirmed. Do not submit another purchase.", "error");
        await loadCustomerWallet();
      }
    } catch (error) {
      const message = error.message || "Data purchase could not be completed.";
      if (/insufficient_wallet_balance|invalid_mobile_number|invalid_request_id|invalid_data_bundle|data_plan_unavailable|sme_data_plan_unavailable|service_price_unavailable|service_price_changed|invalid_expected_service_price|purchase was rejected|wallet reservation has been released/i.test(String(error.code || "") + " " + message)) sessionStorage.removeItem(requestStorageKey);
      if (!showInsufficientWalletPrompt("#data-purchase-note", error, Number(selected.plan.amount_kobo))) {
        showSectionNote("#data-purchase-note", message + (sessionStorage.getItem(requestStorageKey) ? " Keep this request unchanged; retrying will reuse its original reference." : ""), "error");
      }
      await loadCustomerWallet();
    } finally { button.disabled = false; button.textContent = "Review data purchase"; }
  });
}

function populateDataCategoryOptions() {
  const networkSelect = document.querySelector("#data-network-select");
  const categorySelect = document.querySelector("#data-category-select");
  if (!networkSelect || !categorySelect) return;
  const result = DATA_CATALOGUE_RESULTS.find(item => item.network.key === networkSelect.value);
  const previous = categorySelect.value;
  categorySelect.replaceChildren();
  const options = [];
  if (result?.regularPlans.length) options.push({ value: "data", label: "Regular Data bundles" });
  if (result?.smePlans.length) options.push({ value: "sme_data", label: "SME Cheaper Data" });
  for (const item of options) { const option = document.createElement("option"); option.value = item.value; option.textContent = item.label; categorySelect.append(option); }
  categorySelect.disabled = options.length === 0;
  if (options.some(item => item.value === previous)) categorySelect.value = previous;
  else if (options.length) categorySelect.value = options[0].value;
  populateDataPlanOptions();
}

function populateDataPlanOptions() {
  const networkSelect = document.querySelector("#data-network-select");
  const categorySelect = document.querySelector("#data-category-select");
  const planSelect = document.querySelector("#data-plan-select");
  if (!networkSelect || !categorySelect || !planSelect) return;
  const result = DATA_CATALOGUE_RESULTS.find(item => item.network.key === networkSelect.value);
  const category = categorySelect.value;
  const plans = category === "sme_data" ? (result?.smePlans || []) : (result?.regularPlans || []);
  const selectedValue = planSelect.value;
  planSelect.replaceChildren(); DATA_PLAN_LOOKUP.clear();
  const placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = "Select a plan"; planSelect.append(placeholder);
  const categoryLabel = "Data";
  for (const plan of plans) {
    const key = [category, result.network.key, plan.code].join("::");
    DATA_PLAN_LOOKUP.set(key, { network: result.network, plan, category, categoryLabel });
    const option = document.createElement("option"); option.value = key;
    option.textContent = formatDataPlanName(plan.name || plan.code) + " — " + (plan.price_status === "pending" ? "Price pending" : money(Number(plan.amount_kobo) / 100)) + (plan.purchase_enabled === false ? " · Not yet available" : "");
    option.disabled = plan.purchase_enabled === false;
    planSelect.append(option);
  }
  if (DATA_PLAN_LOOKUP.has(selectedValue)) planSelect.value = selectedValue;
  const button = document.querySelector("#data-purchase-submit");
  if (button) button.disabled = ![...plans].some(plan => plan.purchase_enabled !== false);
}

function populateDataPlanOptionsForAll(results) {
  DATA_CATALOGUE_RESULTS = results;
  populateDataCategoryOptions();
}
async function loadCustomerDataPlans() {
  const grid = document.querySelector("#data-network-catalogues");
  const refresh = document.querySelector("#data-plans-refresh");
  if (!grid) return;
  ensureDataCheckoutControls();
  grid.replaceChildren();
  const loading = document.createElement("div"); loading.className = "dash-empty"; loading.style.gridColumn = "1 / -1";
  loading.textContent = "Retrieving current data bundles…"; grid.append(loading);
  if (refresh) refresh.disabled = true;
  showSectionNote("#data-catalogue-note", "Loading current MTN, Airtel, Glo and 9mobile data bundles. Prices use ARFTECH’s approved 5% data markup. Purchases open only when a network is verified and activated.");
  try {
    const results = await Promise.all(DATA_NETWORKS.map(async network => {
      const [regularResult, smeResult] = await Promise.allSettled([
        customerRequest("/api/customer/data/plans?network=" + encodeURIComponent(network.key)),
        customerRequest("/api/customer/sme-data/plans?network=" + encodeURIComponent(SME_DATA_NETWORK_KEYS[network.key])),
      ]);
      const validPlans = value => Array.isArray(value?.plans) ? value.plans.filter(plan => plan && plan.active !== false && typeof plan.code === "string" && Number.isSafeInteger(Number(plan.amount_kobo)) && Number(plan.amount_kobo) > 0) : [];
      const validSmePlans = value => Array.isArray(value?.plans) ? value.plans.filter(plan => plan && plan.active !== false && typeof plan.code === "string" && (
        (plan.price_status === "pending" && plan.purchase_enabled === false) ||
        (Number.isSafeInteger(Number(plan.amount_kobo)) && Number(plan.amount_kobo) > 0)
      )) : [];
      const regularPlans = regularResult.status === "fulfilled" ? validPlans(regularResult.value) : [];
      const smePlans = smeResult.status === "fulfilled" ? validSmePlans(smeResult.value) : [];
      const error = regularResult.status === "rejected" ? "This network’s regular catalogue is temporarily unavailable. Refresh to retry." : "";
      const smeError = smeResult.status === "rejected" ? "SME plans are temporarily unavailable for this network. No wallet funds were used." : "";
      return { network, regularPlans, smePlans, plans: regularPlans, error, smeError };
    }));
    DATA_CATALOGUE_RESULTS = results;
    grid.replaceChildren();
    populateDataPlanOptionsForAll(results);
    const tabs = document.createElement("div"); tabs.className = "data-network-tabs"; tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "Choose data network");
    const cards = results.map((result, index) => {
      const card = renderDataNetworkCard(result.network, result.regularPlans, [], result.error, "");
      card.hidden = index !== 0; grid.append(card);
      const tab = document.createElement("button"); tab.type = "button"; tab.className = "data-network-tab";
      tab.textContent = result.network.label + " · " + result.regularPlans.length + " regular plans";
      tab.setAttribute("aria-pressed", index === 0 ? "true" : "false");
      tab.addEventListener("click", () => {
        cards.forEach((item, cardIndex) => { item.hidden = cardIndex !== index; });
        tabs.querySelectorAll("button").forEach((button, tabIndex) => button.setAttribute("aria-pressed", tabIndex === index ? "true" : "false"));
        const networkSelect = document.querySelector("#data-network-select");
        if (networkSelect) {
          networkSelect.value = result.network.key;
          populateDataCategoryOptions();
          const category = document.querySelector("#data-category-select");
        }
      });
      tabs.append(tab); return card;
    });
    grid.prepend(tabs);
    grid.onclick = event => {
      const button = event.target.closest("[data-data-network][data-data-plan]");
      if (!button) return;
      const networkSelect = document.querySelector("#data-network-select");
      const categorySelect = document.querySelector("#data-category-select");
      const planSelect = document.querySelector("#data-plan-select");
      const mobile = document.querySelector("#data-mobile");
      if (!networkSelect || !categorySelect || !planSelect) return;
      networkSelect.value = button.dataset.dataNetwork;
      populateDataCategoryOptions();
      categorySelect.value = button.dataset.dataCategory || "data";
      populateDataPlanOptions();
      const key = [categorySelect.value, button.dataset.dataNetwork, button.dataset.dataPlan].join("::");
      if (!DATA_PLAN_LOOKUP.has(key)) return;
      planSelect.value = key;
      planSelect.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector("#data-checkout-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
      mobile?.focus({ preventScroll: true });
    };
    const smeGrid = document.querySelector("#sme-data-network-catalogues");
    if (smeGrid) {
      smeGrid.replaceChildren();
      smeGrid.dataset.loaded = "true";
      const smeTabs = document.createElement("div");
      smeTabs.className = "data-network-tabs";
      smeTabs.setAttribute("role", "group");
      smeTabs.setAttribute("aria-label", "Choose SME data network");
      const smeCards = results.map((result, index) => {
        const card = renderDataNetworkCard(result.network, [], result.smePlans, "", result.smeError, true);
        card.hidden = index !== 0;
        smeGrid.append(card);
        const tab = document.createElement("button");
        tab.type = "button";
        tab.className = "data-network-tab";
        tab.textContent = result.network.label + " · " + result.smePlans.length + " SME plans";
        tab.setAttribute("aria-pressed", index === 0 ? "true" : "false");
        tab.addEventListener("click", () => {
          smeCards.forEach((item, cardIndex) => { item.hidden = cardIndex !== index; });
          smeTabs.querySelectorAll("button").forEach((button, tabIndex) => button.setAttribute("aria-pressed", tabIndex === index ? "true" : "false"));
        });
        smeTabs.append(tab);
        return card;
      });
      smeGrid.prepend(smeTabs);
      smeGrid.onclick = event => {
        const button = event.target.closest("[data-data-network][data-data-plan]");
        if (!button) return;
        const networkSelect = document.querySelector("#data-network-select");
        const categorySelect = document.querySelector("#data-category-select");
        const planSelect = document.querySelector("#data-plan-select");
        const mobile = document.querySelector("#data-mobile");
        if (!networkSelect || !categorySelect || !planSelect) return;
        networkSelect.value = button.dataset.dataNetwork;
        populateDataCategoryOptions();
        categorySelect.value = "sme_data";
        populateDataPlanOptions();
        const key = ["sme_data", button.dataset.dataNetwork, button.dataset.dataPlan].join("::");
        if (!DATA_PLAN_LOOKUP.has(key)) return;
        planSelect.value = key;
        planSelect.dispatchEvent(new Event("change", { bubbles: true }));
        document.querySelector("#data-checkout-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
        mobile?.focus({ preventScroll: true });
      };
    }
    const totalRegular = results.reduce((sum, result) => sum + result.regularPlans.length, 0);
    const totalSme = results.reduce((sum, result) => sum + result.smePlans.length, 0);
    const purchasable = results.reduce((sum, result) => sum + [...result.regularPlans, ...result.smePlans].filter(plan => plan.purchase_enabled !== false).length, 0);
    const failedNetworks = results.filter(result => result.error || result.smeError).map(result => result.network.label);
    const summary = totalRegular || totalSme
      ? totalRegular + " regular bundles and " + totalSme + " SME bundles loaded. " + purchasable + " plans currently available to purchase."
      : failedNetworks.length
        ? "Some network catalogues could not be retrieved: " + failedNetworks.join(", ") + ". Refresh to retry. No wallet funds were used."
        : "No current regular or SME data bundles were returned. Please refresh later. No wallet funds were used.";
    showSectionNote("#data-catalogue-note", summary, totalRegular || totalSme ? "success" : "error");
  } finally { if (refresh) refresh.disabled = false; }
}
document.querySelector("#data-plans-refresh")?.addEventListener("click", loadCustomerDataPlans);
bindCustomerLocalAvatar();

document.querySelector("#customer-profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = document.querySelector("#profile-save");
  button.disabled = true;
  showSectionNote("#profile-note", "Saving your profile…");
  try {
    const response = await fetch(PLATFORM_API_URL + "/api/customer/profile", {
      method: "PUT",
      headers: {
        Authorization: "Bearer " + await getCustomerAccessToken(),
        "Content-Type": "application/json",
      },
      cache: "no-store",
      body: JSON.stringify({
        country_code: document.querySelector("#profile-country").value.trim().toUpperCase(),
        preferred_currency: document.querySelector("#profile-currency").value,
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Profile could not be saved.");
    showSectionNote("#profile-note", "Your profile has been saved.", "success");
  } catch (error) {
    showSectionNote("#profile-note", error.message || "Profile could not be saved.", "error");
  } finally {
    button.disabled = false;
  }
});

let storeOrderOffset = 0;
let serviceOrderOffset = 0;
let totalOrdersLoaded = 0;
async function loadCustomerOrders() {
  const pageSize = 10;
  const result = await customerRequest("/api/customer/orders?limit=" + pageSize + "&offset=0");
  const orders = result.orders || [];
  const serviceOrders = result.service_orders || [];
  renderOrders(orders, false, serviceOrders);
  storeOrderOffset = orders.length;
  serviceOrderOffset = serviceOrders.length;
  totalOrdersLoaded = orders.length + serviceOrders.length;
  setText("#orders-count", String(totalOrdersLoaded));
  setText("#welcome-orders-count", String(totalOrdersLoaded));
  setText("#welcome-transactions-count", document.querySelector("#wallet-transaction-count")?.textContent || "—");

  const active = [...orders, ...serviceOrders].filter(order => !["completed", "success", "cancelled", "refunded", "delivered", "failed"].includes(String(order.status || "").toLowerCase())).length;
  setText("#active-orders-count", String(active));
  setText("#welcome-active-count", String(active));

  const more = document.querySelector("#orders-more");
  more.hidden = orders.length < pageSize;
  more.disabled = false;
  more.textContent = "Load more orders";
  setText("#orders-refresh-status", "Last checked " + new Date().toLocaleString());
}

async function loadMoreCustomerOrders() {
  const pageSize = 10;
  const button = document.querySelector("#orders-more");
  if (!button || button.disabled) return;
  button.disabled = true;
  button.textContent = "Loading…";
  try {
    const result = await customerRequest("/api/customer/orders?limit=" + pageSize + "&offset=" + storeOrderOffset);
    const orders = result.orders || [];
    const serviceOrders = result.service_orders || [];
    if (orders.length || serviceOrders.length) {
      renderOrders(orders, true, serviceOrders);
      storeOrderOffset += orders.length;
      serviceOrderOffset += serviceOrders.length;
      totalOrdersLoaded += orders.length + serviceOrders.length;
      setText("#orders-count", String(totalOrdersLoaded));
      setText("#welcome-orders-count", String(totalOrdersLoaded));
    }
    button.hidden = orders.length < pageSize;
    setText("#orders-refresh-status", "Order history updated " + new Date().toLocaleString());
  } catch {
    setText("#orders-refresh-status", "Older orders could not be loaded just now. Your current order history is still shown. Please try again.");
    button.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "Load more orders";
  }
}
let dataCatalogueLoadPromise = null;
function scheduleDataCatalogueLoad() {
  const panel = document.querySelector("#data-purchase");
  if (!panel || dataCatalogueLoadPromise) return;
  const start = () => {
    if (dataCatalogueLoadPromise) return;
    dataCatalogueLoadPromise = loadCustomerDataPlans().catch((error) => {
      showSectionNote("#data-catalogue-note", error?.message || "Data catalogues could not be loaded. Use Refresh to try again.", "error");
    });
  };
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        start();
      }
    }, { rootMargin: "240px" });
    observer.observe(panel);
  } else {
    const links = [...document.querySelectorAll('a[href="#data-purchase"]')];
    if (links.length) links.forEach((link) => link.addEventListener("click", start, { once: true }));
    else start();
  }
}

async function syncCustomerIdentity(user) {
  setText("#account-status", "Verifying");

  // Start each customer area independently. A slow identity check or missing
  // orders endpoint must not hold the wallet or profile in a loading state.
  const orderTask = loadCustomerOrders().catch((error) => {
    const container = document.querySelector("#customer-orders");
    container.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "dash-empty";
    const heading = document.createElement("strong");
    heading.textContent = "Order information is temporarily unavailable";
    const copy = document.createElement("p");
    copy.textContent = error?.message || "Please try again in a moment.";
    empty.append(heading, copy);
    container.append(empty);
    setText("#orders-count", "—");
    setText("#active-orders-count", "—");
  });
  const profileTask = loadCustomerProfile();
  const walletTask = loadCustomerWallet();
  scheduleDataCatalogueLoad();

  try {
    const result = await customerRequest("/api/customer/me");
    if (!result?.customer?.id) throw new Error("Your customer identity could not be verified.");
    setText("#account-status", "Active");
  } catch (error) {
    setText("#account-status", "Unavailable");
    showSectionNote("#profile-note", "Customer identity could not be verified: " + (error?.message || "Please refresh and try again."), "error");
  }

  await Promise.allSettled([orderTask, profileTask, walletTask]);
  await verifyWalletFundingReturn();
}
let activeCustomerUser = null;
let lastDashboardResumeSync = 0;
let dashboardResumeSyncInFlight = false;

async function refreshSession() {
  showView("restoring");
  const retry = document.querySelector("#session-restore-retry");
  const restoreNote = document.querySelector("#session-restore-note");
  if (retry) retry.hidden = true;
  if (restoreNote) restoreNote.textContent = "Checking whether you are already signed in.";
  try {
    await ensureAuthReady();
    const result = await withCustomerTimeout(
      authClient.getSession(),
      10000,
      "Session check is taking longer than expected. Please try again.",
    );
    const user = result?.data?.user || result?.data?.session?.user || null;
    if (!user) { activeCustomerUser = null; showView("signin"); return; }
    activeCustomerUser = user;
    if (sessionStorage.getItem("arftech-wallet-store-return") === "1") {
      sessionStorage.removeItem("arftech-wallet-store-return");
      window.location.replace("/store");
      return;
    }
    const displayName = user.name || user.email?.split("@")[0] || "Customer";
    const firstName = displayName.trim().split(/\s+/)[0] || "Customer";
    setText("#customer-name", firstName);
    setText("#profile-name", displayName);
    setText("#signed-in-message", user.email || "");
    setText("#dash-user-email", user.email || "");
    showAvatar(user);
    showView("signed-in");
    // Restore the dashboard immediately. Wallet, profile, orders and catalogue
    // requests continue independently and must never send a valid customer
    // back to the sign-in screen when one service is temporarily unavailable.
    void syncCustomerIdentity(user);
    if (pendingRegistrationVerified && pendingRegistrationName) void completePendingRegistrationProfile();
  } catch (error) {
    showView("restoring");
    if (restoreNote) restoreNote.textContent = error?.message || "We could not check your session just now. Please try again.";
    if (retry) retry.hidden = false;
  }
}
document.querySelector("#session-restore-retry")?.addEventListener("click", () => refreshSession());

// Revalidate read-only dashboard summaries when an installed PWA or browser tab
// returns to the foreground. Mutating actions are never replayed automatically.
async function refreshDashboardAfterResume() {
  if (!activeCustomerUser || document.visibilityState === "hidden" || dashboardResumeSyncInFlight) return;
  const now = Date.now();
  if (now - lastDashboardResumeSync < 30000) return;
  lastDashboardResumeSync = now;
  dashboardResumeSyncInFlight = true;
  try {
    await Promise.allSettled([loadCustomerWallet(), loadCustomerOrders(), loadCustomerNotifications()]);
  } finally {
    dashboardResumeSyncInFlight = false;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refreshDashboardAfterResume();
});
window.addEventListener("pageshow", () => { void refreshDashboardAfterResume(); });
window.addEventListener("focus", () => { void refreshDashboardAfterResume(); });


let pendingVerificationEmail = "";
let pendingRegistrationName = null;
let pendingRegistrationVerified = false;
let pendingRegistrationSaveInProgress = false;
let pendingResetEmail = "";
try {
  const pending = JSON.parse(sessionStorage.getItem("arftech:pending-registration:v1") || "null");
  if (pending && typeof pending.email === "string" && pending.name &&
      typeof pending.name.first_name === "string" && typeof pending.name.surname === "string") {
    pendingVerificationEmail = pending.email;
    pendingRegistrationName = pending.name;
    pendingRegistrationVerified = pending.verified === true;
    if (!pendingRegistrationVerified) {
      setText("#verification-email-label", pendingVerificationEmail);
      document.querySelector("#customer-auth-form").hidden = true;
      document.querySelector("#email-verification-form").hidden = false;
      document.querySelector("#account-links").hidden = true;
      showNote("Continue verifying the email address used for your new account.", "success");
    }
  }
} catch {}

async function completePendingRegistrationProfile() {
  if (!pendingRegistrationVerified || !pendingRegistrationName || pendingRegistrationSaveInProgress) return;
  pendingRegistrationSaveInProgress = true;
  try {
    await customerRequest("/api/customer/profile", {
      method: "PUT",
      body: pendingRegistrationName,
    });
    pendingRegistrationName = null;
    pendingRegistrationVerified = false;
    pendingVerificationEmail = "";
    try { sessionStorage.removeItem("arftech:pending-registration:v1"); } catch {}
    showNote("Your email is verified and your customer profile is ready.", "success");
  } catch (error) {
    showNote("Your email is verified. We’ll finish saving your profile when the secure service is available.", "warning");
    reportError(error);
  } finally {
    pendingRegistrationSaveInProgress = false;
  }
}

document.querySelector("#customer-auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = event.submitter;
  if (!button) return;
  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;
  const mode = button.dataset.mode || "signin";
  const registrationName = {
    first_name: String(form.elements.first_name?.value || "").trim(),
    other_name: String(form.elements.other_name?.value || "").trim(),
    surname: String(form.elements.surname?.value || "").trim(),
  };
  const name = [registrationName.first_name, registrationName.other_name, registrationName.surname].filter(Boolean).join(" ");
  if (mode === "signup" &&
      (registrationName.first_name.length < 2 || registrationName.first_name.length > 80 ||
       registrationName.surname.length < 2 || registrationName.surname.length > 80 ||
       (registrationName.other_name && (registrationName.other_name.length < 2 || registrationName.other_name.length > 80)))) {
    showNote("Enter your first name and surname. Other name is optional.", "error");
    return;
  }
  button.disabled = true;
  showNote(mode === "signup" ? "Creating your ARFTECH customer account…" : "Signing in…");
  try {
    await ensureAuthReady();
    const result = mode === "signup"
      ? await authClient.signUp.email({ name, email, password })
      : await authClient.signIn.email({ email, password, rememberMe: true });
    if (result?.error) throw result.error;
    if (mode === "signup") {
      pendingVerificationEmail = email;
      pendingRegistrationName = registrationName;
      try { sessionStorage.setItem("arftech:pending-registration:v1", JSON.stringify({ email, name: registrationName, verified: false })); } catch {}
      setText("#verification-email-label", email);
      form.hidden = true;
      document.querySelector("#email-verification-form").hidden = false;
      document.querySelector("#account-links").hidden = true;

      // Signup creates the account, but the customer verification screen uses
      // the Email OTP API. Request that OTP explicitly instead of assuming that
      // signUp.email also dispatched the matching OTP message.
      const otpResult = await authClient.emailOtp.sendVerificationOtp({
        email: pendingVerificationEmail,
        type: "email-verification",
      });
      if (otpResult?.error) throw otpResult.error;
      showNote("Your account was created. A verification code has been sent to your email.", "success");
      return;
    }
    showNote("Signed in successfully.", "success");
    await refreshSession();

  } catch (error) {
    reportError(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#email-verification-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const otp = document.querySelector("#email-verification-code").value.trim();
  if (!pendingVerificationEmail || !/^\d{6,8}$/.test(otp)) {
    showNote("Enter the verification code sent to your email.", "error");
    return;
  }
  button.disabled = true;
  try {
    await ensureAuthReady();
    const result = await authClient.emailOtp.verifyEmail({ email: pendingVerificationEmail, otp });
    if (result?.error) throw result.error;
    form.hidden = true;
    document.querySelector("#customer-auth-form").hidden = false;
    document.querySelector("#account-links").hidden = false;
    pendingRegistrationVerified = Boolean(pendingRegistrationName);
    try {
      const pending = JSON.parse(sessionStorage.getItem("arftech:pending-registration:v1") || "null");
      if (pending && pending.name) sessionStorage.setItem("arftech:pending-registration:v1", JSON.stringify({ ...pending, verified: true }));
    } catch {}
    pendingVerificationEmail = "";
    showNote("Email verified. Completing your customer profile…", "success");
    await refreshSession();
    if (!pendingRegistrationName) showNote("Email verified. You are signed in.", "success");
  } catch (error) {
    reportError(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#resend-verification-code").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  if (!pendingVerificationEmail) return;
  button.disabled = true;
  try {
    await ensureAuthReady();
    const result = await authClient.emailOtp.sendVerificationOtp({ email: pendingVerificationEmail, type: "email-verification" });
    if (result?.error) throw result.error;
    showNote("A new verification code has been requested. Check your inbox and Spam or Promotions folders.", "success");
  } catch (error) {
    reportError(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#forgot-password-button").addEventListener("click", async () => {
  const email = document.querySelector("#customer-email").value.trim();
  if (!email) {
    showNote("Enter your email address first.", "error");
    return;
  }
  const button = document.querySelector("#forgot-password-button");
  button.disabled = true;
  try {
    await ensureAuthReady();
    const result = await authClient.emailOtp.requestPasswordReset({ email });
    if (result?.error) throw result.error;
    pendingResetEmail = email;
    setText("#reset-email-label", email);
    document.querySelector("#customer-auth-form").hidden = true;
    document.querySelector("#account-links").hidden = true;
    document.querySelector("#password-reset-form").hidden = false;
    showNote("If an account exists for that email, a password-reset code will be sent.", "success");
  } catch (error) {
    reportError(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#password-reset-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const otp = document.querySelector("#password-reset-code").value.trim();
  const password = document.querySelector("#password-reset-new").value;
  if (!pendingResetEmail || !/^\d{6,8}$/.test(otp) || password.length < 8) {
    showNote("Enter the code and a new password of at least 8 characters.", "error");
    return;
  }
  button.disabled = true;
  try {
    await ensureAuthReady();
    const result = await authClient.emailOtp.resetPassword({ email: pendingResetEmail, otp, password });
    if (result?.error) throw result.error;
    pendingResetEmail = "";
    form.hidden = true;
    document.querySelector("#customer-auth-form").hidden = false;
    document.querySelector("#account-links").hidden = false;
    form.reset();
    showNote("Your password has been reset. Sign in with your new password.", "success");
  } catch (error) {
    reportError(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#google-signin-button").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  showNote("Connecting to Google…");
  try {
    await ensureAuthReady();
    const result = await authClient.signIn.social({ provider: "google", callbackURL: window.location.origin + "/account.html" });
    if (result?.error) throw result.error;
  } catch (error) {
    reportError(error);
    button.disabled = false;
  }
});
document.querySelector("#orders-more").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const [storeResult, serviceResult] = await Promise.all([
      customerRequest("/api/customer/orders?limit=10&offset=" + storeOrderOffset),
      customerRequest("/api/customer/orders?limit=10&offset=" + serviceOrderOffset),
    ]);
    const orders = storeResult.orders || [];
    const serviceOrders = serviceResult.service_orders || [];
    renderOrders(orders, true, serviceOrders);
    storeOrderOffset += orders.length;
    serviceOrderOffset += serviceOrders.length;
    totalOrdersLoaded += orders.length + serviceOrders.length;
    setText("#orders-count", String(totalOrdersLoaded));
    button.hidden = orders.length < 10 && serviceOrders.length < 10;
  } catch (error) {
    showNote(error.message || "Unable to load more orders.", "error");
  } finally { button.disabled = false; }
});
document.querySelector("#signout-button").addEventListener("click", async () => {
  try {
    await ensureAuthReady();
    const result = await authClient.signOut();
    if (result?.error) throw result.error;
    activeCustomerUser = null;
    showView("signin");
    showNote("You have signed out.", "success");
  } catch (error) { reportError(error); }
});

// Focused, searchable service centre. This only navigates; it never submits a purchase.
const serviceDialog = document.querySelector("#service-centre-dialog");
const serviceSearch = document.querySelector("#service-centre-search");
const serviceOptions = [...document.querySelectorAll(".service-centre-option")];
function closeServiceCentre() { if (serviceDialog?.open) serviceDialog.close(); }
document.querySelector("#open-service-centre")?.addEventListener("click", () => {
  if (!serviceDialog) return;
  serviceDialog.showModal();
  serviceSearch.value = "";
  serviceOptions.forEach(option => { option.hidden = false; });
  document.querySelector("#service-centre-empty").hidden = true;
  serviceSearch.focus();
});
document.querySelector("#close-service-centre")?.addEventListener("click", closeServiceCentre);
serviceDialog?.addEventListener("click", event => { if (event.target === serviceDialog) closeServiceCentre(); });
serviceSearch?.addEventListener("input", () => {
  const query = serviceSearch.value.trim().toLowerCase();
  let visible = 0;
  serviceOptions.forEach(option => {
    const match = !query || (option.dataset.search || "").includes(query) || option.textContent.toLowerCase().includes(query);
    option.hidden = !match;
    if (match) visible++;
  });
  document.querySelector("#service-centre-empty").hidden = visible > 0;
});
serviceOptions.forEach(option => option.addEventListener("click", closeServiceCentre));


document.querySelector("#orders-more")?.addEventListener("click", loadMoreCustomerOrders);

document.querySelector("#orders-refresh")?.addEventListener("click", async event => {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = "Refreshing…";
  setText("#orders-refresh-status", "Checking for the latest payment, stock and dispatch updates…");
  try {
    await loadCustomerOrders();
  } catch {
    setText("#orders-refresh-status", "Could not refresh just now. Your previously loaded order information is still shown. Please try again.");
  } finally {
    button.disabled = false;
    button.textContent = "Refresh status";
  }
});

document.querySelector("#wallet-activity-refresh")?.addEventListener("click", async event => {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = "Refreshing…";
  showSectionNote("#wallet-note", "Refreshing your wallet balance and transaction history…");
  try {
    await loadCustomerWallet();
  } finally {
    button.disabled = false;
    button.textContent = "Refresh activity";
  }
});

refreshSession();
