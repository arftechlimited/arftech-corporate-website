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
  wallet.innerHTML = '<span class="store-wallet-customer" data-store-wallet-customer hidden></span><span class="store-wallet-balance" data-store-wallet-balance>Wallet: Sign in</span><a class="store-wallet-add" href="account.html#wallet">Add money</a><span class="store-wallet-status" data-store-wallet-status role="status" aria-live="polite"></span>';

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
  let authClient = null;
  let authReady = null;

  function setStatus(message) { statusNode.textContent = message || ""; }
  function naira(value) {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(value) || 0);
  }
  async function getAuth() {
    if (!authReady) {
      authReady = import("https://esm.sh/@neondatabase/auth@latest?bundle").then(({ createAuthClient }) => {
        if (typeof createAuthClient !== "function") throw new Error("Customer sign-in is temporarily unavailable.");
        authClient = createAuthClient(authUrl);
        return authClient;
      });
    }
    return authReady;
  }
  async function getSessionUser() {
    const client = await getAuth();
    const result = await client.getSession();
    return result?.data?.user || result?.data?.session?.user || null;
  }
  async function getToken() {
    const client = await getAuth();
    const token = await client.getJWTToken();
    if (typeof token !== "string" || !token) throw new Error("Sign in to your ARFTECH account to access your wallet.");
    return token;
  }
  async function api(path, options = {}) {
    const token = await getToken();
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
    // The customer API token is the authoritative sign-in check. Do not gate
    // wallet access on getSession() returning a particular SDK response shape.
    let token;
    try {
      token = await getToken();
    } catch (error) {
      customerNode.hidden = true;
      balanceNode.textContent = "Wallet: Sign in";
      wallet.dataset.walletState = "signed-out";
      setStatus(error.message || "Sign in to view your wallet balance.");
      return;
    }

    // Session profile lookup is optional; a profile response must never block
    // the wallet balance request when a valid customer access token exists.
    try {
      const user = await getSessionUser();
      const name = typeof user?.name === "string" ? user.name.trim() : "";
      customerNode.textContent = name;
      customerNode.hidden = !name;
    } catch {
      customerNode.hidden = true;
    }

    try {
      const result = await api("/api/customer/wallet");
      const current = result.wallet || {};
      if (current.balance === undefined || current.balance === null || !Number.isFinite(Number(current.balance))) {
        throw new Error("The wallet service did not return a valid balance.");
      }
      balanceNode.textContent = "Wallet: " + naira(current.balance);
      wallet.dataset.walletState = "ready";
      setStatus("");
    } catch (error) {
      balanceNode.textContent = "Balance unavailable";
      wallet.dataset.walletState = "unavailable";
      setStatus(error.message || "Your wallet balance is temporarily unavailable. Please try again shortly.");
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