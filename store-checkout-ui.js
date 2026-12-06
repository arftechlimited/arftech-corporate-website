(() => {
  "use strict";
  const productRoot = document.querySelector("#store-products");
  if (!productRoot) return;

  const apiBase = document.querySelector('meta[name="arftech-platform-api-base"]')?.content || "https://api.arftech.com.ng";
  const sessionPrefix = "arftech-guest-checkout-v1:";
  const memorySessions = new Map();
  let selectedProduct = null;

  const dialog = document.createElement("dialog");
  dialog.className = "store-checkout-dialog";
  dialog.setAttribute("aria-labelledby", "store-checkout-title");
  dialog.innerHTML = `
    <div class="store-checkout-head">
      <div>
        <div class="store-checkout-kicker">ARFTECH / UNIQUE STORE</div>
        <h2 id="store-checkout-title">Choose how to <span style="color:#00a651">checkout.</span></h2>
        <p>Buy without creating an ARFTECH account. We will confirm delivery charges before payment.</p>
      </div>
      <button class="store-checkout-close" type="button" aria-label="Close checkout options">×</button>
    </div>
    <div class="store-checkout-product" data-checkout-product></div>
    <div data-checkout-choices>
      <button class="store-checkout-choice" type="button" data-guest-checkout>
        <span><strong>Continue as guest · Paystack</strong><small>No account needed. Prepare your order first; delivery charges must be confirmed before payment.</small></span><b>↗</b>
      </button>
      <button class="store-checkout-choice" type="button" data-wallet-checkout>
        <span><strong>Pay with ARFTECH Wallet</strong><small>Sign in to your customer account to use your wallet balance</small></span><b>↗</b>
      </button>
    </div>
    <form class="store-checkout-form" data-guest-form hidden novalidate>
      <div class="store-checkout-form-heading">Delivery and contact details</div>
      <p class="store-checkout-form-intro">Enter the details needed to prepare your order. The delivery fee and final total will be confirmed separately.</p>
      <label for="guest-checkout-name">Full name</label>
      <input id="guest-checkout-name" name="fullName" autocomplete="name" maxlength="120" required>
      <div class="store-checkout-form-grid">
        <div><label for="guest-checkout-phone">Phone number</label><input id="guest-checkout-phone" name="phone" type="tel" autocomplete="tel" maxlength="24" required></div>
        <div><label for="guest-checkout-email">Email address</label><input id="guest-checkout-email" name="email" type="email" autocomplete="email" maxlength="254" required></div>
      </div>
      <label for="guest-checkout-address">Delivery address</label>
      <input id="guest-checkout-address" name="address" autocomplete="street-address" maxlength="220" required>
      <div class="store-checkout-form-grid">
        <div><label for="guest-checkout-city">City / town</label><input id="guest-checkout-city" name="city" maxlength="100" required></div>
        <div><label for="guest-checkout-state">State / FCT</label>
          <select id="guest-checkout-state" name="state" required>
            <option value="">Select state</option>
            <option>Abia</option><option>Adamawa</option><option>Akwa Ibom</option><option>Anambra</option>
            <option>Bauchi</option><option>Bayelsa</option><option>Benue</option><option>Borno</option>
            <option>Cross River</option><option>Delta</option><option>Ebonyi</option><option>Edo</option>
            <option>Ekiti</option><option>Enugu</option><option>FCT</option><option>Gombe</option>
            <option>Imo</option><option>Jigawa</option><option>Kaduna</option><option>Kano</option>
            <option>Katsina</option><option>Kebbi</option><option>Kogi</option><option>Kwara</option>
            <option>Lagos</option><option>Nasarawa</option><option>Niger</option><option>Ogun</option>
            <option>Ondo</option><option>Osun</option><option>Oyo</option><option>Plateau</option>
            <option>Rivers</option><option>Sokoto</option><option>Taraba</option><option>Yobe</option>
            <option>Zamfara</option>
          </select>
        </div>
      </div>
      <label for="guest-checkout-note">Delivery note <span>(optional)</span></label>
      <textarea id="guest-checkout-note" name="deliveryNote" rows="2" maxlength="220"></textarea>
      <button class="store-checkout-submit" type="submit">Prepare order <span>↗</span></button>
      <p class="store-checkout-no-payment">No payment will be taken now. We will confirm delivery charges and your final total first.</p>
    </form>
    <section class="store-checkout-quote-panel" data-quote-panel hidden>
      <div class="store-checkout-form-heading">Your order and delivery quote</div>
      <p class="store-checkout-form-intro" data-quote-message></p>
      <div class="store-checkout-quote-details" data-quote-details></div>
      <button class="store-checkout-submit" type="button" data-refresh-quote>Refresh order status</button>
      <button class="store-checkout-submit" type="button" data-accept-quote hidden>Accept delivery quote</button>
      <button class="store-checkout-submit" type="button" data-paystack hidden>Continue to secure Paystack payment</button>
    </section>
    <p class="store-checkout-status" role="status" aria-live="polite"></p>
  `;
  document.body.append(dialog);

  const status = dialog.querySelector(".store-checkout-status");
  const guestForm = dialog.querySelector("[data-guest-form]");
  const submitButton = guestForm.querySelector(".store-checkout-submit");
  const quotePanel = dialog.querySelector("[data-quote-panel]");
  const quoteMessage = dialog.querySelector("[data-quote-message]");
  const quoteDetails = dialog.querySelector("[data-quote-details]");
  const refreshQuoteButton = dialog.querySelector("[data-refresh-quote]");
  const acceptQuoteButton = dialog.querySelector("[data-accept-quote]");
  const paystackButton = dialog.querySelector("[data-paystack]");
  const close = () => dialog.close();
  dialog.querySelector(".store-checkout-close").addEventListener("click", close);
  dialog.addEventListener("click", event => { if (event.target === dialog) close(); });

  function secureRandomBytes(size) {
    if (!window.crypto?.getRandomValues) throw new Error("secure_random_unavailable");
    const bytes = new Uint8Array(size);
    window.crypto.getRandomValues(bytes);
    return bytes;
  }

  function createGuestSession(productId) {
    const tokenBytes = secureRandomBytes(32);
    const binary = Array.from(tokenBytes, byte => String.fromCharCode(byte)).join("");
    const token = btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    const key = Array.from(secureRandomBytes(24), byte => byte.toString(16).padStart(2, "0")).join("");
    return { productId, token, idempotencyKey: key, completed: false };
  }

  function getGuestSession(productId) {
    const storageKey = sessionPrefix + productId;
    let current = memorySessions.get(storageKey) || null;
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (stored) current = JSON.parse(stored);
    } catch {}
    if (!current || current.productId !== productId || current.completed ||
        !/^[A-Za-z0-9_-]{43}$/.test(current.token || "") ||
        !/^[a-f0-9]{48}$/.test(current.idempotencyKey || "")) {
      current = createGuestSession(productId);
    }
    saveGuestSession(productId, current);
    return current;
  }

  function saveGuestSession(productId, session) {
    const storageKey = sessionPrefix + productId;
    const serialized = JSON.stringify(session);
    try {
      sessionStorage.setItem(storageKey, serialized);
      if (sessionStorage.getItem(storageKey) !== serialized) throw new Error("session_storage_unavailable");
    } catch { throw new Error("secure_session_storage_unavailable"); }
    memorySessions.set(storageKey, session);
  }

  function findGuestSessionByOrder(orderId) {
    try {
      for (let index = 0; index < sessionStorage.length; index += 1) {
        const key = sessionStorage.key(index);
        if (!key || !key.startsWith(sessionPrefix)) continue;
        const session = JSON.parse(sessionStorage.getItem(key) || "null");
        if (session?.orderId === orderId && /^[A-Za-z0-9_-]{43}$/.test(session.token || "")) return session;
      }
    } catch {}
    return null;
  }

  async function guestApi(path, session, options = {}) {
    const response = await fetch(apiBase.replace(/\/$/, "") + path, {
      ...options,
      headers: {
        ...(options.headers || {}),
        "content-type": "application/json",
        "x-guest-order-access": session.token,
      },
      credentials: "omit",
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok && response.status !== 202) {
      const error = new Error(data.message || data.error || "The order service is temporarily unavailable.");
      error.statusCode = response.status;
      throw error;
    }
    return { data, status: response.status };
  }

  function renderGuestOrder(order, session) {
    session.orderId = order.id;
    session.orderNumber = order.order_number;
    saveGuestSession(session.productId, session);
    const quoteStatus = String(order.delivery_quote_status || "required");
    const paymentStatus = String(order.payment_status || "pending");
    const stockStatus = String(order.stock_commit_status || "not_committed");
    const checkoutExpired = order.checkout_expires_at && new Date(order.checkout_expires_at).getTime() <= Date.now();
    const quoteExpired = order.delivery_quote_expires_at && new Date(order.delivery_quote_expires_at).getTime() <= Date.now();
    quoteDetails.replaceChildren();
    const addLine = (label, value) => {
      const line = document.createElement("div");
      line.className = "store-checkout-quote-line";
      const strong = document.createElement("strong");
      strong.textContent = label;
      const span = document.createElement("span");
      span.textContent = value;
      line.append(strong, span);
      quoteDetails.append(line);
    };
    const formatKobo = value => (Number(value || 0) / 100).toLocaleString("en-NG", { style: "currency", currency: "NGN" });
    addLine("Order", String(order.order_number || ""));
    addLine("Product subtotal", formatKobo(order.subtotal_kobo));
    if (checkoutExpired && paymentStatus !== "paid") {
      quoteMessage.textContent = "This checkout has expired. Close this window and reopen the product to start a fresh checkout.";
      acceptQuoteButton.hidden = true;
      paystackButton.hidden = true;
      session.completed = true;
      saveGuestSession(session.productId, session);
    } else if (quoteStatus === "required") {
      quoteMessage.textContent = "Your order is prepared. ARFTECH is confirming the delivery fee. Refresh this panel to check for the quotation. No payment is due yet.";
      acceptQuoteButton.hidden = true;
      paystackButton.hidden = true;
    } else {
      addLine("Delivery provider", String(order.delivery_quote_provider || "—"));
      addLine("Delivery service", String(order.delivery_quote_service || "—"));
      addLine("Estimated delivery", order.delivery_quote_eta_verified === true && order.delivery_quote_eta ? String(order.delivery_quote_eta) : "To be confirmed");
      addLine("Delivery fee", formatKobo(order.delivery_quote_amount_kobo));
      if (quoteStatus === "quoted") {
        quoteMessage.textContent = quoteExpired ? "This delivery quotation has expired. Close this window and reopen the product to request a fresh quotation." : "Review the delivery service, estimated time and fee. Accept only if you agree with the quotation.";
        acceptQuoteButton.hidden = Boolean(quoteExpired);
        paystackButton.hidden = true;
      } else if (quoteStatus === "accepted") {
        addLine("Final total", formatKobo(order.grand_total_kobo));
        if (paymentStatus === "paid" && stockStatus === "committed") {
          quoteMessage.textContent = "Payment verified and stock committed. Your order is confirmed.";
          acceptQuoteButton.hidden = true;
          paystackButton.hidden = true;
          session.completed = true;
          saveGuestSession(session.productId, session);
        } else if (paymentStatus === "paid" || stockStatus === "reconciliation_required") {
          quoteMessage.textContent = "Payment has been received. ARFTECH is confirming stock commitment. Do not make another payment.";
          acceptQuoteButton.hidden = true;
          paystackButton.hidden = true;
        } else {
          quoteMessage.textContent = "You accepted the delivery quotation. Your final total is shown above. Continue to Paystack when ready.";
          acceptQuoteButton.hidden = true;
          paystackButton.hidden = false;
        }
      }
    }
    quotePanel.hidden = false;
    guestForm.hidden = true;
    dialog.querySelector("[data-checkout-choices]").hidden = true;
    submitButton.disabled = true;
    submitButton.textContent = "Order prepared";
  }

  async function refreshGuestOrder(session) {
    if (!session?.orderId) return;
    refreshQuoteButton.disabled = true;
    refreshQuoteButton.textContent = "Checking…";
    try {
      const result = await guestApi("/api/store/guest-orders/" + encodeURIComponent(session.orderId), session);
      renderGuestOrder(result.data.order, session);
      showMessage("");
    } catch (error) {
      showMessage(error.message);
    } finally {
      refreshQuoteButton.disabled = false;
      refreshQuoteButton.textContent = "Refresh order status";
    }
  }

  function showMessage(message) {
    status.textContent = message;
  }

  productRoot.addEventListener("click", event => {
    const button = event.target.closest(".store-pay-button");
    if (!button) return;
    event.preventDefault();
    const card = button.closest(".store-product-card");
    selectedProduct = {
      id: button.dataset.checkoutId || "",
      name: card?.querySelector("h3")?.textContent?.trim() || button.dataset.checkoutName || "Selected product",
    };
    dialog.querySelector("[data-checkout-product]").textContent = selectedProduct.name;
    guestForm.hidden = true;
    quotePanel.hidden = true;
    guestForm.reset();
    submitButton.disabled = false;
    submitButton.textContent = "Prepare order ↗";
    showMessage("");
    dialog.showModal();
    try {
      const session = getGuestSession(selectedProduct.id);
      if (session.orderId) {
        renderGuestOrder({
          id: session.orderId,
          order_number: session.orderNumber,
          delivery_quote_status: "required",
        }, session);
        refreshGuestOrder(session);
      } else {
        dialog.querySelector("[data-checkout-choices]").hidden = false;
      }
    } catch {
      dialog.querySelector("[data-checkout-choices]").hidden = false;
      showMessage("Secure guest checkout could not be restored in this browser. Please begin a fresh checkout.");
    }
  });

  dialog.querySelector("[data-guest-checkout]").addEventListener("click", () => {
    if (!selectedProduct?.id) {
      showMessage("This product is missing its catalogue reference. Please refresh the Store and try again.");
      return;
    }
    dialog.querySelector("[data-checkout-choices]").hidden = true;
    guestForm.hidden = false;
    showMessage("Complete your contact and delivery details to prepare the order.");
    dialog.querySelector("#guest-checkout-name").focus();
  });

  dialog.querySelector("[data-wallet-checkout]").addEventListener("click", () => {
    window.location.href = "account.html";
  });

  refreshQuoteButton.addEventListener("click", () => {
    if (!selectedProduct?.id) return;
    try { refreshGuestOrder(getGuestSession(selectedProduct.id)); }
    catch { showMessage("Your secure guest session is unavailable in this browser. Reopen the product to begin again."); }
  });

  acceptQuoteButton.addEventListener("click", async () => {
    if (!selectedProduct?.id) return;
    let session;
    try { session = getGuestSession(selectedProduct.id); }
    catch { showMessage("Your secure guest session is unavailable."); return; }
    acceptQuoteButton.disabled = true;
    acceptQuoteButton.textContent = "Accepting quotation…";
    try {
      const result = await guestApi("/api/store/guest-orders/" + encodeURIComponent(session.orderId), session, {
        method: "POST", body: JSON.stringify({ accept: true }),
      });
      renderGuestOrder(result.data.order, session);
      showMessage("Delivery quotation accepted. Review the final total before proceeding to payment.");
    } catch (error) { showMessage(error.message); }
    finally { acceptQuoteButton.disabled = false; acceptQuoteButton.textContent = "Accept delivery quote"; }
  });

  paystackButton.addEventListener("click", async () => {
    if (!selectedProduct?.id) return;
    let session;
    try { session = getGuestSession(selectedProduct.id); }
    catch { showMessage("Your secure guest session is unavailable."); return; }
    const verifyOnly = session.paymentSetupUnknown === true;
    paystackButton.disabled = true;
    paystackButton.textContent = verifyOnly ? "Checking Paystack status…" : "Preparing secure payment…";
    try {
      const action = verifyOnly ? "verify" : "initialize";
      const result = await guestApi("/api/store/guest-orders/" + encodeURIComponent(session.orderId) + "/paystack/" + action, session, {
        method: "POST", body: JSON.stringify({}),
      });
      if (verifyOnly && result.data.payment === "failed") {
        session.paymentSetupUnknown = false;
        saveGuestSession(selectedProduct.id, session);
        showMessage("Paystack confirmed that this payment did not complete. You may safely try again.");
        paystackButton.disabled = false;
        paystackButton.textContent = "Retry Paystack payment";
        return;
      }
      if (result.data.payment === "committed" || result.data.payment === "already_committed") {
        await refreshGuestOrder(session);
        return;
      }
      const payment = result.data.payment || {};
      if (payment.authorization_url) {
        session.paymentSetupUnknown = false;
        saveGuestSession(selectedProduct.id, session);
        window.location.assign(payment.authorization_url);
        return;
      }
      session.paymentSetupUnknown = true;
      saveGuestSession(selectedProduct.id, session);
      showMessage(payment.message || result.data.message || "Paystack is confirming your payment session. Do not start another payment.");
      paystackButton.disabled = false;
      paystackButton.textContent = "Check payment status";
    } catch (error) {
      showMessage(error.message);
      paystackButton.disabled = false;
      paystackButton.textContent = verifyOnly ? "Check payment status" : "Retry secure payment setup";
    }
  });

  guestForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!selectedProduct?.id || submitButton.disabled) return;
    if (!guestForm.reportValidity()) return;

    let session;
    try {
      session = getGuestSession(selectedProduct.id);
    } catch {
      showMessage("Secure checkout could not start in this browser. Please use an up-to-date browser over HTTPS.");
      return;
    }

    const form = new FormData(guestForm);
    const payload = {
      paymentMethod: "paystack",
      idempotencyKey: session.idempotencyKey,
      items: [{ productId: selectedProduct.id, quantity: 1 }],
      customer: {
        fullName: String(form.get("fullName") || "").trim(),
        phone: String(form.get("phone") || "").trim(),
        email: String(form.get("email") || "").trim(),
      },
      fulfilment: {
        method: "delivery",
        address: String(form.get("address") || "").trim(),
        city: String(form.get("city") || "").trim(),
        state: String(form.get("state") || "").trim(),
        deliveryNote: String(form.get("deliveryNote") || "").trim() || null,
      },
    };

    submitButton.disabled = true;
    submitButton.textContent = "Preparing order…";
    showMessage("Checking verified stock and preparing your order. No payment is being taken.");

    try {
      const response = await fetch(apiBase.replace(/\/$/, "") + "/api/store/guest-checkout", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-guest-order-access": session.token,
        },
        body: JSON.stringify(payload),
        credentials: "omit",
        cache: "no-store",
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 202 && result.error === "checkout_requires_reconciliation") {
        showMessage(result.message || "We are confirming stock availability. Retry this same checkout; do not start a new order.");
        submitButton.disabled = false;
        submitButton.textContent = "Retry order preparation";
        return;
      }
      if (response.status === 409 && result.error === "idempotency_key_reused_with_different_request") {
        session.completed = true;
        saveGuestSession(selectedProduct.id, session);
        showMessage("This checkout attempt is tied to the details first submitted. Close and reopen the product to begin a fresh attempt; any pending stock hold will expire automatically.");
        submitButton.disabled = true;
        submitButton.textContent = "Start a fresh checkout";
        return;
      }
      if (response.status === 410) {
        session.completed = true;
        saveGuestSession(selectedProduct.id, session);
        showMessage(result.message || "This checkout expired. Close and reopen the product to start again.");
        submitButton.disabled = true;
        submitButton.textContent = "Checkout expired";
        return;
      }
      if (!response.ok) {
        showMessage(result.message || "We could not prepare the order. Your payment has not been taken. Please try again.");
        submitButton.disabled = false;
        submitButton.textContent = "Retry order preparation";
        return;
      }

      const order = result.order || {};
      const subtotal = Number(order.subtotal_kobo || 0) / 100;
      const formattedSubtotal = subtotal.toLocaleString("en-NG", { style: "currency", currency: "NGN" });
      session.orderId = order.id;
      session.orderNumber = order.order_number;
      session.productName = selectedProduct.name;
      saveGuestSession(selectedProduct.id, session);
      renderGuestOrder({
        ...order,
        delivery_quote_status: order.delivery_quote?.status || "required",
      }, session);
      showMessage("Order " + String(order.order_number || "") + " prepared. Product subtotal: " +
        formattedSubtotal + ". Delivery charges and the final total still need confirmation. No payment was taken.");
    } catch {
      showMessage("The connection was interrupted. Retry this same checkout; your secure order key is retained in this browser. No payment was taken by this screen.");
      submitButton.disabled = false;
      submitButton.textContent = "Retry order preparation";
    }
  });

  const returnedOrderId = new URLSearchParams(window.location.search).get("store_order");
  if (returnedOrderId) {
    const session = findGuestSessionByOrder(returnedOrderId);
    if (session) {
      selectedProduct = { id: session.productId, name: session.productName || "Your Store order" };
      dialog.querySelector("[data-checkout-product]").textContent = selectedProduct.name;
      dialog.showModal();
      quotePanel.hidden = false;
      guestForm.hidden = true;
      dialog.querySelector("[data-checkout-choices]").hidden = true;
      guestApi("/api/store/guest-orders/" + encodeURIComponent(returnedOrderId) + "/paystack/verify", session, {
        method: "POST", body: JSON.stringify({}),
      }).then(result => {
        quoteMessage.textContent = result.data.message || "Payment verification is in progress.";
        return refreshGuestOrder(session);
      }).catch(error => showMessage(error.message));
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("store_order");
      window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
  }
})();
