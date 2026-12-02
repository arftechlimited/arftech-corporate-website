const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
const PLATFORM_API_URL = "https://arftech-platform-api-mc83.onrender.com";
let auth;
const note = document.querySelector("#account-note");
const authReady = import("https://esm.sh/@neondatabase/auth@latest?bundle")
  .then(({ createAuthClient }) => {
    if (typeof createAuthClient !== "function") throw new Error("Neon Auth SDK did not load correctly.");
    auth = createAuthClient(AUTH_URL);
    return auth;
  });

function showNote(message, state = "") {
  note.textContent = message || "";
  note.dataset.state = state;
}
function showView(name) {
  document.querySelector("#signed-in-view").hidden = name !== "signed-in";
  document.querySelector("#signin-view").hidden = name === "signed-in";
  showNote("");
}
function reportError(error) {
  showNote(error?.message || error?.error?.message || "Something went wrong. Please try again.", "error");
}
async function getCustomerAccessToken() {
  const tokenResponse = await fetch(AUTH_URL + "/token", {
    method: "GET", credentials: "include",
    headers: { Accept: "application/json" }, cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const tokenPayload = await tokenResponse.json().catch(() => ({}));
  const token = tokenPayload?.data?.token || tokenPayload?.token || null;
  if (!tokenResponse.ok || typeof token !== "string" || !token.length) {
    if (tokenResponse.status === 401 || tokenResponse.status === 403) throw new Error("Your Google sign-in session has expired. Please sign in again.");
    throw new Error("Google sign-in is active, but a customer access token could not be issued. Please sign out and sign in again.");
  }
  return token;
}
async function customerRequest(path) {
  const token = await getCustomerAccessToken();
  const response = await fetch(PLATFORM_API_URL + path, {
    headers: { Authorization: "Bearer " + token }, cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result.error === "unauthorized"
      ? "Your Google session is active, but the customer API could not verify its access token."
      : result.error || "Customer account service is temporarily unavailable.";
    throw new Error(message);
  }
  return result;
}
function setText(selector, value) {
  const element = document.querySelector(selector);
  if (element) element.textContent = value ?? "";
}
function showAvatar(user) {
  const src = user.image || user.picture || "";
  for (const selector of ["#customer-avatar", "#profile-avatar"]) {
    const img = document.querySelector(selector);
    if (!img) continue;
    if (src) { img.src = src; img.hidden = false; }
    else { img.hidden = true; img.removeAttribute("src"); }
  }
}
function formatOrderDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
}
function formatOrderTotal(value, currency) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Amount unavailable";
  try {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency: currency || "NGN" }).format(amount);
  } catch {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(amount);
  }
}
function orderStatusPresentation(value) {
  const raw = String(value || "pending").trim().toLowerCase().replaceAll("_", " ");
  const label = raw.replace(/\\b\\w/g, letter => letter.toUpperCase());
  if (["completed", "delivered", "fulfilled", "successful"].includes(raw)) return { label, className: "status-success" };
  if (["processing", "confirmed", "in progress", "shipped", "pending"].includes(raw)) return { label, className: "status-progress" };
  if (["cancelled", "canceled", "failed", "refunded", "rejected"].includes(raw)) return { label, className: "status-attention" };
  return { label, className: "status-neutral" };
}
function renderOrders(orders, append = false) {
  const container = document.querySelector("#customer-orders");
  if (!append) container.replaceChildren();
  if (!orders.length && !append) {
    const empty = document.createElement("div");
    empty.className = "dash-empty";
    const heading = document.createElement("strong");
    heading.textContent = "No orders yet";
    const copy = document.createElement("p");
    copy.textContent = "When you make a confirmed purchase or service booking, it will appear here.";
    const link = document.createElement("a");
    link.href = "store.html";
    link.textContent = "Explore Unique Store";
    empty.append(heading, copy, link);
    container.append(empty);
    return;
  }
  for (const order of orders) {
    const card = document.createElement("article");
    card.className = "account-order";
    const head = document.createElement("div");
    head.className = "account-order-head";
    const identity = document.createElement("div");
    identity.className = "account-order-identity";
    const number = document.createElement("strong");
    number.className = "account-order-number";
    number.textContent = order.order_number || "Order reference unavailable";
    const date = document.createElement("span");
    date.className = "account-order-date";
    date.textContent = "Placed " + formatOrderDate(order.created_at);
    identity.append(number, date);
    const status = document.createElement("span");
    const presentation = orderStatusPresentation(order.status);
    status.className = "order-status " + presentation.className;
    status.textContent = presentation.label;
    status.setAttribute("aria-label", "Order status: " + presentation.label);
    head.append(identity, status);
    const total = document.createElement("div");
    total.className = "account-order-total";
    const totalLabel = document.createElement("span");
    totalLabel.textContent = "Order total";
    const totalValue = document.createElement("strong");
    totalValue.textContent = formatOrderTotal(order.grand_total, order.currency || "NGN");
    total.append(totalLabel, totalValue);
    card.append(head, total);
    const details = document.createElement("details");
    details.className = "order-details";
    const summary = document.createElement("summary");
    summary.textContent = "View order details";
    details.append(summary);
    if (Array.isArray(order.items) && order.items.length) {
      const list = document.createElement("ul");
      list.className = "account-order-items";
      for (const item of order.items) {
        const li = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = item.product_name || item.name || "Item";
        const quantity = document.createElement("span");
        quantity.className = "order-item-qty";
        quantity.textContent = "Qty: " + Math.max(0, Number(item.quantity) || 0);
        li.append(name, quantity);
        list.append(li);
      }
      details.append(list);
    } else {
      const note = document.createElement("p");
      note.className = "order-details-note";
      note.textContent = "Item-level details are not available for this order.";
      details.append(note);
    }
    card.append(details);
    container.append(card);
  }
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
function setProfileEditing(editing) {
  for (const selector of ["#profile-phone", "#profile-country", "#profile-currency"]) {
    document.querySelector(selector).disabled = !editing;
  }
  document.querySelector("#profile-edit").hidden = editing;
  document.querySelector("#profile-form-actions").hidden = !editing;
}
function profileSnapshot() {
  return {
    phone_number: document.querySelector("#profile-phone").value,
    country_code: document.querySelector("#profile-country").value,
    preferred_currency: document.querySelector("#profile-currency").value,
  };
}
function restoreProfileSnapshot(snapshot) {
  document.querySelector("#profile-phone").value = snapshot.phone_number || "";
  document.querySelector("#profile-country").value = snapshot.country_code || "NG";
  document.querySelector("#profile-currency").value = snapshot.preferred_currency || "NGN";
}
let savedProfile = { phone_number: "", country_code: "NG", preferred_currency: "NGN" };
async function loadCustomerProfile() {
  try {
    const result = await customerRequest("/api/customer/profile");
    const profile = result.profile || {};
    savedProfile = {
      phone_number: profile.phone_number || "",
      country_code: profile.country_code || "NG",
      preferred_currency: profile.preferred_currency || "NGN",
    };
    restoreProfileSnapshot(savedProfile);
    setProfileEditing(false);
    showSectionNote("#profile-note", "");
  } catch (error) {
    setProfileEditing(false);
    showSectionNote("#profile-note", "Profile details could not be loaded yet. " + (error.message || ""), "error");
  }
}
async function loadCustomerWallet() {
  const balance = document.querySelector("#wallet-balance");
  const status = document.querySelector("#wallet-status");
  const count = document.querySelector("#wallet-transaction-count");
  const list = document.querySelector("#wallet-transactions");
  try {
    const result = await customerRequest("/api/customer/wallet");
    const wallet = result.wallet || {};
    balance.textContent = money(wallet.balance, wallet.currency || "NGN");
    count.textContent = String(wallet.posted_transactions ?? 0);
    status.textContent = "Wallet service connected";
    list.replaceChildren();
    const transactions = Array.isArray(result.transactions) ? result.transactions : [];
    if (!transactions.length) {
      const empty = document.createElement("div");
      empty.className = "dash-empty";
      const title = document.createElement("strong");
      title.textContent = "No wallet transactions yet";
      const copy = document.createElement("p");
      copy.textContent = "Your posted wallet activity will appear here.";
      empty.append(title, copy);
      list.append(empty);
      return;
    }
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
      meta.textContent = [String(tx.status || "pending").replaceAll("_", " "), tx.created_at ? new Date(tx.created_at).toLocaleString() : ""].filter(Boolean).join(" · ");
      card.append(head, meta);
      list.append(card);
    }
  } catch (error) {
    balance.textContent = "Unavailable";
    count.textContent = "—";
    status.textContent = "Secure wallet service is not available on the current API deployment.";
    list.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "dash-empty";
    const title = document.createElement("strong");
    title.textContent = "Wallet is not connected yet";
    const copy = document.createElement("p");
    copy.textContent = "The wallet API must be deployed and its database tables verified before balances or transactions can be shown.";
    empty.append(title, copy);
    list.append(empty);
  }
}
document.querySelector("#profile-edit").addEventListener("click", () => {
  restoreProfileSnapshot(savedProfile);
  setProfileEditing(true);
  showSectionNote("#profile-note", "");
  document.querySelector("#profile-phone").focus();
});
document.querySelector("#profile-cancel").addEventListener("click", () => {
  restoreProfileSnapshot(savedProfile);
  setProfileEditing(false);
  showSectionNote("#profile-note", "No changes were made.");
});
document.querySelector("#customer-profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = document.querySelector("#profile-save");
  const phone = document.querySelector("#profile-phone").value.trim();
  const country = document.querySelector("#profile-country").value.trim().toUpperCase();
  const phoneDigits = phone.replace(/\\D/g, "");
  if (phone && (phoneDigits.length < 7 || phoneDigits.length > 15)) {
    showSectionNote("#profile-note", "Enter a valid phone number with 7 to 15 digits.", "error");
    document.querySelector("#profile-phone").focus();
    return;
  }
  if (!/^[A-Z]{2}$/.test(country)) {
    showSectionNote("#profile-note", "Enter a valid two-letter country code.", "error");
    document.querySelector("#profile-country").focus();
    return;
  }
  button.disabled = true;
  button.textContent = "Saving…";
  showSectionNote("#profile-note", "Saving your changes…");
  try {
    const response = await fetch(PLATFORM_API_URL + "/api/customer/profile", {
      method: "PUT",
      headers: {
        Authorization: "Bearer " + await getCustomerAccessToken(),
        "Content-Type": "application/json",
      },
      cache: "no-store",
      body: JSON.stringify({
        phone_number: phone,
        country_code: country,
        preferred_currency: document.querySelector("#profile-currency").value,
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Profile could not be saved.");
    savedProfile = { phone_number: phone, country_code: country, preferred_currency: document.querySelector("#profile-currency").value };
    restoreProfileSnapshot(savedProfile);
    setProfileEditing(false);
    showSectionNote("#profile-note", "Your profile changes have been saved.", "success");
  } catch (error) {
    showSectionNote("#profile-note", error.message || "Profile could not be saved.", "error");
  } finally {
    button.disabled = false;
    button.textContent = "Save changes";
  }
});

let orderOffset = 0;
let totalOrdersLoaded = 0;
async function loadCustomerOrders() {
  const result = await customerRequest("/api/customer/orders?limit=10&offset=0");
  const orders = result.orders || [];
  renderOrders(orders);
  orderOffset = orders.length;
  totalOrdersLoaded = orders.length;
  setText("#orders-count", String(orders.length));
  const active = orders.filter(order => !["completed", "cancelled", "refunded", "delivered"].includes(String(order.status || "").toLowerCase())).length;
  setText("#active-orders-count", String(active));
  document.querySelector("#orders-more").hidden = orders.length < 10;
}
async function syncCustomerIdentity(user) {
  setText("#account-status", "Verifying");
  try {
    const result = await customerRequest("/api/customer/me");
    if (!result?.customer?.id) throw new Error("Your customer identity could not be verified.");
    setText("#account-status", "Active");
    await loadCustomerOrders();
    await Promise.all([loadCustomerProfile(), loadCustomerWallet()]);
  } catch (error) {
    setText("#account-status", "Unavailable");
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
  }
}
async function refreshSession() {
  try {
    await authReady;
    const result = await auth.getSession();
    const user = result?.data?.user || result?.data?.session?.user || null;
    if (!user) { showView("signin"); return; }
    const displayName = user.name || user.email?.split("@")[0] || "Customer";
    setText("#customer-name", displayName);
    setText("#profile-name", displayName);
    setText("#signed-in-message", user.email || "");
    setText("#dash-user-email", user.email || "");
    showAvatar(user);
    showView("signed-in");
    await syncCustomerIdentity(user);
  } catch (error) { showView("signin"); reportError(error); }
}

document.querySelector("#google-signin-button").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  showNote("Connecting to Google…");
  try {
    await authReady;
    const result = await auth.signIn.social({ provider: "google", callbackURL: window.location.origin + "/account.html" });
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
    const result = await customerRequest("/api/customer/orders?limit=10&offset=" + orderOffset);
    const orders = result.orders || [];
    renderOrders(orders, true);
    orderOffset += orders.length;
    totalOrdersLoaded += orders.length;
    setText("#orders-count", String(totalOrdersLoaded));
    button.hidden = orders.length < 10;
  } catch (error) {
    showNote(error.message || "Unable to load more orders.", "error");
  } finally { button.disabled = false; }
});
document.querySelector("#signout-button").addEventListener("click", async () => {
  try {
    await authReady;
    const result = await auth.signOut();
    if (result?.error) throw result.error;
    showView("signin");
    showNote("You have signed out.", "success");
  } catch (error) { reportError(error); }
});

// Keep the in-page customer navigation in sync with the visible dashboard section.
function initialiseDashboardNavigation() {
  const navLinks = [...document.querySelectorAll('.dash-nav a[href^="#"]')];
  const sections = navLinks
    .map(link => document.querySelector(link.getAttribute("href")))
    .filter(Boolean);
  function setActive(sectionId) {
    for (const link of navLinks) {
      const active = link.getAttribute("href") === "#" + sectionId;
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
      if (active && window.matchMedia("(max-width: 760px)").matches) {
        link.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
  }
  for (const link of navLinks) {
    link.addEventListener("click", () => {
      const target = link.getAttribute("href").slice(1);
      setActive(target);
    });
  }
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      if (visible[0]) setActive(visible[0].target.id);
    }, { rootMargin: "-18% 0px -62% 0px", threshold: [0, 0.1, 0.25, 0.5] });
    for (const section of sections) observer.observe(section);
  }
  setActive("overview");
}

initialiseDashboardNavigation();
refreshSession();
