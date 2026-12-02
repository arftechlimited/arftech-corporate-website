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
  document.querySelector("#google-signin-button").hidden = name === "signed-in";
  const signInPanel = document.querySelector("#signin-panel");
  if (signInPanel) signInPanel.hidden = name === "signed-in";
  showNote("");
}
function reportError(error) {
  showNote(error?.message || error?.error?.message || "Something went wrong. Please try again.", "error");
}
async function getCustomerAccessToken() {
  // The browser SDK's token() method may return its cached session shape
  // instead of a JWT. Ask Neon Auth's token endpoint with the session cookie.
  const tokenResponse = await fetch(AUTH_URL + "/token", {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const tokenPayload = await tokenResponse.json().catch(() => ({}));
  const token = tokenPayload?.data?.token || tokenPayload?.token || null;
  if (!tokenResponse.ok || typeof token !== "string" || !token.length) {
    if (tokenResponse.status === 401 || tokenResponse.status === 403) {
      throw new Error("Your Google sign-in session has expired. Please sign in again.");
    }
    throw new Error("Google sign-in is active, but Neon could not issue a customer access token. Please sign out and sign in again.");
  }
  return token;
}
async function customerRequest(path, options = {}) {
  const token = await getCustomerAccessToken();
  const headers = { Authorization: "Bearer " + token };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(PLATFORM_API_URL + path, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result.message || (result.error === "unauthorized"
      ? "Your Google session is active, but the customer API could not verify its access token."
      : result.error || "Customer account service is temporarily unavailable.");
    throw new Error(message);
  }
  return result;
}
function renderOrders(orders, append = false) {
  const container = document.querySelector("#customer-orders");
  if (!append) container.replaceChildren();
  if (!orders.length && !append) {
    const empty = document.createElement("p");
    empty.className = "account-small";
    empty.textContent = "You have no orders yet. Your confirmed purchases will appear here.";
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
    status.textContent = String(order.status || "pending").replaceAll("_", " ");
    head.append(number, status);
    const total = document.createElement("p");
    total.textContent = new Intl.NumberFormat(undefined, { style: "currency", currency: order.currency || "NGN" }).format(Number(order.grand_total || 0));
    const date = document.createElement("p");
    date.className = "account-small";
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
let orderOffset = 0;
async function loadCustomerOrders() {
  const result = await customerRequest("/api/customer/orders?limit=10&offset=0");
  const orders = result.orders || [];
  renderOrders(orders);
  orderOffset = orders.length;
  document.querySelector("#orders-more").hidden = orderOffset < 10;
}
function walletMoney(value) {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(Number(value || 0));
}
async function loadCustomerWallet() {
  const status = document.querySelector("#wallet-account-status");
  const details = document.querySelector("#wallet-account-details");
  const form = document.querySelector("#wallet-account-form");
  try {
    const result = await customerRequest("/api/customer/wallet");
    const wallet = result.wallet || {};
    const account = result.account || null;
    document.querySelector("#wallet-balance").textContent = walletMoney(wallet.balance);
    document.querySelector("#wallet-transaction-count").textContent = String(wallet.posted_transactions ?? 0);
    document.querySelector("#wallet-account-name").textContent = account?.account_name || "Not assigned yet";
    document.querySelector("#wallet-account-number").textContent = account?.account_number || "—";
    document.querySelector("#wallet-bank-name").textContent = account?.bank_name || "Awaiting assignment";
    status.textContent = account?.status === "active" ? "Ready to receive bank transfers" :
      account?.status === "pending" ? "Account assignment is processing. Refresh shortly." :
      account?.status === "failed" ? "Account assignment needs attention. You can try again." :
      "Request your personal bank account number below.";
    details.hidden = !account?.account_number;
    form.querySelector("button[type=submit]").disabled = account?.status === "active" || account?.status === "pending";
    const list = document.querySelector("#wallet-transactions");
    list.replaceChildren();
    const txs = Array.isArray(result.transactions) ? result.transactions : [];
    if (!txs.length) {
      const empty = document.createElement("p");
      empty.className = "account-small";
      empty.textContent = "No wallet funding activity yet.";
      list.append(empty);
    } else {
      for (const tx of txs) {
        const row = document.createElement("article");
        row.className = "account-order";
        const head = document.createElement("div");
        head.className = "account-order-head";
        const label = document.createElement("strong");
        label.textContent = tx.description || "Wallet transaction";
        const amount = document.createElement("strong");
        amount.textContent = (tx.direction === "credit" ? "+" : "−") + walletMoney(Number(tx.amount_kobo || 0) / 100);
        head.append(label, amount);
        const meta = document.createElement("p");
        meta.className = "account-small";
        meta.textContent = [tx.status, tx.created_at ? new Date(tx.created_at).toLocaleString() : ""].filter(Boolean).join(" · ");
        row.append(head, meta);
        list.append(row);
      }
    }
  } catch (error) {
    document.querySelector("#wallet-balance").textContent = "Unavailable";
    status.textContent = error.message || "Wallet service is not available yet.";
    details.hidden = true;
    form.querySelector("button[type=submit]").disabled = false;
  }
}
document.querySelector("#wallet-account-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const phone = form.querySelector("#wallet-phone").value.trim();
  const bvn = form.querySelector("#wallet-bvn").value.trim();
  const accountNumber = form.querySelector("#wallet-bank-account").value.trim();
  const bankCode = form.querySelector("#wallet-bank-code").value.trim();
  const note = document.querySelector("#wallet-request-note");
  if (!phone) { note.textContent = "Enter your phone number first."; note.dataset.state = "error"; return; }
  if (!bvn && !(accountNumber && bankCode)) {
    note.textContent = "If Paystack requests identity verification, provide your BVN or your bank account number and bank code.";
  } else {
    note.textContent = "Your verification details will be sent securely to Paystack and will not be stored by ARFTECH.";
  }
  note.dataset.state = "";
  button.disabled = true;
  try {
    await customerRequest("/api/customer/profile", {
      method: "PUT",
      body: { phone_number: phone, country_code: "NG", preferred_currency: "NGN" },
    });
    const result = await customerRequest("/api/customer/wallet", {
      method: "POST",
      body: {
        consent: document.querySelector("#wallet-dva-consent").checked,
        preferred_bank: "titan-paystack",
        ...(bvn ? { bvn } : {}),
        ...(accountNumber && bankCode ? { account_number: accountNumber, bank_code: bankCode } : {}),
      },
    });
    note.textContent = result.message || "Your bank account assignment has been requested.";
    note.dataset.state = "success";
    form.querySelector("#wallet-bvn").value = "";
    form.querySelector("#wallet-bank-account").value = "";
    form.querySelector("#wallet-bank-code").value = "";
    await loadCustomerWallet();
  } catch (error) {
    note.textContent = error.message || "We could not request your bank account. Please try again.";
    note.dataset.state = "error";
    button.disabled = false;
  }
});
document.querySelector("#wallet-refresh").addEventListener("click", loadCustomerWallet);

async function syncCustomerIdentity(user) {
  const status = document.querySelector("#customer-api-status") || document.createElement("p");
  status.id = "customer-api-status";
  status.className = "account-small";
  document.querySelector("#signed-in-message").insertAdjacentElement("afterend", status);
  status.textContent = "Verifying your secure customer access…";
  try {
    const result = await customerRequest("/api/customer/me");
    if (!result?.customer?.id) throw new Error("Your customer identity could not be verified.");
    status.textContent = "Your customer account is ready.";
    status.dataset.state = "success";
    await loadCustomerOrders();
    await loadCustomerWallet();
  } catch (error) {
    status.textContent = error?.message || "Customer services are temporarily unavailable.";
    status.dataset.state = "error";
    document.querySelector("#customer-orders").innerHTML = '<p class="account-small">Your orders will appear here once secure customer access is available.</p>';
  }
}
async function refreshSession() {
  try {
    await authReady;
    const result = await auth.getSession();
    const user = result?.data?.user || result?.data?.session?.user || null;
    if (!user) { showView("signin"); return; }
    document.querySelector("#customer-name").textContent = user.name || user.email?.split("@")[0] || "Welcome";
    document.querySelector("#signed-in-message").textContent = user.email || "";
    const avatar = document.querySelector("#customer-avatar");
    if (user.image || user.picture) {
      avatar.src = user.image || user.picture;
      avatar.hidden = false;
    } else {
      avatar.hidden = true;
      avatar.removeAttribute("src");
    }
    showView("signed-in");
    await syncCustomerIdentity(user);
  } catch (error) { showView("signin"); reportError(error); }
}


document.querySelector("#customer-auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = event.submitter;
  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;
  const name = form.elements.name.value.trim();
  const mode = button?.dataset.mode || "signin";
  if (mode === "signup" && !name) {
    showNote("Enter your full name to create an account.", "error");
    return;
  }
  button.disabled = true;
  showNote(mode === "signup" ? "Creating your ARFTECH customer account…" : "Signing in…");
  try {
    await authReady;
    const result = mode === "signup"
      ? await auth.signUp.email({ name, email, password, callbackURL: window.location.origin + "/account.html" })
      : await auth.signIn.email({ email, password, callbackURL: window.location.origin + "/account.html" });
    if (result?.error) throw result.error;
    showNote(mode === "signup" ? "Account created. Check your email if verification is required." : "Signed in successfully.", "success");
    await refreshSession();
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
  try {
    await authReady;
    const result = await auth.requestPasswordReset({
      email,
      redirectTo: window.location.origin + "/account.html",
    });
    if (result?.error) throw result.error;
    showNote("If an account exists for that email, password-reset instructions will be sent.", "success");
  } catch (error) {
    reportError(error);
  }
});
\ndocument.querySelector("#google-signin-button").addEventListener("click", async (event) => {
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
    button.hidden = orders.length < 10;
  } catch (error) {
    showNote(error.message || "Unable to load more orders.", "error");
  } finally {
    button.disabled = false;
  }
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
