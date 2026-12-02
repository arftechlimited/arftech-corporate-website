const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
const PLATFORM_API_URL = "https://arftech-platform-api-mc83.onrender.com";
let auth;
let pendingVerificationEmail = "";
let pendingResetEmail = "";
const note = document.querySelector("#account-note");
const authReady = import("https://esm.sh/@neon/auth?bundle")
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
  await authReady;
  const tokenResult = await auth.token();
  const token = tokenResult?.data?.token || null;
  if (tokenResult?.error || typeof token !== "string" || !token.length) {
    throw new Error(tokenResult?.error?.message || "Your customer session has expired or could not issue an access token. Please sign in again.");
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
      ? "Your customer session could not be verified by the customer API."
      : result.error || "Customer account service is temporarily unavailable.");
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
  if (bvn && !/^\\d{11}$/.test(bvn)) {
    note.textContent = "BVN must contain exactly 11 digits.";
    note.dataset.state = "error";
    return;
  }
  if ((accountNumber && !/^\\d{10}$/.test(accountNumber)) ||
      (bankCode && !/^\\d{3}$/.test(bankCode)) ||
      (Boolean(accountNumber) !== Boolean(bankCode))) {
    note.textContent = "Enter a valid 10-digit bank account number together with its 3-digit bank code.";
    note.dataset.state = "error";
    return;
  }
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
  if (!button) return;
  button.disabled = true;
  showNote(mode === "signup" ? "Creating your ARFTECH customer account…" : "Signing in…");
  try {
    await authReady;
    const result = mode === "signup"
      ? await auth.signUp.email({ name, email, password })
      : await auth.signIn.email({ email, password });
    if (result?.error) throw result.error;
    if (mode === "signup") {
      pendingVerificationEmail = email;
      setText("#verification-email-label", email);
      form.hidden = true;
      document.querySelector("#email-verification-form").hidden = false;
      document.querySelector("#account-links").hidden = true;
      showNote("Your account was created. Enter the verification code sent to your email.", "success");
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
  const button = event.currentTarget.querySelector("button[type=submit]");
  const otp = document.querySelector("#email-verification-code").value.trim();
  if (!pendingVerificationEmail || !/^\\d{6,8}$/.test(otp)) {
    showNote("Enter the verification code sent to your email.", "error");
    return;
  }
  button.disabled = true;
  try {
    await authReady;
    const result = await auth.emailOtp.verifyEmail({ email: pendingVerificationEmail, otp });
    if (result?.error) throw result.error;
    document.querySelector("#email-verification-form").hidden = true;
    document.querySelector("#customer-auth-form").hidden = false;
    document.querySelector("#account-links").hidden = false;
    pendingVerificationEmail = "";
    showNote("Email verified. Signing you in…", "success");
    await refreshSession();
  } catch (error) {
    reportError(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#resend-verification-code").addEventListener("click", async () => {
  if (!pendingVerificationEmail) return;
  const button = document.querySelector("#resend-verification-code");
  button.disabled = true;
  try {
    await authReady;
    const result = await auth.emailOtp.sendVerificationOtp({
      email: pendingVerificationEmail,
      type: "email-verification",
    });
    if (result?.error) throw result.error;
    showNote("A new verification code has been sent.", "success");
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
    await authReady;
    const result = await auth.emailOtp.requestPasswordReset({ email });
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
  const otp = form.querySelector("#password-reset-code").value.trim();
  const password = form.querySelector("#password-reset-new").value;
  if (!pendingResetEmail || !/^\\d{6,8}$/.test(otp) || password.length < 8) {
    showNote("Enter the code and a new password of at least 8 characters.", "error");
    return;
  }
  button.disabled = true;
  try {
    await authReady;
    const result = await auth.emailOtp.resetPassword({
      email: pendingResetEmail,
      otp,
      password,
    });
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
