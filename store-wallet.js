(() => {
  "use strict";
  const toolbar = document.querySelector(".store-toolbar");
  if (!toolbar || document.querySelector("[data-store-wallet]")) return;

  const apiBase = document.querySelector('meta[name="arftech-platform-api-base"]')?.content?.trim().replace(/\/$/, "");
  const authUrl = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
  if (!apiBase) return;

  const wallet = document.createElement("section");
  wallet.className = "store-wallet-inline";
  wallet.dataset.storeWallet = "true";
  wallet.setAttribute("aria-label", "ARFTECH customer wallet");
  wallet.innerHTML = '<span class="store-wallet-customer" data-store-wallet-customer>Customer</span><span class="store-wallet-balance" data-store-wallet-balance>₦0.00</span><a class="store-wallet-add" href="account.html#wallet" aria-label="Add money to wallet">Add money</a><span class="store-wallet-status" data-store-wallet-status role="status" aria-live="polite"></span>';

  const resultsHeading = toolbar.querySelector(".store-results-heading");
  const resultCount = resultsHeading?.querySelector("#store-result-count");
  const sectionHeading = document.querySelector(".store-section-heading");
  if (resultCount && sectionHeading) {
    resultCount.classList.add("store-product-count-meta");
    sectionHeading.append(resultCount);
  }
  toolbar.insertAdjacentElement("afterend", wallet);

  const dialog = document.createElement("dialog");
  dialog.className = "store-wallet-dialog";
  dialog.setAttribute("aria-labelledby", "store-wallet-title");
  dialog.innerHTML = `
    <form data-store-wallet-form>
      <div class="store-wallet-dialog-head">
        <div><p>ARFTECH / DIGITAL WALLET</p><h2 id="store-wallet-title">Add money to your <span>wallet.</span></h2></div>
        <button type="button" class="store-wallet-close" aria-label="Close">×</button>
      </div>
      <p class="store-wallet-dialog-copy">Funds added here are credited to the same ARFTECH Wallet used by Digital Services.</p>
      <label for="store-wallet-amount">Amount (NGN)</label>
      <input id="store-wallet-amount" name="amount" type="number" min="100" max="1000000" step="0.01" inputmode="decimal" placeholder="e.g. 5000" required>
      <p class="store-wallet-dialog-status" data-store-wallet-dialog-status role="status" aria-live="polite"></p>
      <button class="store-wallet-submit" type="submit">Continue to secure Paystack payment</button>
    </form>`;
  document.body.append(dialog);

  const customerNode = wallet.querySelector("[data-store-wallet-customer]");
  const balanceNode = wallet.querySelector("[data-store-wallet-balance]");
  const statusNode = wallet.querySelector("[data-store-wallet-status]");
  const form = dialog.querySelector("[data-store-wallet-form]");
  const amountInput = form.elements.amount;
  const dialogStatus = dialog.querySelector("[data-store-wallet-dialog-status]");
  const submit = form.querySelector("button[type=submit]");
  let auth = null;
  let authClient = null;
  let authReady = null;

  function setStatus(message) { statusNode.textContent = message || ""; }
  function naira(value) {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(value) || 0);
  }
  async function withCustomerTimeout(promise, milliseconds, message) {
    let timer;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  async function ensureAuthReady() {
    if (!authReady) {
      authReady = withCustomerTimeout(
        import("https://esm.sh/@neondatabase/auth@latest?bundle"),
        10000,
        "The secure sign-in service is taking too long to load."
      ).then(({ createInternalNeonAuth }) => {
        if (typeof createInternalNeonAuth !== "function") throw new Error("Customer sign-in is temporarily unavailable.");
        auth = createInternalNeonAuth(authUrl);
        authClient = auth.adapter;
        if (typeof auth.getJWTToken !== "function") throw new Error("Customer wallet authentication is unavailable.");
        return authClient;
      }).catch(error => {
        authReady = null;
        auth = null;
        authClient = null;
        throw error;
      });
    }
    return authReady;
  }
  async function getSessionUser() {
    const client = await ensureAuthReady();
    const result = await withCustomerTimeout(
      client.getSession(),
      10000,
      "Customer profile lookup timed out."
    );
    return result?.data?.user || result?.data?.session?.user || null;
  }
  async function getToken() {
    await ensureAuthReady();
    const token = await withCustomerTimeout(
      auth.getJWTToken(),
      12000,
      "Your secure customer session took too long to respond."
    );
    if (typeof token !== "string" || !token) throw new Error("Sign in to your ARFTECH account to access your wallet.");
    return token;
  }
  async function api(path, options = {}) {
    const token = options.token || await getToken();
    const response = await fetch(apiBase + path, {
      method: options.method || "GET",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {})
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      cache: "no-store"
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || result.error || "Wallet service is temporarily unavailable.");
    return result;
  }
  async function refreshBalance() {
    // Request the authoritative wallet balance immediately; profile lookup is optional
    // and must never delay or prevent the balance request.
    customerNode.textContent = "";
    customerNode.hidden = true;
    balanceNode.textContent = "Checking…";
    wallet.dataset.walletState = "loading";
    setStatus("");

    getSessionUser().then((user) => {
      const name = typeof user?.name === "string" ? user.name.trim() : "";
      if (name) { customerNode.textContent = name; customerNode.hidden = false; }
    }).catch(() => {
      // The wallet balance does not depend on the optional profile lookup.
    });

    try {
      const token = await getToken();
      const result = await api("/api/customer/wallet", { token });
      const current = result.wallet || {};
      // The customer wallet API exposes balance_kobo (minor units); checkout uses
      // the same field. Keep legacy balance (NGN) support for older responses.
      const balance = current.balance_kobo !== undefined && current.balance_kobo !== null
        ? Number(current.balance_kobo) / 100
        : Number(current.balance);
      if (!Number.isFinite(balance) || balance < 0) {
        throw new Error("Invalid wallet balance");
      }
      balanceNode.textContent = naira(balance);
      wallet.dataset.walletState = "ready";
    } catch (error) {
      // Never present a fabricated zero balance as the customer's available funds.
      const message = error?.message || "";
      if (/sign in|session|token|auth/i.test(message)) {
        balanceNode.textContent = "Sign in";
        wallet.dataset.walletState = "guest";
      } else {
        balanceNode.textContent = "Balance unavailable";
        wallet.dataset.walletState = "unavailable";
      }
    }
  }

  wallet.querySelector(".store-wallet-add").addEventListener("click", async (event) => {
    event.preventDefault();
    try {
      await getToken();
      dialogStatus.textContent = "";
      amountInput.value = "";
      if (!dialog.open) dialog.showModal();
      amountInput.focus();
    } catch {
      window.location.assign("account.html#wallet");
    }
  });
  dialog.querySelector(".store-wallet-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const amount = Number(amountInput.value);
    if (!Number.isFinite(amount) || amount < 100 || amount > 1000000 || Math.round(amount * 100) !== amount * 100) {
      dialogStatus.textContent = "Enter an amount from ₦100 to ₦1,000,000, with no more than two decimal places.";
      return;
    }
    submit.disabled = true;
    dialogStatus.textContent = "Preparing your secure Paystack checkout…";
    try {
      const result = await api("/api/customer/wallet/fund", { method: "POST", body: { amount } });
      const url = result.funding?.authorization_url;
      if (!url || !/^https:\/\/checkout\.paystack\.com\//i.test(url)) {
        throw new Error("A secure Paystack checkout link was not returned. Please contact support before trying again.");
      }
      window.location.assign(url);
    } catch (error) {
      dialogStatus.textContent = error.message || "Wallet funding could not be started.";
      submit.disabled = false;
    }
  });

  refreshBalance();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshBalance();
  });
})();