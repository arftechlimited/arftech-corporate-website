import { createAuthClient } from "https://esm.sh/@neon/auth";

const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
const PLATFORM_API_URL = "https://arftech-platform-api-mc83.onrender.com";
const auth = createAuthClient(AUTH_URL);
const note = document.querySelector("#account-note");
const views = [...document.querySelectorAll(".account-view")];
const tabs = document.querySelector("#account-tabs");
let activeEmail = "";

function showNote(message, state = "") {
  note.textContent = message || "";
  note.dataset.state = state;
}
function showView(name) {
  views.forEach((view) => { view.hidden = view.id === "signed-in-view" ? name !== "signed-in" : view.id !== name + "-form"; });
  if (name === "signed-in") document.querySelector("#signed-in-view").hidden = false;
  tabs.hidden = !["signin", "signup"].includes(name);
  tabs.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === name)));
  showNote("");
}
function formData(form) { return Object.fromEntries(new FormData(form).entries()); }
function reportError(error) {
  const message = error?.message || error?.error?.message || "Something went wrong. Please try again.";
  showNote(message, "error");
}
async function getCustomerAccessToken() {
  // Neon Managed Auth exposes JWTs through token().data.token.
  // If token creation races session restoration, re-check the existing
  // session and retry once; never sign the customer out or create a new account.
  let tokenResult = await auth.token();
  if (tokenResult?.error) throw tokenResult.error;
  let token = tokenResult?.data?.token;
  if (typeof token === "string" && token.length > 0) return token;

  const sessionResult = await auth.getSession();
  if (sessionResult?.error) throw sessionResult.error;
  if (!sessionResult?.data?.user) {
    throw new Error("Your sign-in session is no longer available. Please sign in again.");
  }

  tokenResult = await auth.token();
  if (tokenResult?.error) throw tokenResult.error;
  token = tokenResult?.data?.token;
  if (typeof token !== "string" || token.length === 0) {
    throw new Error("Neon Auth has an active session but did not issue a customer access token. Refresh the page and try again.");
  }
  return token;
}

async function customerRequest(path, options = {}) {
  const token = await getCustomerAccessToken();
  const response = await fetch(PLATFORM_API_URL + path, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: "Bearer " + token,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result.error === "unauthorized"
      ? "ARFTECH Platform rejected the customer token. The API authentication configuration needs checking."
      : result.error || "Customer account service is temporarily unavailable.";
    throw new Error(message);
  }
  return result;
}
function showProfileNote(message, state = "") {
  const element = document.querySelector("#profile-note");
  element.textContent = message;
  element.dataset.state = state;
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
async function loadCustomerDashboard() {
  const [profileResult, ordersResult] = await Promise.all([
    customerRequest("/api/customer/profile"),
    customerRequest("/api/customer/orders?limit=10&offset=0"),
  ]);
  const profile = profileResult.profile || {};
  document.querySelector("#profile-phone").value = profile.phone_number || "";
  document.querySelector("#profile-country").value = profile.country_code || "NG";
  document.querySelector("#profile-currency").value = profile.preferred_currency || "NGN";
  renderOrders(ordersResult.orders || []);
  orderOffset = (ordersResult.orders || []).length;
  document.querySelector("#orders-more").hidden = orderOffset < 10;
}

async function syncCustomerIdentity() {
  const message = document.querySelector("#signed-in-message");
  let status = document.querySelector("#customer-api-status");
  if (!status) {
    status = document.createElement("p");
    status.id = "customer-api-status";
    status.className = "account-small";
    message.insertAdjacentElement("afterend", status);
  }
  status.textContent = "Checking your customer identity…";
  try {
    const token = await getCustomerAccessToken();
    const response = await fetch(PLATFORM_API_URL + "/api/customer/me", {
      method: "GET",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Customer API unavailable");
    const result = await response.json();
    if (!result?.customer?.id) throw new Error("Customer identity not returned");
    status.textContent = "Your customer identity is verified with ARFTECH Platform.";
    status.dataset.state = "success";
    await loadCustomerDashboard();
  } catch (error) {
    const detail = error?.message || "Customer identity verification failed.";
    status.textContent = detail;
    status.dataset.state = "pending";
  }
}
async function refreshSession() {
  try {
    const result = await auth.getSession();
    const user = result?.data?.user;
    if (user) {
      document.querySelector("#signed-in-message").textContent = "Signed in as " + user.email + ".";
      showView("signed-in");
      await syncCustomerIdentity();
    } else showView("signin");
  } catch { showView("signin"); }
}

document.querySelector("#google-signin-button").addEventListener("click", async (event) => {\n  const button = event.currentTarget;\n  button.disabled = true;\n  showNote("Connecting to Google…");\n  try {\n    const result = await auth.signIn.social({\n      provider: "google",\n      callbackURL: window.location.origin + "/account.html",\n    });\n    if (result?.error) throw result.error;\n  } catch (error) {\n    reportError(error);\n    button.disabled = false;\n  }\n});\n\ntabs.addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (button) showView(button.dataset.view);
});
document.querySelector("#signin-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = event.currentTarget; const data = formData(form);
  const submit = form.querySelector("button[type=submit]"); submit.disabled = true; showNote("Signing in…");
  try {
    const result = await auth.signIn.email({ email: data.email, password: data.password });
    if (result.error) throw result.error;
    await refreshSession();
    showNote("You are signed in.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});
document.querySelector("#signup-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = event.currentTarget; const data = formData(form);
  const submit = form.querySelector("button[type=submit]"); submit.disabled = true; showNote("Creating your account…");
  try {
    const result = await auth.signUp.email({ name: data.name, email: data.email, password: data.password });
    if (result.error) throw result.error;
    activeEmail = data.email;
    document.querySelector("#verify-email").value = activeEmail;
    showView("verify");
    showNote("Account created. Enter the verification code sent to your email.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});
document.querySelector("#verify-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = formData(event.currentTarget); const submit = event.currentTarget.querySelector("button");
  submit.disabled = true; showNote("Verifying your email…");
  try {
    const result = await auth.emailOtp.verifyEmail({ email: data.email, otp: data.otp });
    if (result.error) throw result.error;
    await refreshSession();
    showNote("Email verified successfully.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});
document.querySelector("#show-forgot").addEventListener("click", () => showView("forgot"));
document.querySelector("#forgot-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = formData(event.currentTarget); const submit = event.currentTarget.querySelector("button");
  submit.disabled = true; showNote("Requesting a password reset code…");
  try {
    const result = await auth.emailOtp.sendVerificationOtp({ email: data.email, type: "forget-password" });
    if (result.error) throw result.error;
    document.querySelector("#reset-email").value = data.email;
    showView("reset");
    showNote("If the account is eligible, a reset code will be sent to its email address.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});
document.querySelector("#reset-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = formData(event.currentTarget); const submit = event.currentTarget.querySelector("button");
  submit.disabled = true; showNote("Updating your password…");
  try {
    const result = await auth.emailOtp.resetPassword({ email: data.email, otp: data.otp, password: data.password });
    if (result.error) throw result.error;
    showView("signin");
    document.querySelector("#signin-email").value = data.email;
    showNote("Password updated. You can now sign in.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});

document.querySelector("#profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector("button[type=submit]");
  submit.disabled = true;
  showProfileNote("Saving your profile…");
  try {
    const data = formData(form);
    await customerRequest("/api/customer/profile", {
      method: "PUT",
      body: JSON.stringify(data),
    });
    showProfileNote("Your profile has been saved.", "success");
  } catch (error) {
    showProfileNote(error.message || "Unable to save your profile.", "error");
  } finally {
    submit.disabled = false;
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
  try { const result = await auth.signOut(); if (result.error) throw result.error; showView("signin"); showNote("You have signed out.", "success"); }
  catch (error) { reportError(error); }
});
refreshSession();
