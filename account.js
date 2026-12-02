const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
const PLATFORM_API_URL = "https://arftech-wallet-api-test.onrender.com";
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
async function customerRequest(path, options = {}) {
  const token = await getCustomerAccessToken();
  const response = await fetch(PLATFORM_API_URL + path, {
    method: options.method || "GET",
    headers: {
      Authorization: "Bearer " + token,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    cache: "no-store",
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
    const number = document.createElement("strong");
    number.textContent = order.order_number || "Order";
    const status = document.createElement("span");
    status.className = "order-status";
    const rawStatus = String(order.status || "pending").replaceAll("_", " ");
    status.textContent = rawStatus;
    head.append(number, status);
    const total = document.createElement("p");
    total.textContent = new Intl.NumberFormat(undefined, { style: "currency", currency: order.currency || "NGN" }).format(Number(order.grand_total || 0));
    const date = document.createElement("p");
    date.textContent = order.created_at ? new Date(order.created_at).toLocaleString() : "";
    card.append(head, total, date);
    if (Array.isArray(order.items) && order.items.length) {
      const list = document.createElement("ul");
      list.className = "account-order-items";
      for (const item of order.items) {
        const li = document.createElement("li");
        li.textContent = (item.product_name || "Item") + " × " + Number(item.quantity || 0);
        list.append(li);
      }
      card.append(list);
    }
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

async function verifyWalletFundingReturn() {
  const params = new URLSearchParams(window.location.search);
  const reference = params.get("reference") || params.get("trxref");
  if (!reference) return;
  showSectionNote("#wallet-note", "Confirming your Paystack payment securely…");
  try {
    const result = await customerRequest("/api/customer/wallet/fund/verify", {
      method: "POST", body: { reference },
    });
    showSectionNote("#wallet-note",
      result.already_posted ? "This payment was already added to your wallet." : "Payment verified. Your wallet has been credited.",
      "success");
    params.delete("reference");
    params.delete("trxref");
    const query = params.toString();
    window.history.replaceState({}, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
    await loadCustomerWallet();
  } catch (error) {
    showSectionNote("#wallet-note",
      "Payment verification is not complete yet. Your wallet has not been credited unless Paystack verification succeeds. " +
      (error.message || "Please refresh this page to retry."),
      "error");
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

document.querySelector("#wallet-fund-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = document.querySelector("#wallet-fund-submit");
  const amountInput = document.querySelector("#wallet-fund-amount");
  const amountNaira = Number(amountInput.value);
  const amountKobo = Math.round(amountNaira * 100);
  if (!Number.isFinite(amountNaira) || amountKobo < 10000 || amountKobo > 100000000 || Math.abs(amountNaira * 100 - amountKobo) > 0.000001) {
    showSectionNote("#wallet-note", "Enter an amount from ₦100 to ₦1,000,000, with no more than two decimal places.", "error");
    return;
  }
  button.disabled = true;
  showSectionNote("#wallet-note", "Preparing secure Paystack checkout…");
  try {
    const result = await customerRequest("/api/customer/wallet/fund/initialize", {
      method: "POST", body: { amount_kobo: amountKobo },
    });
    if (!result.authorization_url || !result.reference) throw new Error("The payment provider did not return a checkout link.");
    window.location.assign(result.authorization_url);
  } catch (error) {
    showSectionNote("#wallet-note", error.message || "Unable to start wallet funding.", "error");
    button.disabled = false;
  }
});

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
        phone_number: document.querySelector("#profile-phone").value.trim(),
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
    await verifyWalletFundingReturn();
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
refreshSession();
