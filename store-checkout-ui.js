(() => {
  "use strict";
  const productRoot = document.querySelector("#store-products");
  if (!productRoot) return;

  const apiBase = document.querySelector('meta[name="arftech-platform-api-base"]')?.content?.trim().replace(/\/$/, "");
  const dialog = document.createElement("dialog");
  dialog.className = "store-checkout-dialog";
  dialog.setAttribute("aria-labelledby", "store-checkout-title");
  dialog.innerHTML = `
    <div class="store-checkout-head">
      <div>
        <div class="store-checkout-kicker">ARFTECH / UNIQUE STORE</div>
        <h2 id="store-checkout-title">Choose how to <span>checkout.</span></h2>
        <p>Review your order and delivery details before choosing how to pay.</p>
      </div>
      <button class="store-checkout-close" type="button" aria-label="Close checkout">×</button>
    </div>
    <div class="store-checkout-product" data-checkout-product></div>
    <section data-checkout-choice-panel>
      <button class="store-checkout-choice" type="button" data-guest-checkout>
        <span><strong>Continue as guest · Paystack</strong><small>Buy without creating or signing in to an ARFTECH account</small></span><b>↗</b>
      </button>
      <button class="store-checkout-choice" type="button" data-wallet-checkout>
        <span><strong>Pay with ARFTECH Wallet</strong><small>Sign in to your customer account to use your wallet balance</small></span><b>↗</b>
      </button>
    </section>
    <section class="store-checkout-form-panel" data-checkout-form-panel hidden>
      <h3 data-form-title>Delivery and contact details</h3>
      <p class="store-checkout-help">Enter where the order should be delivered. ARFTECH will confirm the delivery charge before payment.</p>
      <form data-guest-form>
        <label>Full name<input name="fullName" autocomplete="name" required maxlength="120"></label>
        <div class="store-checkout-form-row">
          <label>Phone number<input name="phone" type="tel" autocomplete="tel" required maxlength="24"></label>
          <label>Email address<input name="email" type="email" autocomplete="email" required maxlength="254"></label>
        </div>
        <label>Street address<input name="address" autocomplete="street-address" required maxlength="220"></label>
        <div class="store-checkout-form-row">
          <label>City / town<input name="city" autocomplete="address-level2" required maxlength="100"></label>
          <label>State
            <select name="state" autocomplete="address-level1" required>
              <option value="">Choose state</option>
              <option>Abia</option><option>Adamawa</option><option>Akwa Ibom</option><option>Anambra</option>
              <option>Bauchi</option><option>Bayelsa</option><option>Benue</option><option>Borno</option>
              <option>Cross River</option><option>Delta</option><option>Ebonyi</option><option>Edo</option>
              <option>Ekiti</option><option>Enugu</option><option>FCT</option><option>Gombe</option>
              <option>Imo</option><option>Jigawa</option><option>Kaduna</option><option>Kano</option>
              <option>Katsina</option><option>Kebbi</option><option>Kogi</option><option>Kwara</option>
              <option>Lagos</option><option>Nasarawa</option><option>Niger</option><option>Ogun</option>
              <option>Ondo</option><option>Osun</option><option>Oyo</option><option>Plateau</option>
              <option>Rivers</option><option>Sokoto</option><option>Taraba</option><option>Yobe</option><option>Zamfara</option>
            </select>
          </label>
        </div>
        <label>Postcode <span>(optional)</span><input name="postcode" autocomplete="postal-code" maxlength="16"></label>
        <label>Delivery instructions <span>(optional)</span><textarea name="deliveryNote" rows="2" maxlength="220"></textarea></label>
        <button class="store-checkout-primary" type="submit">Prepare order <b>↗</b></button>
      </form>
    </section>
    <section class="store-checkout-quote" data-quote-panel hidden>
      <h3>Delivery and order total</h3>
      <div class="store-checkout-totals" data-order-totals></div>
      <p class="store-checkout-help" data-quote-status>Waiting for ARFTECH to confirm the delivery charge. No payment has been initiated.</p>
      <button class="store-checkout-primary" type="button" data-accept-quote hidden>Accept delivery charge and continue to Paystack <b>↗</b></button>
    </section>
    <section class="store-checkout-wallet-panel" data-wallet-panel hidden>
      <h3>ARFTECH Wallet checkout</h3>
      <p>Wallet checkout requires a signed-in customer account. Your selected product is <strong data-wallet-product></strong>.</p>
      <p class="store-checkout-help">The secure Wallet order-confirmation service is not yet enabled. No wallet balance will be charged from this screen.</p>
      <a class="store-checkout-primary" href="account.html">Sign in to ARFTECH customer account ↗</a>
    </section>
    <p class="store-checkout-status" role="status" aria-live="polite"></p>
  `;
  document.body.append(dialog);

  const state = { product: null, orderId: null, accessToken: null, pollTimer: null };
  const $ = (selector) => dialog.querySelector(selector);
  const money = (kobo) => "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const status = (message) => { $(".store-checkout-status").textContent = message || ""; };
  const escapeHTML = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  const stopPolling = () => { if (state.pollTimer) clearTimeout(state.pollTimer); state.pollTimer = null; };
  const showPanel = (name) => {
    $("[data-checkout-choice-panel]").hidden = name !== "choices";
    $("[data-checkout-form-panel]").hidden = name !== "form";
    $("[data-quote-panel]").hidden = name !== "quote";
    $("[data-wallet-panel]").hidden = name !== "wallet";
  };
  const randomToken = () => {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    let binary = "";
    bytes.forEach(byte => binary += String.fromCharCode(byte));
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  };
  const request = async (path, options = {}) => {
    if (!apiBase) throw new Error("The ARFTECH payment service address is not configured.");
    const response = await fetch(apiBase + path, {
      ...options,
      headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...(state.accessToken ? { "X-Guest-Order-Access": state.accessToken } : {}), ...(options.headers || {}) },
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || "Checkout service is temporarily unavailable (HTTP " + response.status + ").");
    return data;
  };

  const close = () => { stopPolling(); dialog.close(); };
  $(".store-checkout-close").addEventListener("click", close);
  dialog.addEventListener("click", event => { if (event.target === dialog) close(); });

  productRoot.addEventListener("click", event => {
    const button = event.target.closest(".store-pay-button");
    if (!button || button.disabled) return;
    event.preventDefault();
    const card = button.closest(".store-product-card");
    state.product = {
      id: button.dataset.checkoutId,
      name: button.dataset.checkoutName || card?.querySelector("h3")?.textContent?.trim() || "Selected product",
      price: Number(button.dataset.checkoutPrice || 0),
      stock: Number(button.dataset.checkoutStock || 0)
    };
    state.orderId = null;
    state.accessToken = null;
    stopPolling();
    $("[data-checkout-product]").textContent = state.product.name + " · " + "₦" + state.product.price.toLocaleString("en-NG");
    $("[data-wallet-product]").textContent = state.product.name;
    $(".store-checkout-status").textContent = "";
    showPanel("choices");
    dialog.showModal();
  });

  $("[data-guest-checkout]").addEventListener("click", () => {
    showPanel("form");
    $("[data-form-title]").textContent = "Guest delivery details";
    status("Complete your contact and delivery details. Payment will not start until you accept the confirmed delivery total.");
  });

  $("[data-wallet-checkout]").addEventListener("click", () => {
    stopPolling();
    showPanel("wallet");
    status("Wallet checkout is kept separate from guest Paystack.");
  });

  $("[data-guest-form]").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    if (!state.product?.id || !/^[0-9a-f-]{36}$/i.test(state.product.id)) {
      status("This product cannot be checked out because its catalogue reference is invalid.");
      return;
    }
    const fields = new FormData(form);
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    submit.textContent = "Preparing secure order…";
    status("");
    try {
      state.accessToken = randomToken();
      const idempotencyKey = crypto.randomUUID();
      const payload = {
        paymentMethod: "paystack",
        idempotencyKey,
        items: [{ productId: state.product.id, quantity: 1 }],
        customer: {
          fullName: String(fields.get("fullName")).trim(),
          phone: String(fields.get("phone")).trim(),
          email: String(fields.get("email")).trim()
        },
        fulfilment: {
          method: "delivery",
          address: String(fields.get("address")).trim(),
          city: String(fields.get("city")).trim(),
          state: String(fields.get("state")).trim(),
          postcode: String(fields.get("postcode") || "").trim(),
          deliveryNote: String(fields.get("deliveryNote") || "").trim()
        }
      };
      const result = await request("/api/store/guest-checkout", {
        method: "POST",
        headers: { "X-Guest-Order-Access": state.accessToken },
        body: JSON.stringify(payload)
      });
      state.orderId = result.order.id;
      sessionStorage.setItem("arftech-guest-order-" + state.orderId, state.accessToken);
      showPanel("quote");
      const subtotal = Number(result.order.subtotal_kobo || 0);
      $("[data-order-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div><div><span>Delivery</span><strong>Awaiting quote</strong></div><div class='total'><span>Final total</span><strong>Pending delivery quote</strong></div>";
      status("Order " + result.order.order_number + " has been prepared. Waiting for the ARFTECH team to confirm delivery.");
      pollOrderQuote();
    } catch (error) {
      status(error.message || "We could not prepare this order. No payment was taken.");
      submit.disabled = false;
      submit.textContent = "Prepare order ↗";
    }
  });

  async function pollOrderQuote() {
    if (!state.orderId || !state.accessToken) return;
    try {
      const result = await request("/api/store/guest-orders/" + encodeURIComponent(state.orderId));
      const order = result.order || {};
      const subtotal = Number(order.subtotal_kobo || 0);
      const quote = { status: order.delivery_quote_status, amount_kobo: order.delivery_quote_amount_kobo, provider: order.delivery_quote_provider };
      if (quote.status === "quoted" && Number(quote.amount_kobo) > 0) {
        $("[data-order-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div><div><span>Delivery · " + escapeHTML(quote.provider || "ARFTECH delivery") + "</span><strong>" + money(quote.amount_kobo) + "</strong></div><div class='total'><span>Final total</span><strong>" + money(subtotal + Number(quote.amount_kobo)) + "</strong></div>";
        $("[data-quote-status]").textContent = "Delivery charge confirmed. Review the final total and accept before continuing.";
        $("[data-accept-quote]").hidden = false;
        status("Your delivery quote is ready for review.");
        return;
      }
      if (quote.status === "accepted" && Number(order.grand_total_kobo) > 0) {
        $("[data-order-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div><div><span>Delivery</span><strong>" + money(order.delivery_total_kobo) + "</strong></div><div class='total'><span>Final total</span><strong>" + money(order.grand_total_kobo) + "</strong></div>";
        $("[data-quote-status]").textContent = "Delivery charge accepted.";
        $("[data-accept-quote]").hidden = false;
        return;
      }
      $("[data-quote-status]").textContent = "Waiting for ARFTECH to confirm the delivery charge. No payment has been initiated.";
      state.pollTimer = setTimeout(pollOrderQuote, 7000);
    } catch (error) {
      status(error.message || "We could not refresh the delivery quote.");
      state.pollTimer = setTimeout(pollOrderQuote, 12000);
    }
  }

  $("[data-accept-quote]").addEventListener("click", async () => {
    const button = $("[data-accept-quote]");
    button.disabled = true;
    button.textContent = "Confirming delivery total…";
    try {
      const current = await request("/api/store/guest-orders/" + encodeURIComponent(state.orderId));
      if (current.order?.delivery_quote_status !== "accepted") {
        await request("/api/store/guest-orders/" + encodeURIComponent(state.orderId), {
          method: "POST", body: JSON.stringify({ accept: true })
        });
      }
      const payment = await request("/api/store/guest-orders/" + encodeURIComponent(state.orderId) + "/paystack/initialize", {
        method: "POST", body: "{}"
      });
      if (payment.payment?.authorization_url) {
        window.location.assign(payment.payment.authorization_url);
        return;
      }
      status(payment.payment?.message || "Paystack is confirming the checkout session. Do not start another payment.");
    } catch (error) {
      status(error.message || "We could not continue to Paystack. No new payment was started.");
      button.disabled = false;
      button.textContent = "Accept delivery charge and continue to Paystack ↗";
    }
  });
})();
