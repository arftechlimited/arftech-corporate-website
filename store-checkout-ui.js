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
        <h2 id="store-checkout-title">Complete your <span>order.</span></h2>
        <p>Enter your delivery details first. Review the complete order total before choosing how to pay.</p>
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
              <option value="">Loading Nigerian states…</option>
            </select>
          </label>
        </div>
        <label>Local Government Area (LGA)
          <select name="lga" autocomplete="address-level3" required disabled>
            <option value="">Choose a state first</option>
          </select>
        </label>
        <label>Postcode <span>(optional)</span><input name="postcode" autocomplete="postal-code" maxlength="16"></label>
        <label>Delivery instructions <span>(optional)</span><textarea name="deliveryNote" rows="2" maxlength="220"></textarea></label>
        <button class="store-checkout-primary" type="submit">Prepare order <b>↗</b></button>
      </form>
    </section>
    <section class="store-checkout-quote" data-quote-panel hidden>
      <h3>Delivery and order total</h3>
      <div class="store-checkout-totals" data-order-totals></div>
      <p class="store-checkout-help" data-quote-status>Choose an available delivery service to calculate the approved fee from ARFTECH’s verified dispatch location. No payment starts until you accept the final total.</p><div class="store-checkout-delivery-options" hidden><button type="button" class="store-checkout-choice" data-guest-normal>Normal delivery</button><button type="button" class="store-checkout-choice" data-guest-fast disabled aria-disabled="true">Fast delivery (not available yet)</button></div>
      <button class="store-checkout-primary" type="button" data-accept-quote hidden>Confirm delivery total <b>↗</b></button>
      <div class="store-checkout-final-payment" data-final-payment hidden>
        <h3>Choose how to pay</h3>
        <p class="store-checkout-help">Your order and delivery total are ready. Choose one payment method below.</p>
        <button class="store-checkout-choice" type="button" data-final-paystack><span><strong>Pay with Paystack (Guest)</strong><small>Pay securely without an ARFTECH account</small></span><b>↗</b></button>
        <button class="store-checkout-choice" type="button" data-final-wallet><span><strong>Pay with ARFTECH Digital Wallet</strong><small>Sign in to use your Wallet balance</small></span><b>↗</b></button>
        <p class="store-checkout-help" data-final-payment-status role="status" aria-live="polite"></p>
      </div>
    </section>
    <section class="store-checkout-wallet-panel" data-wallet-panel hidden>
      <h3>ARFTECH Wallet checkout</h3>
      <p>Selected product: <strong data-wallet-product></strong></p>
      <form data-wallet-form>
        <label>Full name<input name="fullName" autocomplete="name" required maxlength="120"></label>
        <div class="store-checkout-form-row">
          <label>Phone number<input name="phone" type="tel" autocomplete="tel" required maxlength="24"></label>
          <label>Email address<input name="email" type="email" autocomplete="email" required maxlength="254"></label>
        </div>
        <label>Street address<input name="street" autocomplete="street-address" required maxlength="240"></label>
        <div class="store-checkout-form-row">
          <label>City / town<input name="city" autocomplete="address-level2" required maxlength="100"></label>
          <label>State<select name="state" autocomplete="address-level1" required><option value="">Loading Nigerian states…</option></select></label>
        </div>
        <label>Local Government Area (LGA)
          <select name="lga" autocomplete="address-level3" required disabled>
            <option value="">Choose a state first</option>
          </select>
        </label>
        <label>Postcode <span>(optional)</span><input name="postcode" autocomplete="postal-code" maxlength="20"></label>
        <label>Delivery instructions <span>(optional)</span><textarea name="instructions" rows="2" maxlength="500"></textarea></label>
        <button class="store-checkout-primary" type="submit">Prepare Wallet order <b>↗</b></button>
      </form>
      <div data-wallet-quote hidden>
        <h4>Delivery quotation</h4>
        <div class="store-checkout-totals" data-wallet-totals></div>
        <p class="store-checkout-help" data-wallet-quote-status>ARFTECH is checking your delivery entitlement and calculating the delivery charge. No Wallet debit will occur until you accept and confirm payment.</p><div class="store-checkout-delivery-options" hidden><button type="button" class="store-checkout-choice" data-wallet-fast disabled aria-disabled="true">Fast delivery (not available yet)</button><button type="button" class="store-checkout-choice" data-wallet-normal>Normal delivery</button></div>
        <button class="store-checkout-primary" type="button" data-wallet-accept hidden>Accept delivery quotation</button>
      </div>
      <div data-wallet-confirm hidden>
        <h4>Wallet balance and payment status</h4>
        <div class="store-checkout-totals" data-wallet-confirm-totals></div>
        <p class="store-checkout-help" data-wallet-balance></p>
      </div>
    </section>
    <section data-receipt-panel hidden>
      <h3>Order payment confirmation</h3>
      <div class="store-checkout-totals" data-receipt-content></div>
      <p class="store-checkout-help" data-receipt-status role="status" aria-live="polite">Checking your Paystack payment…</p>
      <button class="store-checkout-primary" type="button" data-receipt-download hidden>Download receipt (PDF) ↓</button>
      <button class="store-checkout-primary" type="button" data-receipt-retry hidden>Check payment again</button>
      <button class="store-checkout-choice" type="button" data-receipt-close>Return to Unique Store</button>
    </section>
    <p class="store-checkout-status" role="status" aria-live="polite"></p>
  `;
  document.body.append(dialog);

  const cartButton = document.createElement("button");
  cartButton.type = "button";
  cartButton.className = "store-cart-launch";
  cartButton.textContent = "Cart (0)";
  cartButton.setAttribute("aria-label", "Open shopping cart");
  const storeToolbar=document.querySelector(".store-toolbar");
  if(storeToolbar)storeToolbar.append(cartButton);else productRoot.parentElement.insertBefore(cartButton,productRoot);

  const state = { cart: [], checkoutItems: null, product: null, productLocations: [], orderId: null, accessToken: null, guestIdempotencyKey: null, customerToken: null, pollTimer: null, walletIdempotencyKey: null, walletQuoteAccepted: false, receiptOrder: null };
  const checkoutModes = { guest: false, wallet: false, available: false };
  const $ = (selector) => dialog.querySelector(selector);
  const guestChoice = $("[data-guest-checkout]");
  const walletChoice = $("[data-wallet-checkout]");
  guestChoice.disabled = true;
  walletChoice.disabled = true;
  cartButton.disabled = true;
  async function loadCheckoutAvailability() {
    if (!apiBase) return;
    try {
      const response = await fetch(apiBase + "/api/store/checkout/status", {
        headers: { Accept: "application/json" }, cache: "no-store"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) return;
      checkoutModes.guest = result.guestEnabled === true;
      checkoutModes.wallet = result.walletEnabled === true;
      checkoutModes.available = result.available === true && (checkoutModes.guest || checkoutModes.wallet);
    } catch {
      // Fail closed: no purchase route is shown without the platform's live switch.
    }
    guestChoice.hidden = !checkoutModes.guest;
    walletChoice.hidden = !checkoutModes.wallet;
    guestChoice.disabled = !checkoutModes.guest;
    walletChoice.disabled = !checkoutModes.wallet;
    cartButton.disabled = !checkoutModes.available || state.cart.length === 0;
    if (!checkoutModes.available) cartButton.hidden = true;
  }
  void loadCheckoutAvailability();
  const money = (kobo) => "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function receiptPdfBlob(order) {
    const items = Array.isArray(order.items) ? order.items : [];
    const subtotal = Number(order.subtotal_kobo || 0);
    const delivery = Number(order.delivery_total_kobo || 0);
    const fee = Number(order.paystack_fees_kobo ?? order.provider_fee_kobo ?? 0);
    const charged = Number(order.paystack_amount_kobo ?? order.provider_amount_kobo ?? (subtotal + delivery + fee));
    if (order.payment_status !== "paid" ||
        !Number.isSafeInteger(charged) || charged <= 0 ||
        charged !== subtotal + delivery + fee || !items.length) {
      throw new Error("A verified paid order is required before downloading its receipt.");
    }
    const ngn = value => "NGN " + (Number(value || 0) / 100).toFixed(2);
    const paidAt = order.paystack_paid_at ? new Date(order.paystack_paid_at).toLocaleString("en-NG") : "Confirmed by Paystack";
    const lines = [
      "ARFTECH LIMITED",
      "UNIQUE STORE - PAYMENT RECEIPT",
      "",
      "Order number: " + (order.order_number || state.orderId),
      "Payment status: PAID",
      "Payment reference: " + (order.paystack_reference || "Verified by Paystack"),
      "Payment date: " + paidAt,
      "",
      "ORDER ITEMS",
      ...items.map(item => String(item.product_name || "Product") + " x " + Number(item.quantity || 0) + " - " + ngn(item.line_total_kobo)),
      "",
      "Product subtotal: " + ngn(subtotal),
      "Delivery: " + ngn(delivery),
      "Paystack processing fee: " + ngn(fee),
      "TOTAL PAID: " + ngn(charged),
      "",
      "Your order is confirmed and stock has been secured.",
      "ARFTECH LIMITED - Building practical technology for a connected world"
    ];
    const safe = value => String(value).normalize("NFKD").replace(/[^\x20-\x7E]/g, " ").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    const wrapped = lines.flatMap(line => {
      const value = String(line);
      if (value.length <= 82) return [value];
      const result = [];
      for (let i = 0; i < value.length; i += 82) result.push(value.slice(i, i + 82));
      return result;
    });
    const chunks = [];
    for (let i = 0; i < wrapped.length; i += 48) chunks.push(wrapped.slice(i, i + 48));
    const objects = [];
    objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objects[2] = "<< /Type /Pages /Kids [" + chunks.map((_, i) => (4 + i * 2) + " 0 R").join(" ") + "] /Count " + chunks.length + " >>";
    objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
    chunks.forEach((chunk, index) => {
      const pageId = 4 + index * 2;
      const contentId = pageId + 1;
      const stream = "BT\n/F1 11 Tf\n50 790 Td\n" + chunk.map((line, lineIndex) =>
        (lineIndex ? "0 -15 Td\n" : "") + "(" + safe(line) + ") Tj"
      ).join("\n") + "\nET";
      objects[pageId] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents " + contentId + " 0 R >>";
      objects[contentId] = "<< /Length " + new TextEncoder().encode(stream).length + " >>\nstream\n" + stream + "\nendstream";
    });
    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    for (let id = 1; id < objects.length; id++) {
      offsets[id] = new TextEncoder().encode(pdf).length;
      pdf += id + " 0 obj\n" + objects[id] + "\nendobj\n";
    }
    const xrefOffset = new TextEncoder().encode(pdf).length;
    pdf += "xref\n0 " + objects.length + "\n0000000000 65535 f \n";
    for (let id = 1; id < objects.length; id++) pdf += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
    pdf += "trailer\n<< /Size " + objects.length + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF";
    return new Blob([pdf], { type: "application/pdf" });
  }
  function downloadReceiptPdf(order) {
    const blob = receiptPdfBlob(order);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const orderNumber = String(order.order_number || state.orderId || "order").replace(/[^A-Za-z0-9_-]/g, "-");
    anchor.href = url;
    anchor.download = "ARFTECH-Receipt-" + orderNumber + ".pdf";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  const status = (message) => { $(".store-checkout-status").textContent = message || ""; };
  const escapeHTML = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  async function setupNigeriaLocationFields() {
    const response = await fetch("/data/nigeria-state-lgas.json", { headers: { Accept: "application/json" }, cache: "force-cache" });
    if (!response.ok) throw new Error("nigeria_location_data_unavailable");
    const data = await response.json();
    const lgaTotal = Array.isArray(data.states) ? data.states.reduce((sum, state) => sum + (Array.isArray(state.lgas) ? state.lgas.length : 0), 0) : 0;
    if (data.stateCount !== 37 || data.lgaCount !== 774 || data.states.length !== 37 || lgaTotal !== 774) throw new Error("nigeria_location_data_invalid");
    ["[data-guest-form]", "[data-wallet-form]"].forEach(selector => {
      const form = $(selector);
      const stateSelect = form?.elements.namedItem("state");
      const lgaSelect = form?.elements.namedItem("lga");
      if (!stateSelect || !lgaSelect) return;
      stateSelect.innerHTML = '<option value="">Choose state</option>' + data.states.map(state => {
        const value = state.name === "Federal Capital Territory" ? "FCT" : state.name;
        const label = value === "FCT" ? "FCT (Federal Capital Territory)" : value;
        return '<option value="' + escapeHTML(value) + '">' + escapeHTML(label) + '</option>';
      }).join("");
      stateSelect.addEventListener("change", () => {
        const selectedName = stateSelect.value === "FCT" ? "Federal Capital Territory" : stateSelect.value;
        const selected = data.states.find(state => state.name === selectedName);
        lgaSelect.innerHTML = '<option value="">Choose LGA</option>' + (selected ? selected.lgas : []).map(lga =>
          '<option value="' + escapeHTML(lga) + '">' + escapeHTML(lga) + '</option>'
        ).join("");
        lgaSelect.disabled = !selected;
      });
    });
  }
  setupNigeriaLocationFields().catch(() => {
    ["[data-guest-form]", "[data-wallet-form]"].forEach(selector => {
      const form = $(selector);
      if (!form) return;
      form.querySelectorAll('select[name="state"],select[name="lga"],button[type="submit"]').forEach(control => { control.disabled = true; });
    });
    status("Nigerian State/LGA data could not be verified. Checkout is paused; no order or payment was created.");
  });
  const stopPolling = () => { if (state.pollTimer) clearTimeout(state.pollTimer); state.pollTimer = null; };
  const showPanel = (name) => {
    $("[data-checkout-choice-panel]").hidden = name !== "choices";
    $("[data-checkout-form-panel]").hidden = name !== "form";
    $("[data-quote-panel]").hidden = name !== "quote";
    $("[data-wallet-panel]").hidden = name !== "wallet";
    $("[data-receipt-panel]").hidden = name !== "receipt";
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
      headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...(state.customerToken ? { Authorization: "Bearer " + state.customerToken } : {}), ...(!state.customerToken && state.accessToken ? { "X-Guest-Order-Access": state.accessToken } : {}), ...(options.headers || {}) },
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || "Checkout service is temporarily unavailable (HTTP " + response.status + ").");
    return data;
  };


  async function loadProductLocations() {
    const guestSelect = $("[data-guest-location]");
    [guestSelect].forEach(select => {
      if (select) select.innerHTML = '<option value="">Loading available dispatch locations…</option>';
    });
    try {
      const result = await request("/api/store/products/" + encodeURIComponent(state.product.id) + "/locations");
      state.productLocations = Array.isArray(result.locations) ? result.locations : [];
      const options = state.productLocations.map(location =>
        '<option value="' + escapeHTML(location.id) + '">' +
        escapeHTML(location.state + " · " + location.city + " · " + location.dispatchPoint) +
        ' — ' + money(Math.round(Number(location.unitPrice) * 100)) +
        ' · ' + Number(location.stockQuantity) + ' available</option>'
      ).join("");
      [guestSelect].forEach(select => {
        if (!select) return;
        select.innerHTML = '<option value="">Choose dispatch location</option>' + options;
        select.disabled = state.productLocations.length === 0;
      });
      if (!state.productLocations.length) {
        status("This product has no active dispatch location with available stock. Checkout is unavailable until ARFTECH records stock at a dispatch point.");
      }
    } catch (error) {
      state.productLocations = [];
      [guestSelect].forEach(select => {
        if (select) { select.innerHTML = '<option value="">Dispatch locations unavailable</option>'; select.disabled = true; }
      });
      status("We could not verify the product dispatch locations. Please try again later. No payment was taken.");
    }
  }
  function selectedLocationId(selector) {
    const id = $(selector)?.value || "";
    return state.productLocations.some(location => location.id === id) ? id : null;
  }

  const activeCheckoutItems = () => state.checkoutItems || state.cart;
  function renderCart() {
    const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
    const checkoutItems = activeCheckoutItems();
    cartButton.textContent = "Cart (" + count + ")";
    cartButton.disabled = count === 0 || !checkoutModes.available;
    cartButton.setAttribute("aria-label", "Open shopping cart with " + count + " items");
    const lines = checkoutItems.map(item => {
      const cartActions = state.checkoutItems ? "" :
        '<span class="store-cart-actions">' +
        '<button type="button" data-cart-minus="' + escapeHTML(item.id) + '" aria-label="Decrease ' + escapeHTML(item.name) + ' quantity">−</button>' +
        '<button type="button" data-cart-plus="' + escapeHTML(item.id) + '" aria-label="Increase ' + escapeHTML(item.name) + ' quantity" ' + (item.quantity >= item.stock || item.quantity >= 100 ? 'disabled' : '') + '>+</button>' +
        '<button type="button" data-cart-remove="' + escapeHTML(item.id) + '">Remove</button></span>';
      return '<div class="store-cart-line"><span>' + escapeHTML(item.name) + ' · ' + money(Math.round(item.price * 100) * item.quantity) +
        '<small class="store-cart-quantity">Qty ' + item.quantity + '</small></span>' + cartActions + '</div>';
    }).join("");
    const subtotal = checkoutItems.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0);
    $("[data-checkout-product]").innerHTML = lines
      ? lines + '<div class="store-cart-line store-cart-subtotal"><strong>Cart subtotal</strong><strong>' + money(subtotal) + '</strong></div>'
      : "Your cart is empty.";
    const walletChoice = $("[data-wallet-checkout]");
    if (walletChoice) {
      walletChoice.hidden = !checkoutModes.wallet || checkoutItems.length > 1;
      walletChoice.title = checkoutItems.length > 1 ? "Wallet checkout currently supports one product at a time." : "";
    }
  }
  dialog.addEventListener("click", event => {
    const plus = event.target.closest("[data-cart-plus]");
    const minus = event.target.closest("[data-cart-minus]");
    const remove = event.target.closest("[data-cart-remove]");
    const id = plus?.dataset.cartPlus || minus?.dataset.cartMinus || remove?.dataset.cartRemove;
    if (!id) return;
    if (state.orderId) { status("Your order is already prepared. Complete or allow that checkout to expire before changing the cart."); return; }
    const item = state.cart.find(entry => entry.id === id);
    if (!item) return;
    if (remove) state.cart = state.cart.filter(entry => entry.id !== id);
    else if (plus && item.quantity < item.stock && item.quantity < 100) item.quantity += 1;
    else if (minus) {
      item.quantity -= 1;
      if (item.quantity <= 0) state.cart = state.cart.filter(entry => entry.id !== id);
    }
    renderCart();
    status(state.cart.length ? "Cart updated. Review quantities before continuing." : "Your cart is empty. Add products from the catalogue.");
  });
  cartButton.addEventListener("click", () => {
    if (!checkoutModes.available || !state.cart.length) return;
    state.checkoutItems = null;
    state.product = state.cart[0];
    renderCart();
    showPanel("choices");
    status("Enter your delivery details. You will choose Paystack or ARFTECH Digital Wallet after reviewing the final total.");
    showPanel("form");
    dialog.showModal();
  });


  // Paystack callback includes store_order so this capability-bound receipt can be restored.
  async function verifyReturnedGuestPayment() {
    const params = new URLSearchParams(window.location.search);
    const returnedOrderId = params.get("store_order") || state.orderId || sessionStorage.getItem("arftech-last-store-receipt-order");
    if (!returnedOrderId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(returnedOrderId)) return;
    sessionStorage.setItem("arftech-last-store-receipt-order", returnedOrderId);
    const token = sessionStorage.getItem("arftech-guest-order-" + returnedOrderId);
    state.orderId = returnedOrderId;
    state.accessToken = token;
    showPanel("receipt");
    dialog.showModal();
    const message = $("[data-receipt-status]");
    const retry = $("[data-receipt-retry]");
    const download = $("[data-receipt-download]");
    const content = $("[data-receipt-content]");
    state.receiptOrder = null;
    download.hidden = true;
    if (!token) {
      message.textContent = "We could not restore the secure checkout session in this browser tab. Do not pay again. Contact info@arftech.com.ng and provide order reference " + returnedOrderId + ".";
      return;
    }
    retry.hidden = true;
    message.textContent = "Verifying your Paystack payment and stock settlement. Please do not pay again.";
    try {
      const payment = await request("/api/store/guest-orders/" + encodeURIComponent(returnedOrderId) + "/paystack/verify", {
        method: "POST", body: "{}"
      });
      const result = await request("/api/store/guest-orders/" + encodeURIComponent(returnedOrderId));
      const order = result.order || {};
      const items = Array.isArray(order.items) ? order.items : [];
      const isPaid = order.payment_status === "paid";
      const paystackFee = Number(order.paystack_fees_kobo ?? order.provider_fee_kobo ?? 0);
      const chargedAmount = Number(order.paystack_amount_kobo ?? order.provider_amount_kobo ?? 0);
      state.receiptOrder = order;
      content.innerHTML = '<div><span>Order number</span><strong>' + escapeHTML(order.order_number || returnedOrderId) + '</strong></div>' +
        items.map(item => '<div><span>' + escapeHTML(item.product_name || "Product") + ' × ' + Number(item.quantity || 0) + '</span><strong>' + money(Number(item.line_total_kobo || 0)) + '</strong></div>').join("") +
        '<div><span>Product subtotal</span><strong>' + money(order.subtotal_kobo) + '</strong></div>' +
        '<div><span>Delivery</span><strong>' + money(order.delivery_total_kobo) + '</strong></div>' +
        (isPaid ? '<div><span>Paystack processing fee</span><strong>' + money(paystackFee) + '</strong></div>' : '') +
        '<div class="total"><span>' + (isPaid ? 'Total paid' : 'Order total') + '</span><strong>' + money(isPaid && chargedAmount > 0 ? chargedAmount : order.grand_total_kobo) + '</strong></div>' +
        (isPaid && order.paystack_reference ? '<div><span>Payment reference</span><strong>' + escapeHTML(order.paystack_reference) + '</strong></div>' : '');
      if (order.payment_status === "paid") {
        download.hidden = false;
        message.textContent = order.stock_commit_status === "committed"
          ? "Payment successful. Your order is confirmed and stock has been secured. Download your ARFTECH receipt below. Email copies are being processed; ARFTECH will contact you about delivery."
          : "Paystack has confirmed your payment. Your payment receipt is ready to download below. Stock settlement is still being checked; do not pay again. ARFTECH will follow up if needed.";
        retry.hidden = true;
      } else if (order.payment_status === "failed" || payment.payment === "failed") {
        message.textContent = "Paystack reports that this payment did not complete. No successful payment is recorded. Contact ARFTECH if your bank account was debited.";
        retry.hidden = true;
      } else {
        message.textContent = "Payment is still being verified or stock settlement is processing. Do not pay again. You can check this same order again shortly.";
        retry.hidden = false;
      }
    } catch (error) {
      message.textContent = error.message || "We could not confirm the payment yet. Do not pay again; check this same order again shortly.";
      retry.hidden = false;
    }
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("store_order");
    cleanUrl.searchParams.delete("reference");
    cleanUrl.searchParams.delete("trxref");
    window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
  }
  $("[data-receipt-download]").addEventListener("click", () => {
    if (!state.receiptOrder) return;
    try {
      downloadReceiptPdf(state.receiptOrder);
      $("[data-receipt-status]").textContent = "Your ARFTECH receipt download has started.";
    } catch (error) {
      $("[data-receipt-status]").textContent = error.message || "The receipt could not be generated. Please contact ARFTECH.";
    }
  });
  $("[data-receipt-retry]").addEventListener("click", verifyReturnedGuestPayment);
  $("[data-receipt-close]").addEventListener("click", () => {
    stopPolling();
    sessionStorage.removeItem("arftech-last-store-receipt-order");
    dialog.close();
  });

  const close = () => {
    stopPolling();
    if (!state.orderId) {
      state.checkoutItems = null;
      renderCart();
    }
    dialog.close();
  };
  $(".store-checkout-close").addEventListener("click", close);
  dialog.addEventListener("click", event => { if (event.target === dialog) close(); });

  productRoot.addEventListener("click", event => {
    const directButton = event.target.closest("[data-checkout-direct-id]");
    const button = directButton || event.target.closest(".store-pay-button");
    if (!button || button.disabled) return;
    event.preventDefault();
    if (!checkoutModes.available) { status("Checkout is currently unavailable. You can still enquire about this product."); return; }
    if (state.orderId) { status("Your order is already prepared. Complete or allow that checkout to expire before starting another."); return; }
    const card = button.closest(".store-product-card");
    const product = {
      id: directButton ? button.dataset.checkoutDirectId : button.dataset.checkoutId,
      name: button.dataset.checkoutName || card?.querySelector("h3")?.textContent?.trim() || "Selected product",
      price: Number(button.dataset.checkoutPrice || 0),
      stock: Number(button.dataset.checkoutStock || 0)
    };
    if (!/^[0-9a-f-]{36}$/i.test(product.id) || !Number.isFinite(product.price) || product.price <= 0 || product.stock < 1) {
      status("This product is not currently eligible for checkout.");
      return;
    }
    if (directButton) {
      state.checkoutItems = [{ ...product, quantity: 1 }];
      state.product = product;
      renderCart();
      showPanel("form");
      status("Complete the delivery form. You will choose your payment method after the delivery total is confirmed.");
      dialog.showModal();
      return;
    }
    state.checkoutItems = null;
    const existing = state.cart.find(item => item.id === product.id);
    if (existing) {
      if (existing.quantity >= product.stock || existing.quantity >= 100) {
        status("The available stock limit for " + product.name + " has been reached.");
        return;
      }
      existing.quantity += 1;
    } else {
      if (state.cart.length >= 20) {
        status("Your cart can contain up to 20 different products. Remove an item before adding another.");
        return;
      }
      state.cart.push({ ...product, quantity: 1 });
    }
    renderCart();
    status(product.name + " added to your cart.");
  });

  $("[data-guest-checkout]").addEventListener("click", () => {
    showPanel("form");
    $("[data-form-title]").textContent = "Guest delivery details";
    status("Complete your contact and delivery details. You will choose Paystack or ARFTECH Digital Wallet after reviewing the confirmed delivery total.");
  });

  async function getCustomerToken() {
    const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
    const { createInternalNeonAuth } = await import("https://esm.sh/@neondatabase/auth@latest?bundle");
    if (typeof createInternalNeonAuth !== "function") throw new Error("The secure customer sign-in client could not be loaded.");
    const auth = createInternalNeonAuth(AUTH_URL);
    const token = await auth.getJWTToken();
    if (typeof token !== "string" || !token) throw new Error("Please sign in to your ARFTECH customer account before using Wallet checkout.");
    return token;
  }

  async function beginWalletCheckout() {
    stopPolling();
    try {
      state.customerToken = await getCustomerToken();
    } catch {
      sessionStorage.setItem("arftech-wallet-store-product", JSON.stringify(state.product));
      sessionStorage.setItem("arftech-wallet-store-return", "1");
      status("Please sign in to your ARFTECH customer account. We will return you to this Store checkout automatically.");
      window.location.assign("account.html?returnTo=store");
      return;
    }
    state.accessToken = null;
    state.walletIdempotencyKey = crypto.randomUUID().replaceAll("-", "");
    showPanel("wallet");
    $("[data-wallet-form]").hidden = false;
    $("[data-wallet-quote]").hidden = true;
    $("[data-wallet-confirm]").hidden = true;
    status("Signed in. Enter delivery details to prepare your Wallet order. Your balance will not be charged until you explicitly confirm.");
  }

  $("[data-wallet-checkout]").addEventListener("click", beginWalletCheckout);

  $("[data-wallet-form]").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const fields = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = "Preparing order…";
    try {
      const order = await request("/api/customer/orders", {
        method: "POST",
        body: JSON.stringify({
          paymentMethod: "wallet",
          idempotencyKey: state.walletIdempotencyKey,
          items: [{ productId: state.product.id, quantity: 1 }]
        })
      });
      state.orderId = order.order.id;
      await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/delivery-address", {
        method: "POST",
        body: JSON.stringify({
          fullName: String(fields.get("fullName")).trim(),
          phone: String(fields.get("phone")).trim(),
          email: String(fields.get("email")).trim(),
          street: String(fields.get("street")).trim(),
          city: String(fields.get("city")).trim(),
          state: String(fields.get("state")).trim(),
          lga: String(fields.get("lga")).trim(),
          postcode: String(fields.get("postcode") || "").trim(),
          instructions: String(fields.get("instructions") || "").trim()
        })
      });
      form.hidden = true;
      $("[data-wallet-quote]").hidden = false;
      $("[data-wallet-quote-status]").textContent = "Order " + order.order.order_number + " prepared. ARFTECH is verifying free-shipping eligibility and calculating delivery.";
      status("No Wallet debit has been made.");
      requestAutomaticDeliveryQuote("normal", "wallet");
    } catch (error) {
      status(error.message || "We could not prepare the Wallet order.");
      button.disabled = false;
      button.textContent = "Prepare Wallet order ↗";
    }
  });

  async function requestAutomaticDeliveryQuote(serviceLevel, checkoutType) {
    stopPolling();
    const buttons = checkoutType === "wallet"
      ? ["[data-wallet-fast]", "[data-wallet-normal]"]
      : ["[data-guest-fast]", "[data-guest-normal]"];
    buttons.forEach(selector => { const button = $(selector); if (button) button.disabled = true; });
    const message = checkoutType === "wallet" ? $("[data-wallet-quote-status]") : $("[data-quote-status]");
    message.textContent = "Checking free-delivery eligibility and calculating any delivery charge…";
    try {
      const path = checkoutType === "wallet"
        ? "/api/customer/orders/" + encodeURIComponent(state.orderId) + "/delivery-quote/automatic"
        : "/api/store/guest-orders/" + encodeURIComponent(state.orderId) + "/delivery-quote/automatic";
      await request(path, { method: "POST", body: JSON.stringify({ serviceLevel }) });
      message.textContent = "Delivery quote calculated. Review the amount and accept before payment.";
      buttons.forEach(selector => { const button = $(selector); if (button) button.disabled = false; });
      if (checkoutType === "wallet") pollAuthenticatedQuote(); else pollOrderQuote();
    } catch (error) {
      message.textContent = error.message || "Automatic delivery pricing is unavailable. No payment was taken.";
      buttons.forEach(selector => { const button = $(selector); if (button) button.disabled = false; });
      // Delivery service selection is never a customer fallback. The server
      // must apply verified free shipping or calculate the applicable rate.
      // Keep choices hidden for every error, including rate and transport errors.
      const deliveryOptions = checkoutType === "wallet" ? $("[data-wallet-quote] .store-checkout-delivery-options") : $("[data-quote-panel] .store-checkout-delivery-options");
      if (deliveryOptions) deliveryOptions.hidden = true;
    }
  }
  $("[data-guest-fast]").addEventListener("click", () => requestAutomaticDeliveryQuote("fast", "guest"));
  $("[data-guest-normal]").addEventListener("click", () => requestAutomaticDeliveryQuote("normal", "guest"));
  $("[data-wallet-fast]").addEventListener("click", () => requestAutomaticDeliveryQuote("fast", "wallet"));
  $("[data-wallet-normal]").addEventListener("click", () => requestAutomaticDeliveryQuote("normal", "wallet"));

  async function pollAuthenticatedQuote() {
    if (!state.orderId || !state.customerToken) return;
    try {
      const result = await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/store-checkout");
      const order = result.order || {};
      if (order.delivery_quote_status === "quoted" && Number.isSafeInteger(Number(order.delivery_quote_amount_kobo)) && Number(order.delivery_quote_amount_kobo) >= 0) {
        const quoteExpiry = order.delivery_quote_expires_at ? Date.parse(order.delivery_quote_expires_at) : 0;
        if (!Number.isFinite(quoteExpiry) || quoteExpiry <= Date.now()) {
          $("[data-wallet-accept]").hidden = true;
          $("[data-wallet-quote-status]").textContent = "This delivery quote has expired. Restart checkout to request a fresh delivery quote. No Wallet debit has occurred.";
          ["[data-wallet-fast]", "[data-wallet-normal]"].forEach(selector => { const button = $(selector); if (button) button.disabled = false; });
          const deliveryOptions = $("[data-wallet-quote] .store-checkout-delivery-options");
          if (deliveryOptions) deliveryOptions.hidden = true;
          return;
        }
        const subtotal = Number(order.subtotal_kobo || 0);
        const delivery = Number(order.delivery_quote_amount_kobo);
        const freeShipping = delivery === 0;
        $("[data-wallet-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div><div><span>Delivery</span><strong>" + (freeShipping ? "FREE" : money(delivery)) + "</strong></div><div class='total'><span>Final total</span><strong>" + money(subtotal + delivery) + "</strong></div>";
        const deliveryOptions = $("[data-wallet-quote] .store-checkout-delivery-options");
        if (deliveryOptions) deliveryOptions.hidden = freeShipping;
        let balanceSummary = "Wallet balance is being checked.";
        try {
          const wallet = await request("/api/customer/wallet");
          const balance = Number(wallet.wallet?.balance_kobo || 0);
          const total = subtotal + delivery;
          $("[data-wallet-balance]").textContent = "Available ARFTECH Wallet balance: " + money(balance) + " · Order total: " + money(total);
          balanceSummary = balance >= total
            ? " Your Wallet balance is sufficient; tap Pay with ARFTECH Wallet to complete payment here."
            : " Your Wallet balance is insufficient. No debit will be made; add funds before paying.";
        } catch {
          balanceSummary = " Your Wallet balance could not be checked yet; payment will revalidate it before any debit.";
        }
        $("[data-wallet-quote-status]").textContent = (freeShipping ? "This order qualifies for ARFTECH free shipping. No delivery fee applies. " : "Delivery quotation is ready. No money has been deducted.") + balanceSummary;
        $("[data-wallet-accept]").textContent = "Pay with ARFTECH Wallet";
        $("[data-wallet-accept]").hidden = false;
        return;
      }
      $("[data-wallet-quote-status]").textContent = "Waiting for ARFTECH to confirm your delivery charge. No payment has been initiated.";
      state.pollTimer = setTimeout(pollAuthenticatedQuote, 7000);
    } catch (error) {
      $("[data-wallet-quote-status]").textContent = error.message || "Delivery quote is temporarily unavailable.";
      state.pollTimer = setTimeout(pollAuthenticatedQuote, 12000);
    }
  }

  $("[data-wallet-accept]").addEventListener("click", async () => {
    const button = $("[data-wallet-accept]");
    button.disabled = true;
    button.textContent = "Checking your Wallet balance…";
    try {
      let accepted;
      if (!state.walletQuoteAccepted) {
        accepted = await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/delivery-quote/accept", {
          method: "POST", body: JSON.stringify({ accept: true })
        });
        state.walletQuoteAccepted = true;
      } else {
        accepted = await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/store-checkout");
      }
      const total = Number(accepted.order?.grand_total_kobo || 0);
      if (!Number.isSafeInteger(total) || total <= 0) throw new Error("The accepted order total could not be verified. No Wallet debit was made.");
      const wallet = await request("/api/customer/wallet");
      const balance = Number(wallet.wallet?.balance_kobo || 0);
      $("[data-wallet-confirm-totals]").innerHTML = "<div><span>Order total</span><strong>" + money(total) + "</strong></div>";
      $("[data-wallet-balance]").textContent = "Available ARFTECH Wallet balance: " + money(balance);
      if (!Number.isSafeInteger(balance) || balance < total) {
        $("[data-wallet-confirm]").hidden = false;
        status("Your ARFTECH Wallet balance is insufficient for this order. No money has been deducted. Add funds, then retry payment here.");
        button.disabled = false;
        button.textContent = "Retry Wallet payment after adding funds";
        return;
      }
      button.textContent = "Processing secure Wallet payment…";
      const payment = await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/wallet/confirm", {
        method: "POST",
        body: JSON.stringify({ confirm: true, idempotencyKey: state.walletIdempotencyKey })
      });
      $("[data-wallet-confirm]").hidden = false;
      button.textContent = "Wallet payment confirmed";
      status("Payment successful. Your order " + (payment.order?.order_number || state.orderId) + " is recorded. Stock settlement: " + (payment.payment?.stockSettlement || "confirmed") + ". Your balance has been updated.");
    } catch (error) {
      status(error.message || "Wallet payment could not be confirmed. No duplicate payment will be started.");
      button.disabled = false;
      button.textContent = "Retry Wallet payment";
    }
  });

  $("[data-guest-form]").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    sessionStorage.removeItem("arftech-last-store-receipt-order");
    const checkoutItems = activeCheckoutItems();
    if (!checkoutItems.length || checkoutItems.some(item => !/^[0-9a-f-]{36}$/i.test(item.id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100)) {
      status("Your cart is empty or contains an invalid product or quantity. Please review your cart.");
      return;
    }
    const fields = new FormData(form);
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    submit.textContent = "Preparing secure order…";
    status("");
    try {
      // Keep the same guest capability and idempotency key if the network drops
      // after the server persisted the order; retries must replay that order.
      state.accessToken ||= randomToken();
      state.guestIdempotencyKey ||= crypto.randomUUID();
      const payload = {
        paymentMethod: "paystack",
        idempotencyKey: state.guestIdempotencyKey,
        items: activeCheckoutItems().map(item => ({ productId: item.id, quantity: item.quantity })),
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
          lga: String(fields.get("lga")).trim(),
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
      status("Order " + result.order.order_number + " is prepared. ARFTECH is verifying the delivery entitlement and calculating the final total.");
      requestAutomaticDeliveryQuote("normal", "guest");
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
      if (quote.status === "quoted" && Number.isSafeInteger(Number(quote.amount_kobo)) && Number(quote.amount_kobo) >= 0) {
        const quoteExpiry = order.delivery_quote_expires_at ? Date.parse(order.delivery_quote_expires_at) : 0;
        if (!Number.isFinite(quoteExpiry) || quoteExpiry <= Date.now()) {
          $("[data-accept-quote]").hidden = true;
          $("[data-quote-status]").textContent = "This delivery quote has expired. Restart checkout to request a fresh delivery quote. No payment has been initiated.";
          ["[data-guest-fast]", "[data-guest-normal]"].forEach(selector => { const button = $(selector); if (button) button.disabled = false; });
          const deliveryOptions = $("[data-quote-panel] .store-checkout-delivery-options");
          if (deliveryOptions) deliveryOptions.hidden = true;
          return;
        }
        const freeShipping = Number(quote.amount_kobo) === 0;
        $("[data-order-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div><div><span>Delivery</span><strong>" + (freeShipping ? "FREE" : money(quote.amount_kobo)) + "</strong></div><div class='total'><span>Final total</span><strong>" + money(subtotal + Number(quote.amount_kobo)) + "</strong></div>";
        const deliveryOptions = $("[data-quote-panel] .store-checkout-delivery-options");
        if (deliveryOptions) deliveryOptions.hidden = freeShipping;
        $("[data-quote-status]").textContent = freeShipping
          ? "This order qualifies for ARFTECH free shipping. No delivery fee applies; only your delivery information is required."
          : "Delivery charge confirmed. Review the final total and accept before continuing.";
        $("[data-accept-quote]").textContent = freeShipping ? "Continue to Paystack ↗" : "Accept delivery charge and continue to Paystack ↗";
        $("[data-accept-quote]").hidden = false;
        status("Your delivery quote is ready for review.");
        return;
      }
      if (quote.status === "accepted" && Number(order.grand_total_kobo) > 0) {
        $("[data-order-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div><div><span>Delivery</span><strong>" + money(order.delivery_total_kobo) + "</strong></div><div class='total'><span>Final total</span><strong>" + money(order.grand_total_kobo) + "</strong></div>";
        $("[data-quote-status]").textContent = "Your delivery total has been accepted. Choose how you want to pay.";
        $("[data-accept-quote]").hidden = true;
        $("[data-final-payment]").hidden = false;
        $("[data-final-paystack]").hidden = !checkoutModes.guest;
        $("[data-final-wallet]").hidden = !checkoutModes.wallet;
        return;
      }
      $("[data-quote-status]").textContent = "Select Normal delivery to calculate the delivery charge. No payment has been initiated.";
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
      const refreshed = await request("/api/store/guest-orders/" + encodeURIComponent(state.orderId));
      const order = refreshed.order || {};
      const subtotal = Number(order.subtotal_kobo || 0);
      const delivery = Number(order.delivery_total_kobo || 0);
      const total = Number(order.grand_total_kobo || 0);
      if (!Number.isSafeInteger(total) || total <= 0 || total !== subtotal + delivery || order.delivery_quote_status !== "accepted") {
        throw new Error("The final order total could not be verified. No payment was started.");
      }
      $("[data-order-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div><div><span>Delivery</span><strong>" + (delivery === 0 ? "FREE" : money(delivery)) + "</strong></div><div class='total'><span>Final total</span><strong>" + money(total) + "</strong></div>";
      $("[data-quote-status]").textContent = "Your final order total is confirmed. Choose one payment method below.";
      button.hidden = true;
      $("[data-final-payment]").hidden = false;
      $("[data-final-paystack]").hidden = !checkoutModes.guest;
      $("[data-final-wallet]").hidden = !checkoutModes.wallet;
      status("Order " + (order.order_number || state.orderId) + " is ready for payment.");
    } catch (error) {
      status(error.message || "We could not confirm the final order total.");
      button.disabled = false;
      button.textContent = "Confirm delivery total ↗";
    }
  });

  async function startGuestPaystackPayment() {
    const button = $("[data-final-paystack]");
    button.disabled = true;
    button.textContent = "Opening secure Paystack checkout…";
    try {
      const payment = await request("/api/store/guest-orders/" + encodeURIComponent(state.orderId) + "/paystack/initialize", {
        method: "POST", body: "{}"
      });
      const authorizationUrl = payment.authorization_url || payment.payment?.authorization_url;
      if (typeof authorizationUrl === "string" && authorizationUrl.startsWith("https://checkout.paystack.com/")) {
        window.location.assign(authorizationUrl);
        return;
      }
      status(payment.payment?.message || "Paystack is confirming the checkout session. Do not start another payment.");
    } catch (error) {
      status(error.message || "We could not continue to Paystack. No new payment was started.");
      button.disabled = false;
      button.innerHTML = "<span><strong>Pay with Paystack (Guest)</strong><small>Pay securely without an ARFTECH account</small></span><b>↗</b>";
    }
  }
  $("[data-final-paystack]").addEventListener("click", startGuestPaystackPayment);

  async function startWalletPayment() {
    const button = $("[data-final-wallet]");
    button.disabled = true;
    button.textContent = "Checking ARFTECH sign-in…";
    try {
      try {
        state.customerToken = await getCustomerToken();
      } catch {
        sessionStorage.setItem("arftech-pending-wallet-order", state.orderId);
        sessionStorage.setItem("arftech-wallet-store-return", "1");
        window.location.assign("account.html?returnTo=store");
        return;
      }
      const claim = await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/wallet/claim-guest", {
        method: "POST",
        body: "{}",
        headers: { "X-Guest-Order-Access": state.accessToken }
      });
      const order = claim.order || {};
      const total = Number(order.grand_total_kobo || 0);
      if (!Number.isSafeInteger(total) || total <= 0 || order.delivery_quote_status !== "accepted") {
        throw new Error("The accepted order total could not be verified. No Wallet debit was made.");
      }
      const wallet = await request("/api/customer/wallet");
      const balance = Number(wallet.wallet?.balance_kobo || 0);
      $("[data-final-payment-status]").textContent = "Available Wallet balance: " + money(balance) + " · Order total: " + money(total);
      if (!Number.isSafeInteger(balance) || balance < total) {
        status("Your ARFTECH Digital Wallet balance is insufficient. No money has been deducted. Add funds, then retry Wallet payment here.");
        button.disabled = false;
        button.innerHTML = "<span><strong>Retry ARFTECH Digital Wallet</strong><small>No debit was made</small></span><b>↗</b>";
        return;
      }
      state.walletIdempotencyKey ||= sessionStorage.getItem("arftech-wallet-order-key-" + state.orderId) || crypto.randomUUID().replaceAll("-", "");
      sessionStorage.setItem("arftech-wallet-order-key-" + state.orderId, state.walletIdempotencyKey);
      button.textContent = "Processing secure Wallet payment…";
      const payment = await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/wallet/confirm", {
        method: "POST",
        body: JSON.stringify({ confirm: true, idempotencyKey: state.walletIdempotencyKey })
      });
      sessionStorage.removeItem("arftech-pending-wallet-order");
      sessionStorage.removeItem("arftech-wallet-order-key-" + state.orderId);
      $("[data-final-payment]").hidden = true;
      $("[data-final-payment-status]").textContent = "Wallet payment confirmed.";
      status("Payment successful. Order " + (order.order_number || state.orderId) + " is confirmed. Your ARFTECH Wallet has been updated. Stock settlement: " + (payment.payment?.stockSettlement || "processing") + ".");
      button.textContent = "Wallet payment confirmed";
    } catch (error) {
      status(error.message || "Wallet payment could not be confirmed. No duplicate payment will be started.");
      button.disabled = false;
      button.innerHTML = "<span><strong>Pay with ARFTECH Digital Wallet</strong><small>Retry safely on this same order</small></span><b>↗</b>";
    }
  }
  $("[data-final-wallet]").addEventListener("click", startWalletPayment);

  // Paystack returns to store.html?store_order=...; verify with the session capability.
  verifyReturnedGuestPayment();

  // Resume a pending Wallet choice after the customer signs in.
  const pendingWalletOrder = sessionStorage.getItem("arftech-pending-wallet-order");
  if (pendingWalletOrder && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pendingWalletOrder)) {
    state.orderId = pendingWalletOrder;
    state.accessToken = sessionStorage.getItem("arftech-guest-order-" + pendingWalletOrder);
    if (state.accessToken) {
      showPanel("quote");
      dialog.showModal();
      $("[data-quote-status]").textContent = "Returning to your prepared order. Connecting your ARFTECH Digital Wallet…";
      void startWalletPayment();
    } else {
      status("Your secure guest checkout session could not be restored. Do not create another payment; contact ARFTECH with order reference " + pendingWalletOrder + ".");
    }
  }
  sessionStorage.removeItem("arftech-wallet-store-product");
})();
