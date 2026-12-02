const AUTH_URL = "https://ep-curly-morning-bgp3nb8z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth";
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
  document.querySelector("#signin-panel").hidden = name === "signed-in";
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
      throw new Error("Your session has expired. Please sign in again.");
    }
    throw new Error("Neon could not issue a customer access token. Please sign in again.");
  }
  return token;
}
async function customerRequest(path) {
  const token = await getCustomerAccessToken();
  const response = await fetch(PLATFORM_API_URL + path, {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result.error === "unauthorized"
      ? "Your customer session could not be verified by the test API."
      : result.error || "Customer account service is temporarily unavailable.";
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
async function loadCustomerWallet() {
  const result = await customerRequest("/api/customer/wallet");
  const wallet = result.wallet || {};
  const balance = Number(wallet.balance_kobo || 0) / 100;
  document.querySelector("#wallet-balance").textContent = new Intl.NumberFormat("en-NG", {style:"currency",currency:"NGN"}).format(balance);
  const list = document.querySelector("#wallet-transactions"); list.replaceChildren();
  for (const tx of (result.transactions || [])) {
    const item = document.createElement("p"); item.className = "account-small";
    const amount = Number(tx.amount_kobo || 0) / 100;
    item.textContent = (tx.description || tx.transaction_type || "Wallet transaction") + " · " + (tx.direction === "credit" ? "+" : "−") + new Intl.NumberFormat("en-NG",{style:"currency",currency:tx.currency || "NGN"}).format(amount) + " · " + (tx.status || "pending");
    list.append(item);
  }
  if (!list.children.length) { const empty = document.createElement("p"); empty.className = "account-small"; empty.textContent = "No wallet transactions yet."; list.append(empty); }
}
async function loadCustomerOrders() {
  const result = await customerRequest("/api/customer/orders?limit=10&offset=0");
  const orders = result.orders || [];
  renderOrders(orders);
  orderOffset = orders.length;
  document.querySelector("#orders-more").hidden = orderOffset < 10;
}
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
    await Promise.all([loadCustomerOrders(), loadCustomerWallet()]);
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
  event.preventDefault(); const form = event.currentTarget; const button = event.submitter;
  const email = form.elements.email.value.trim(), password = form.elements.password.value, name = form.elements.name.value.trim();
  const mode = button && button.dataset.mode || "signin"; if (mode === "signup" && !name) { showNote("Enter your full name to create an account.", "error"); return; } button.disabled = true;
  showNote(mode === "signup" ? "Creating your test customer account…" : "Signing in…");
  try {
    await authReady;
    const result = mode === "signup" ? await auth.signUp.email({name,email,password,callbackURL:window.location.origin+"/account.html"}) : await auth.signIn.email({email,password,callbackURL:window.location.origin+"/account.html"});
    if (result && result.error) throw result.error;
    showNote(mode === "signup" ? "Account created. Your test account is ready." : "Signed in successfully.", "success");
    await refreshSession();
  } catch (error) { reportError(error); } finally { button.disabled = false; }
});
document.querySelector("#forgot-password-button").addEventListener("click", async () => {
  const email = document.querySelector("#customer-email").value.trim();
  if (!email) { showNote("Enter your email address first.", "error"); return; }
  try { await authReady; const result = await auth.requestPasswordReset({email,redirectTo:window.location.origin+"/account.html"}); if (result && result.error) throw result.error; showNote("If an account exists for that email, password-reset instructions will be sent.", "success"); }
  catch (error) { reportError(error); }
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
