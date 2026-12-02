const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
const PLATFORM_API_URL = "https://arftech-wallet-api-test.onrender.com";
let auth;
let pendingEmail = "";
let resetEmail = "";
const note = document.querySelector("#account-note");
const authReady = import("https://esm.sh/@neon/auth@latest?bundle")
  .then(({ createAuthClient }) => {
    if (typeof createAuthClient !== "function") throw new Error("Neon Auth SDK did not load correctly.");
    auth = createAuthClient(AUTH_URL);
    return auth;
  });

function showNote(message, state = "") {
  note.textContent = message || "";
  note.dataset.state = state;
}
function showPanel(name) {
  for (const id of ["signin-panel", "verify-email-panel", "reset-password-panel", "signed-in-view"]) {
    document.getElementById(id).hidden = id !== name;
  }
  showNote("");
}
function reportError(error) {
  showNote(error?.message || error?.error?.message || "Something went wrong. Please try again.", "error");
}
async function getCustomerAccessToken() {
  await authReady;
  const result = await auth.token();
  const token = result?.data?.token;
  if (result?.error || typeof token !== "string" || !token.length) {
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
async function syncCustomerIdentity() {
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
    document.querySelector("#customer-orders").textContent = "Your orders will appear here once secure customer access is available.";
  }
}
async function refreshSession() {
  try {
    await authReady;
    const result = await auth.getSession();
    const user = result?.data?.user || result?.data?.session?.user || null;
    if (!user) { showPanel("signin-panel"); return; }
    document.querySelector("#customer-name").textContent = user.name || user.email?.split("@")[0] || "Welcome";
    document.querySelector("#signed-in-message").textContent = user.email || "";
    const avatar = document.querySelector("#customer-avatar");
    if (user.image || user.picture) { avatar.src = user.image || user.picture; avatar.hidden = false; }
    else { avatar.hidden = true; avatar.removeAttribute("src"); }
    showPanel("signed-in-view");
    await syncCustomerIdentity();
  } catch (error) { showPanel("signin-panel"); reportError(error); }
}

document.querySelector("#customer-auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget, button = event.submitter;
  const email = form.elements.email.value.trim(), password = form.elements.password.value, name = form.elements.name.value.trim();
  const mode = button?.dataset.mode || "signin";
  if (mode === "signup" && !name) { showNote("Enter your full name to create an account.", "error"); return; }
  button.disabled = true;
  showNote(mode === "signup" ? "Creating your account and sending your verification code…" : "Signing in…");
  try {
    await authReady;
    if (mode === "signup") {
      const result = await auth.signUp.email({name,email,password});
      if (result?.error) throw result.error;
      pendingEmail = email;
      document.querySelector("#verify-email-address").textContent = email;
      showPanel("verify-email-panel");
      showNote("Your account has been created. Enter the six-digit code sent to your email.", "success");
    } else {
      const result = await auth.signIn.email({email,password});
      if (result?.error) throw result.error;
      await refreshSession();
    }
  } catch (error) {
    const message = error?.message || "";
    if (/email.*not.*verified|verification.*required|verify.*email/i.test(message)) {
      pendingEmail = email;
      document.querySelector("#verify-email-address").textContent = email;
      showPanel("verify-email-panel");
      showNote("Please verify your email using the code sent to your inbox.", "error");
    } else reportError(error);
  } finally { button.disabled = false; }
});

document.querySelector("#verify-email-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type="submit"]');
  const otp = event.currentTarget.elements.otp.value.trim();
  button.disabled = true;
  try {
    await authReady;
    const verified = await auth.emailOtp.verifyEmail({email:pendingEmail,otp});
    if (verified?.error) throw verified.error;
    const password = document.querySelector("#customer-password").value;
    if (password) {
      const signed = await auth.signIn.email({email:pendingEmail,password});
      if (signed?.error) throw signed.error;
      await refreshSession();
    } else {
      showPanel("signin-panel");
      document.querySelector("#customer-email").value = pendingEmail;
      showNote("Email verified successfully. Sign in with your password.", "success");
    }
  } catch (error) { reportError(error); }
  finally { button.disabled = false; }
});
document.querySelector("#resend-verification-button").addEventListener("click", async () => {
  try {
    await authReady;
    const result = await auth.emailOtp.sendVerificationOtp({email:pendingEmail,type:"email-verification"});
    if (result?.error) throw result.error;
    showNote("A new verification code has been sent.", "success");
  } catch (error) { reportError(error); }
});
document.querySelector("#back-to-signin-from-verify").addEventListener("click", () => showPanel("signin-panel"));

document.querySelector("#forgot-password-button").addEventListener("click", () => {
  resetEmail = document.querySelector("#customer-email").value.trim();
  document.querySelector("#reset-email").value = resetEmail;
  document.querySelector("#request-reset-form").hidden = false;
  document.querySelector("#complete-reset-form").hidden = true;
  showPanel("reset-password-panel");
});
document.querySelector("#request-reset-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button");
  resetEmail = document.querySelector("#reset-email").value.trim();
  button.disabled = true;
  try {
    await authReady;
    const result = await auth.emailOtp.requestPasswordReset({email:resetEmail});
    if (result?.error) throw result.error;
    document.querySelector("#request-reset-form").hidden = true;
    document.querySelector("#complete-reset-form").hidden = false;
    showNote("If an account exists for this email, a password-reset code has been sent.", "success");
  } catch (error) { reportError(error); }
  finally { button.disabled = false; }
});
document.querySelector("#complete-reset-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector("button");
  button.disabled = true;
  try {
    await authReady;
    const result = await auth.emailOtp.resetPassword({email:resetEmail,otp:form.elements.otp.value.trim(),password:form.elements.password.value});
    if (result?.error) throw result.error;
    showPanel("signin-panel");
    document.querySelector("#customer-email").value = resetEmail;
    document.querySelector("#customer-password").value = "";
    showNote("Your password has been reset. Sign in with your new password.", "success");
  } catch (error) { reportError(error); }
  finally { button.disabled = false; }
});
document.querySelector("#back-to-signin-from-reset").addEventListener("click", () => showPanel("signin-panel"));

document.querySelector("#orders-more").addEventListener("click", async (event) => {
  const button = event.currentTarget; button.disabled = true;
  try {
    const result = await customerRequest("/api/customer/orders?limit=10&offset=" + orderOffset);
    const orders = result.orders || [];
    renderOrders(orders, true); orderOffset += orders.length; button.hidden = orders.length < 10;
  } catch (error) { showNote(error.message || "Unable to load more orders.", "error"); }
  finally { button.disabled = false; }
});
document.querySelector("#signout-button").addEventListener("click", async () => {
  try {
    await authReady;
    const result = await auth.signOut();
    if (result?.error) throw result.error;
    showPanel("signin-panel");
    showNote("You have signed out.", "success");
  } catch (error) { reportError(error); }
});
refreshSession();
