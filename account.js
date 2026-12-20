const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
const PLATFORM_API_URL = "https://api.arftech.com.ng";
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
  if (name === "signed-in") {
    try {
      const pending = JSON.parse(sessionStorage.getItem("arftech-wallet-store-product") || "null");
      if (pending && typeof pending.id === "string" && /^[0-9a-f-]{36}$/i.test(pending.id)) {
        window.location.replace("store.html");
      }
    } catch {
      sessionStorage.removeItem("arftech-wallet-store-product");
    }
  }
}
function reportError(error) {
  showNote(error?.message || error?.error?.message || "Something went wrong. Please try again.", "error");
}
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
  await authReady;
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let response;
  try {
    response = await fetch(PLATFORM_API_URL + path, {
      method: options.method || "GET",
      headers: {
        Authorization: "Bearer " + token,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("The secure customer service did not respond in time. Please try refreshing.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = result.message || result.error || "No error details were returned.";
    const message = result.error === "unauthorized"
      ? "Your Google session is active, but the customer API could not verify its access token."
      : "Wallet API returned HTTP " + response.status + " from " + response.url + " (" + detail + ").";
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
function walletAccountPanel() {
  let panel = document.querySelector("#wallet-account-panel");
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "wallet-account-panel";
    panel.className = "dash-stat";
    panel.style.cssText = "margin:18px 0;padding:18px;border:1px solid var(--dash-line);border-radius:14px";
    const walletHero = document.querySelector("#wallet-hero-wallet");
    walletHero?.append(panel);
  }
  return panel;
}
function renderWalletAccount(account) {
  const panel = walletAccountPanel();
  panel.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = "Your dedicated bank account";
  panel.append(heading);
  if (account?.status === "active" && account.account_number) {
    const details = [
      ["Bank", account.bank_name || "Partner bank"],
      ["Account name", account.account_name || "ARFTECH customer"],
      ["Account number", account.account_number],
      ["Currency", account.currency || "NGN"],
    ];
    for (const [label, value] of details) {
      const line = document.createElement("p");
      line.style.margin = "8px 0";
      const strong = document.createElement("strong");
      strong.textContent = label + ": ";
      line.append(strong, document.createTextNode(String(value)));
      panel.append(line);
    }
    const instruction = document.createElement("p");
    instruction.textContent = "Transfer to this account to fund your ARFTECH Wallet. Your balance updates after Paystack confirms the transfer.";
    panel.append(instruction);
    return;
  }
  const message = document.createElement("p");
  message.textContent = account?.status === "pending"
    ? "Your dedicated bank account request is being processed. Refresh your wallet shortly."
    : account?.status === "failed"
      ? "The previous bank account request was not completed. You can try again after checking your profile details."
      : "Request a dedicated bank account for bank-transfer wallet funding.";
  panel.append(message);
  if (!account || account.status === "failed") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "signout";
    button.textContent = "Request bank account";
    button.addEventListener("click", async () => {
      if (!window.confirm("Do you consent to ARFTECH sending your name, email and saved phone number to Paystack to request a dedicated Nigerian bank account?")) return;
      button.disabled = true;
      button.textContent = "Submitting request…";
      showSectionNote("#wallet-note", "Submitting your bank account request…");
      try {
        const result = await customerRequest("/api/customer/wallet", { method: "POST", body: { consent: true } });
        showSectionNote("#wallet-note", result.message || "Your request has been submitted.", "success");
        await loadCustomerWallet();
      } catch (error) {
        showSectionNote("#wallet-note", error.message || "Your bank account request could not be submitted.", "error");
        button.disabled = false;
        button.textContent = "Try again";
      }
    });
    panel.append(button);
  }
}
async function loadCustomerWallet() {
  const balance = document.querySelector("#wallet-balance");
  const status = document.querySelector("#wallet-status");
  const count = document.querySelector("#wallet-transaction-count");
  const list = document.querySelector("#wallet-transactions");
  const walletHero = document.querySelector("#wallet-hero-wallet");
  const balanceCard = balance.closest(".dash-stat");
  if (balanceCard && walletHero && balanceCard.parentElement !== walletHero) walletHero.append(balanceCard);
  const accountPanel = walletAccountPanel();
  if (!accountPanel.childElementCount) {
    const heading = document.createElement("strong");
    heading.textContent = "Your dedicated bank account";
    const placeholder = document.createElement("p");
    placeholder.textContent = "Bank: Not available";
    const accountName = document.createElement("p");
    accountName.textContent = "Account name: Not available";
    const accountNumber = document.createElement("p");
    accountNumber.textContent = "Account number: Not available";
    accountPanel.append(heading, placeholder, accountName, accountNumber);
  }
  try {
    const result = await customerRequest("/api/customer/wallet");
    renderWalletAccount(result.account || null);
    const wallet = result.wallet || {};
    balance.textContent = money(wallet.balance, wallet.currency || "NGN");
    count.textContent = String(wallet.posted_transactions ?? 0);
    status.textContent = "Wallet service connected";
    const balanceCard = balance.closest(".dash-stat");
    const walletHero = document.querySelector("#wallet-hero-wallet");
    if (balanceCard && walletHero && balanceCard.parentElement !== walletHero) walletHero.prepend(balanceCard);
    const legal = document.querySelector("#wallet .account-legal");
    if (legal) legal.textContent = "Wallet funds are credited only after Paystack confirms a bank transfer. ARFTECH cannot manually add funds to your balance.";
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
    status.textContent = "Secure wallet service is temporarily unavailable.";
    if (!accountPanel.querySelector("p")) {
      for (const label of ["Bank: Not available", "Account name: Not available", "Account number: Not available"]) {
        const line = document.createElement("p");
        line.textContent = label;
        accountPanel.append(line);
      }
    }
    showSectionNote("#wallet-note", error.message || "Wallet details could not be loaded.", "error");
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
async function loadCustomerPolicyAcknowledgements() {
  const status = document.querySelector("#policy-consent-status");
  const wrap = document.querySelector("#policy-consent-check-wrap");
  const checkbox = document.querySelector("#policy-consent-check");
  const button = document.querySelector("#policy-consent-submit");
  if (!status || !wrap || !checkbox || !button) return;
  status.textContent = "Checking current published policy versions…";
  wrap.style.display = "none"; button.hidden = true; checkbox.checked = false;
  try {
    const [current, recorded] = await Promise.all([
      fetch(PLATFORM_API_URL + "/api/policies", { cache: "no-store" }).then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Current policies are unavailable.");
        return data;
      }),
      customerRequest("/api/customer/policy-consents"),
    ]);
    const policies = Array.isArray(current.policies) ? current.policies : [];
    const accepted = new Map((recorded.policies || []).map(item => [item.key, item]));
    const outstanding = policies.filter(policy => {
      const prior = accepted.get(policy.key);
      return !prior || prior.version !== policy.version || (policy.requiresRenewedConsent && !prior.accepted);
    });
    if (!policies.length) {
      status.textContent = "No customer policy versions have been published yet. Draft policies are not treated as active.";
      return;
    }
    if (!outstanding.length) {
      status.textContent = "Your acknowledgement is current for all published customer policies.";
      return;
    }
    status.textContent = outstanding.length + " current policy " + (outstanding.length === 1 ? "version needs" : "versions need") + " your acknowledgement.";
    wrap.style.display = "flex"; button.hidden = false;
    button.dataset.policyVersionIds = JSON.stringify(outstanding.map(policy => policy.id));
  } catch (error) {
    status.textContent = "Policy acknowledgement status is temporarily unavailable. " + (error.message || "");
  }
}
document.querySelector("#policy-consent-submit")?.addEventListener("click", async event => {
  const button = event.currentTarget;
  const checkbox = document.querySelector("#policy-consent-check");
  if (!checkbox?.checked) {
    document.querySelector("#policy-consent-status").textContent = "Please confirm that you have reviewed the current policies before continuing.";
    return;
  }
  let policyVersionIds;
  try { policyVersionIds = JSON.parse(button.dataset.policyVersionIds || "[]"); } catch { policyVersionIds = []; }
  if (!policyVersionIds.length) return;
  button.disabled = true;
  try {
    await customerRequest("/api/customer/policy-consents", {
      method: "POST",
      body: { policyVersionIds, source: "profile_reconsent" },
    });
    await loadCustomerPolicyAcknowledgements();
    document.querySelector("#policy-consent-status").textContent = "Your acknowledgement has been recorded for the current policy versions.";
  } catch (error) {
    document.querySelector("#policy-consent-status").textContent = "Your acknowledgement could not be saved. " + (error.message || "Please try again.");
  } finally { button.disabled = false; }
});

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
  const profileTask = Promise.all([loadCustomerProfile(), loadCustomerPolicyAcknowledgements()]);
  const walletTask = loadCustomerWallet();

  try {
    const result = await customerRequest("/api/customer/me");
    if (!result?.customer?.id) throw new Error("Your customer identity could not be verified.");
    setText("#account-status", "Active");
  } catch (error) {
    setText("#account-status", "Unavailable");
    showSectionNote("#profile-note", "Customer identity could not be verified: " + (error?.message || "Please refresh and try again."), "error");
  }

  await Promise.allSettled([orderTask, profileTask, walletTask]);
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


let pendingVerificationEmail = "";
let pendingResetEmail = "";
let pendingRegistrationPolicyVersionIds = [];

document.querySelector("#customer-auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = event.submitter;
  if (!button) return;
  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;
  const name = form.elements.name.value.trim();
  const mode = button.dataset.mode || "signin";
  if (mode === "signup" && !name) {
    showNote("Enter your full name to create an account.", "error");
    return;
  }
  if (mode === "signup") {
    const consent = document.querySelector("#signup-policy-checkbox");
    try {
      const response = await fetch(PLATFORM_API_URL + "/api/policies", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Current customer policies could not be checked.");
      pendingRegistrationPolicyVersionIds = Array.isArray(data.policies) ? data.policies.map(policy => policy.id).filter(id => typeof id === "string") : [];
      if (pendingRegistrationPolicyVersionIds.length && !consent?.checked) {
        showNote("Please read the current customer policies and confirm your agreement before creating an account.", "error");
        return;
      }
    } catch (error) {
      showNote("We could not verify the current customer policies. Please try again before registering.", "error");
      return;
    }
  }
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
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const otp = document.querySelector("#email-verification-code").value.trim();
  if (!pendingVerificationEmail || !/^\d{6,8}$/.test(otp)) {
    showNote("Enter the verification code sent to your email.", "error");
    return;
  }
  button.disabled = true;
  try {
    await authReady;
    const result = await auth.emailOtp.verifyEmail({ email: pendingVerificationEmail, otp });
    if (result?.error) throw result.error;
    form.hidden = true;
    document.querySelector("#customer-auth-form").hidden = false;
    document.querySelector("#account-links").hidden = false;
    pendingVerificationEmail = "";
    showNote("Email verified. Signing you in…", "success");
    await refreshSession();
    if (pendingRegistrationPolicyVersionIds.length) {
      try {
        await customerRequest("/api/customer/policy-consents", {
          method: "POST",
          body: { policyVersionIds: pendingRegistrationPolicyVersionIds, source: "registration" },
        });
        pendingRegistrationPolicyVersionIds = [];
        await loadCustomerPolicyAcknowledgements();
        showNote("Your email is verified and your current policy agreement has been recorded.", "success");
      } catch (error) {
        showNote("Your email is verified, but the policy acknowledgement could not be saved. Please open Policy acknowledgements in your profile to complete it.", "error");
      }
    }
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
    await authReady;
    const result = await auth.emailOtp.sendVerificationOtp({ email: pendingVerificationEmail, type: "email-verification" });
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
  const otp = document.querySelector("#password-reset-code").value.trim();
  const password = document.querySelector("#password-reset-new").value;
  if (!pendingResetEmail || !/^\d{6,8}$/.test(otp) || password.length < 8) {
    showNote("Enter the code and a new password of at least 8 characters.", "error");
    return;
  }
  button.disabled = true;
  try {
    await authReady;
    const result = await auth.emailOtp.resetPassword({ email: pendingResetEmail, otp, password });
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
