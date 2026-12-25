(() => {
  "use strict";
  const productRoot = document.querySelector("#store-products");
  if (!productRoot) return;

  const isStorePreview = window.location.hostname === "arftech-store-ui-review.pages.dev" ||
    window.location.hostname.endsWith(".arftech-store-ui-review.pages.dev");
  const apiBase = isStorePreview
    ? "https://arftech-store-saved-address-preview-api.arftechlimited.workers.dev"
    : document.querySelector('meta[name="arftech-platform-api-base"]')?.content?.trim().replace(/\/$/, "");
  const $ = (selector) => dialog.querySelector(selector);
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
    <section class="store-cart-review" data-cart-review>
      <div class="store-cart-review-heading"><h3>Review your cart</h3><p>Adjust quantities and check the prices before continuing.</p></div>
      <div class="store-checkout-product" data-checkout-product></div>
      <button class="store-checkout-primary" type="button" data-continue-checkout>Continue to delivery <b>↗</b></button>
    </section>
    <section class="store-checkout-quote" data-quote-panel hidden>
      <h3>Delivery and order total</h3>
      <div class="store-saved-address-summary" data-checkout-address-summary hidden><div class="store-checkout-address-review"><strong>Delivery destination — check before confirming</strong><div class="store-checkout-address-grid"><div><span>Street address</span><b data-checkout-address-line></b></div><div><span>City / town</span><b data-checkout-address-city></b></div><div><span>Local Government Area (LGA)</span><b data-checkout-address-lga></b></div><div><span>State</span><b data-checkout-address-state></b></div></div><p data-checkout-address-text></p><small>Delivery availability and charges are determined by the selected State and LGA.</small></div><button type="button" data-checkout-edit-address>Update address</button></div>
      <div class="store-checkout-totals" data-order-totals></div>
      <p class="store-checkout-help" data-quote-status>Choose an available delivery service to calculate the approved fee from ARFTECH’s verified dispatch location. No payment starts until you accept the final total.</p><div class="store-checkout-delivery-options" hidden><button type="button" class="store-checkout-choice" data-guest-normal>Normal delivery</button><button type="button" class="store-checkout-choice" data-guest-fast>Fast delivery</button></div>
      <button class="store-checkout-primary" type="button" data-accept-quote hidden>Confirm delivery total <b>↗</b></button>
      <div class="store-checkout-final-payment" data-final-payment hidden>
        <h3>Choose how to pay</h3>
        <p class="store-checkout-help">Your order and delivery total are ready. Choose one payment method below.</p>
        <button class="store-checkout-choice" type="button" data-final-paystack><span><strong>Pay with Paystack (Guest)</strong><small>Pay securely without an ARFTECH account</small></span><b>↗</b></button>
        <button class="store-checkout-choice" type="button" data-final-wallet><span><strong>Pay with ARFTECH Digital Wallet</strong><small>Sign in to use your Wallet balance</small></span><b>↗</b></button>
        <p class="store-checkout-help" data-final-payment-status role="status" aria-live="polite"></p>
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

  const walletConfirmDialog = document.createElement("dialog");
  walletConfirmDialog.className = "store-checkout-dialog store-wallet-confirm-dialog";
  walletConfirmDialog.setAttribute("aria-labelledby", "store-wallet-confirm-title");
  walletConfirmDialog.innerHTML = `
    <div class="store-checkout-head">
      <div><div class="store-checkout-kicker">ARFTECH DIGITAL WALLET</div>
        <h2 id="store-wallet-confirm-title">Confirm <span>your payment.</span></h2>
        <p>Review the amount before money is deducted from your ARFTECH Digital Wallet.</p>
      </div>
      <button class="store-checkout-close" type="button" data-wallet-cancel aria-label="Cancel Wallet payment">×</button>
    </div>
    <div class="store-checkout-totals" data-wallet-confirm-summary></div>
    <p class="store-checkout-help" data-wallet-confirm-note role="status" aria-live="polite"></p>
    <div class="store-checkout-delivery-options">
      <button class="store-checkout-choice" type="button" data-wallet-cancel>Cancel payment</button>
      <button class="store-checkout-primary" type="button" data-wallet-confirm>Confirm payment</button>
    </div>`;
  document.body.append(walletConfirmDialog);

  const cartButton = document.createElement("button");
  cartButton.type = "button";
  cartButton.className = "store-cart-launch";
  cartButton.textContent = "Cart (0)";
  cartButton.setAttribute("aria-label", "Open shopping cart");
  const cartFeedback = document.createElement("div");
  cartFeedback.className = "store-cart-feedback";
  cartFeedback.setAttribute("role", "status");
  cartFeedback.setAttribute("aria-live", "polite");
  cartFeedback.setAttribute("aria-atomic", "true");
  cartFeedback.hidden = true;
  document.body.append(cartFeedback);
  let cartFeedbackTimer = null;
  function showCartFeedback(message, kind = "success") {
    cartFeedback.textContent = message;
    cartFeedback.dataset.kind = kind;
    cartFeedback.hidden = false;
    cartFeedback.classList.remove("is-visible");
    void cartFeedback.offsetWidth;
    cartFeedback.classList.add("is-visible");
    if (cartFeedbackTimer) clearTimeout(cartFeedbackTimer);
    cartFeedbackTimer = setTimeout(() => {
      cartFeedback.classList.remove("is-visible");
      cartFeedbackTimer = setTimeout(() => { cartFeedback.hidden = true; }, 220);
    }, 2600);
    cartButton.classList.remove("store-cart-updated");
    void cartButton.offsetWidth;
    cartButton.classList.add("store-cart-updated");
    setTimeout(() => cartButton.classList.remove("store-cart-updated"), 700);
  }
  // Give every Store button an immediate pressed-state response while keeping
  // loading, success and error states in their existing action handlers.
  document.addEventListener("click", event => {
    const button = event.target instanceof Element ? event.target.closest("button") : null;
    if (!button || button.disabled) return;
    button.classList.remove("store-button-feedback");
    void button.offsetWidth;
    button.classList.add("store-button-feedback");
    setTimeout(() => button.classList.remove("store-button-feedback"), 260);
  }, true);
  const storeToolbar=document.querySelector(".store-toolbar");
  if(storeToolbar)storeToolbar.append(cartButton);else productRoot.parentElement.insertBefore(cartButton,productRoot);

  const addressButton = document.createElement("button");
  addressButton.type = "button";
  addressButton.className = "store-address-launch";
  addressButton.textContent = "Update your shipping address";
  if (storeToolbar) storeToolbar.insertBefore(addressButton, storeToolbar.querySelector(".store-sort-control"));
  const addressDialog = document.createElement("dialog");
  addressDialog.className = "store-address-dialog";
  addressDialog.setAttribute("aria-labelledby", "store-address-title");
  addressDialog.innerHTML = `
    <div class="store-checkout-head"><div><div class="store-checkout-kicker">ARFTECH / UNIQUE STORE</div><h2 id="store-address-title">Your <span>shipping address.</span></h2><p>Save your delivery details once. We will show them again when you check out.</p></div><button class="store-checkout-close" type="button" aria-label="Close address editor">×</button></div>
    <form data-saved-address-form class="store-checkout-form-panel">
      <label>Saved address<select name="savedAddressId" data-saved-address-select><option value="">Add a new address</option></select></label>
      <button class="store-checkout-choice" type="button" data-delete-saved-address hidden>Delete selected address</button>
      <label>Recipient full name<input name="recipient" autocomplete="name" required maxlength="120"></label>
      <label>Email address<input name="email" type="email" autocomplete="email" required maxlength="254"></label>
      <label>Phone number<input name="phone" type="tel" autocomplete="tel" required maxlength="24"></label>
      <label>Street address<input name="line1" autocomplete="street-address" required maxlength="220"></label>
      <div class="store-checkout-form-row"><label>City / town<input name="city" autocomplete="address-level2" required maxlength="100"></label><label>State<select name="state" autocomplete="address-level1" required><option value="">Loading states…</option></select></label></div>
      <label>Local Government Area (LGA)<select name="lga" autocomplete="address-level3" required disabled><option value="">Choose a state first</option></select></label>
      <label>Postcode <span>(optional)</span><input name="postalCode" autocomplete="postal-code" maxlength="12"></label>
      <label>Delivery instructions <span>(optional)</span><textarea name="deliveryNote" rows="2" maxlength="500"></textarea></label>
      <button class="store-checkout-primary" type="submit">Save and use this address <b>↗</b></button>
      <p class="store-checkout-help" data-address-status role="status" aria-live="polite"></p>
    </form>`;
  document.body.append(addressDialog);
  addressDialog.querySelector(".store-checkout-close").addEventListener("click", () => addressDialog.close());
  $("[data-edit-saved-address]")?.addEventListener("click", () => addressButton.click());
  $("[data-add-saved-address]")?.addEventListener("click", () => addressButton.click());
  addressButton.addEventListener("click", async () => {
    const form = addressDialog.querySelector("[data-saved-address-form]");
    const note = addressDialog.querySelector("[data-address-status]");
    note.textContent = "Loading your saved address…";
    form.inert = true;
    addressDialog.showModal();
    try {
      state.customerToken = await getCustomerToken();
      const result = await request("/api/customer/shipping-addresses");
      state.customerAddresses = Array.isArray(result.addresses) ? result.addresses : [];
      form.dataset.addressOwner = "customer";
      const selector = form.elements.namedItem("savedAddressId");
      selector.innerHTML = '<option value="">Add a new address</option>' + state.customerAddresses.map(address =>
        '<option value="' + escapeHTML(address.id) + '">' +
        escapeHTML([address.recipient,address.line1,address.city,address.state].filter(Boolean).join(" · ")) +
        (address.isDefault ? " (Default)" : "") + '</option>'
      ).join("");
      const selected = state.customerAddresses.find(address => address.isDefault) || state.customerAddresses[0] || null;
      selector.value = selected?.id || "";
      if (selected) {
        fillCustomerAddressForm(form, selected);
        localStorage.setItem("arftech-customer-shipping-address-saved", "1");
        note.textContent = "Your saved addresses are ready. Select another address or add a new one.";
      } else {
        // Offer the old single profile address for one-time migration into the address book.
        const legacy = await request("/api/customer/profile");
        const p = legacy.profile || {};
        const legacyAddress = p.shipping_address_line1 ? {
          shipping_recipient_name:p.shipping_recipient_name,email:p.email,
          shipping_phone_number:p.shipping_phone_number,shipping_address_line1:p.shipping_address_line1,
          shipping_city:p.shipping_city,shipping_state:p.shipping_state,shipping_lga:p.shipping_lga,
          shipping_postal_code:p.shipping_postal_code,shipping_delivery_note:p.shipping_delivery_note
        } : null;
        fillCustomerAddressForm(form, legacyAddress);
        note.textContent = legacyAddress
          ? "Your existing delivery address is ready. Save it to add it to your new address book."
          : "No saved address yet. Enter your delivery details and save your first address.";
      }
    } catch (customerError) {
      state.customerAddresses = [];
      const selector = form.elements.namedItem("savedAddressId");
      selector.innerHTML = '<option value="">Add a new address</option>';
      if (state.customerToken) {
        form.dataset.addressOwner = "customer-legacy";
        try {
          const legacy = await request("/api/customer/profile");
          const p = legacy.profile || {};
          const address = p.shipping_address_line1 ? {
            shipping_recipient_name:p.shipping_recipient_name,email:p.email,
            shipping_phone_number:p.shipping_phone_number,shipping_address_line1:p.shipping_address_line1,
            shipping_city:p.shipping_city,shipping_state:p.shipping_state,shipping_lga:p.shipping_lga,
            shipping_postal_code:p.shipping_postal_code,shipping_delivery_note:p.shipping_delivery_note
          } : null;
          fillCustomerAddressForm(form, address);
          note.textContent = address
            ? "Your existing saved address is ready. The multi-address service is not available yet; changes will use your current profile address."
            : "No saved address yet. Enter your delivery details and save.";
        } catch (legacyError) {
          fillCustomerAddressForm(form, null);
          note.textContent = legacyError.message || customerError.message || "Customer address service is unavailable.";
        }
      } else {
        form.dataset.addressOwner = "guest";
        try {
          const result = await request("/api/store/guest-address", {
            headers: { "X-Guest-Address-Access": guestAddressToken() }
          });
          fillCustomerAddressForm(form, result.address || null);
          note.textContent = "Your saved address is ready. Your guest delivery details are loaded; make changes and save.";
        } catch (guestError) {
          fillCustomerAddressForm(form, null);
          note.textContent = guestError.message || customerError.message || "Enter your delivery details to save an address.";
        }
      }
    } finally {
      form.inert = false;
    }
  });
  const addressForm = addressDialog.querySelector("[data-saved-address-form]");
  addressForm.elements.namedItem("savedAddressId").addEventListener("change", event => {
    const selected = state.customerAddresses.find(address => address.id === event.currentTarget.value) || null;
    fillCustomerAddressForm(addressForm, selected);
    addressDialog.querySelector("[data-address-status]").textContent = selected
      ? "Selected address loaded. Save changes or delete this address."
      : "Enter a new delivery address.";
  });
  addressDialog.querySelector("[data-delete-saved-address]").addEventListener("click", async () => {
    const form = addressForm;
    const id = form.elements.namedItem("savedAddressId").value;
    if (!id || !state.customerToken) return;
    const button = addressDialog.querySelector("[data-delete-saved-address]");
    const note = addressDialog.querySelector("[data-address-status]");
    if (!window.confirm("Delete this saved delivery address?")) return;
    button.disabled = true;
    try {
      await request("/api/customer/shipping-addresses/" + encodeURIComponent(id), { method: "DELETE" });
      state.customerAddresses = (await request("/api/customer/shipping-addresses")).addresses || [];
      localStorage.setItem("arftech-customer-address-book-managed", "1");
      const selector = form.elements.namedItem("savedAddressId");
      selector.innerHTML = '<option value="">Add a new address</option>' + state.customerAddresses.map(address =>
        '<option value="' + escapeHTML(address.id) + '">' + escapeHTML([address.recipient,address.line1,address.city,address.state].filter(Boolean).join(" · ")) +
        (address.isDefault ? " (Default)" : "") + '</option>'
      ).join("");
      const selected = state.customerAddresses.find(address => address.isDefault) || state.customerAddresses[0] || null;
      selector.value = selected?.id || "";
      fillCustomerAddressForm(form, selected);
      note.textContent = "Address deleted. " + (selected ? "Your next saved address is selected." : "Add a new address when ready.");
    } catch (error) {
      note.textContent = error.message || "The address could not be deleted.";
    } finally { button.disabled = false; }
  });
  addressDialog.querySelector("[data-saved-address-form]").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget, note = addressDialog.querySelector("[data-address-status]");
    if (!form.reportValidity()) return;
    const values = new FormData(form);
    const shipping_address = Object.fromEntries(["recipient","email","phone","line1","city","state","lga","postalCode","deliveryNote"].map(key => [key,String(values.get(key)||"").trim()]));
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true; note.textContent = "Saving your address securely…";
    try {
      if (form.dataset.addressOwner === "customer") {
        state.customerToken = state.customerToken || await getCustomerToken();
        const selectedId = form.elements.namedItem("savedAddressId").value;
        const saved = selectedId
          ? await request("/api/customer/shipping-addresses/" + encodeURIComponent(selectedId), {
              method:"PATCH", body:JSON.stringify({address:shipping_address,isDefault:true})
            })
          : await request("/api/customer/shipping-addresses", {
              method:"POST", body:JSON.stringify({address:shipping_address,isDefault:true})
            });
        state.customerAddresses = (await request("/api/customer/shipping-addresses")).addresses || [];
        localStorage.setItem("arftech-customer-address-book-managed", "1");
        const selector = form.elements.namedItem("savedAddressId");
        selector.innerHTML = '<option value="">Add a new address</option>' + state.customerAddresses.map(address =>
          '<option value="' + escapeHTML(address.id) + '">' + escapeHTML([address.recipient,address.line1,address.city,address.state].filter(Boolean).join(" · ")) +
          (address.isDefault ? " (Default)" : "") + '</option>'
        ).join("");
        selector.value = saved.address?.id || "";
        localStorage.setItem("arftech-customer-shipping-address-saved", "1");
      } else if (form.dataset.addressOwner === "customer-legacy") {
        state.customerToken = state.customerToken || await getCustomerToken();
        await request("/api/customer/profile", {method:"PUT",body:JSON.stringify({shipping_address})});
        localStorage.setItem("arftech-customer-shipping-address-saved", "1");
      } else {
        await request("/api/store/guest-address", {
          method:"PUT", body:JSON.stringify(shipping_address),
          headers:{"X-Guest-Address-Access":guestAddressToken()}
        });
      }
      applySavedShippingAddressToCheckout(shipping_address);
      addressDialog.close();
      if (state.orderId) {
        state.deliveryAddressChanged = true;
        stopPolling();
        $("[data-accept-quote]").hidden = true;
        $("[data-final-payment]").hidden = true;
        const options = $("[data-quote-panel] .store-checkout-delivery-options");
        if (options) options.hidden = true;
        ["[data-guest-fast]", "[data-guest-normal]", "[data-accept-quote]", "[data-final-paystack]", "[data-final-wallet]"].forEach(selector => {
          const control = $(selector);
          if (control) control.disabled = true;
        });
        $("[data-quote-status]").textContent = "Your address has changed. This delivery quote belongs to your previous address and cannot be used. Close this checkout and start a fresh checkout to calculate a new delivery total. No payment has been started.";
        status("Address saved. A fresh checkout is required to recalculate delivery.");
      } else {
        status("Your shipping address is saved and ready for checkout.");
      }
      note.textContent = "Your shipping address has been saved. It will be shown automatically at checkout.";
    } catch (error) { note.textContent = error.message || "We could not save your address. Please try again."; }
    finally { submit.disabled = false; }
  });


  const state = { cart: [], checkoutItems: null, product: null, orderId: null, accessToken: null, guestIdempotencyKey: null, customerToken: null, customerAddresses: [], savedShippingAddress: null, pollTimer: null, walletIdempotencyKey: null, receiptOrder: null, deliveryAddressChanged: false };
  const checkoutModes = { guest: false, wallet: false, available: false };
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
      // One shared order draft is created through the guest capability route.
      checkoutModes.available = result.available === true && checkoutModes.guest;
    } catch {
      // Fail closed: no purchase route is shown without the platform's live switch.
    }
    cartButton.hidden = false;
    cartButton.disabled = !checkoutModes.available || state.cart.length === 0;
    $("[data-final-paystack]").hidden = !checkoutModes.guest;
    $("[data-final-wallet]").hidden = !checkoutModes.wallet;
  }
  void loadCheckoutAvailability();
  const money = (kobo) => "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function receiptPdfBlob(order) {
    const items = Array.isArray(order.items) ? order.items : [];
    const subtotal = Number(order.subtotal_kobo || 0);
    const delivery = Number(order.delivery_total_kobo || 0);
    const paymentMethod = String(order.payment_method || order.payment_provider || (order.paystack_reference ? "paystack" : "wallet")).toLowerCase();
    const fee = paymentMethod === "paystack" ? Number(order.paystack_fees_kobo ?? order.provider_fee_kobo ?? 0) : 0;
    const charged = Number(order.payment_amount_kobo ?? order.provider_amount_kobo ?? order.paystack_amount_kobo ?? order.grand_total_kobo ?? (subtotal + delivery + fee));
    const reference = order.payment_reference || order.provider_reference || order.paystack_reference || "Verified payment";
    if (order.payment_status !== "paid" || !["wallet","paystack"].includes(paymentMethod) ||
        !Number.isSafeInteger(charged) || charged <= 0 ||
        charged !== subtotal + delivery + fee || !items.length) {
      throw new Error("A verified paid order is required before downloading its receipt.");
    }
    const ngn = value => "NGN " + (Number(value || 0) / 100).toFixed(2);
    const paidTimestamp = order.paid_at || order.payment_paid_at || order.paystack_paid_at;
    const paidAt = paidTimestamp ? new Date(paidTimestamp).toLocaleString("en-NG") : "Payment confirmed";
    const lines = [
      "ARFTECH LIMITED",
      "UNIQUE STORE - PAYMENT RECEIPT",
      "",
      "Order number: " + (order.order_number || state.orderId),
      "Payment status: PAID",
      "Payment method: " + (paymentMethod === "wallet" ? "ARFTECH Digital Wallet" : "Paystack"),
      "Payment reference: " + reference,
      "Payment date: " + paidAt,
      "",
      "ORDER ITEMS",
      ...items.map(item => String(item.product_name || item.productName || "Product") + " x " + Number(item.quantity || 0) + " - " + ngn(item.line_total_kobo ?? item.lineTotalKobo)),
      "",
      "Product subtotal: " + ngn(subtotal),
      "Delivery: " + ngn(delivery),
      ...(fee > 0 ? ["Paystack processing fee: " + ngn(fee)] : []),
      "TOTAL PAID: " + ngn(charged),
      "",
      "Stock settlement: " + String(order.stock_commit_status || "processing"),
      "Payment is confirmed. Delivery updates will follow through ARFTECH.",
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
    ["[data-saved-address-form]"].forEach(selector => {
      const form = addressDialog.querySelector(selector);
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
    ["[data-saved-address-form]"].forEach(selector => {
      const form = addressDialog.querySelector(selector);
      if (!form) return;
      form.querySelectorAll('select[name="state"],select[name="lga"],button[type="submit"]').forEach(control => { control.disabled = true; });
    });
    status("Nigerian State/LGA data could not be verified. Checkout is paused; no order or payment was created.");
  });

  function fillCustomerAddressForm(form, address) {
    const values = {
      recipient: address?.recipient ?? address?.shipping_recipient_name ?? "",
      email: address?.email ?? "",
      phone: address?.phone ?? address?.shipping_phone_number ?? "",
      line1: address?.line1 ?? address?.shipping_address_line1 ?? "",
      city: address?.city ?? address?.shipping_city ?? "",
      state: address?.state ?? address?.shipping_state ?? "",
      lga: address?.lga ?? address?.shipping_lga ?? "",
      postalCode: address?.postalCode ?? address?.shipping_postal_code ?? "",
      deliveryNote: address?.deliveryNote ?? address?.shipping_delivery_note ?? ""
    };
    for (const [name,value] of Object.entries(values)) {
      const field=form.elements.namedItem(name);
      if(field) field.value=value || "";
    }
    const stateField=form.elements.namedItem("state");
    if(stateField?.value) stateField.dispatchEvent(new Event("change"));
    const lgaField=form.elements.namedItem("lga");
    if(lgaField) lgaField.value=values.lga || "";
    const deleteButton=addressDialog.querySelector("[data-delete-saved-address]");
    if(deleteButton) deleteButton.hidden=!(address?.id);
  }

  function applySavedShippingAddressToCheckout(address) {
    if (!address || typeof address !== "object") return;
    state.savedShippingAddress = address;
    const recipient = address.shipping_recipient_name ?? address.recipient ?? "";
    const phone = address.shipping_phone_number ?? address.phone ?? "";
    const line1 = address.shipping_address_line1 ?? address.line1 ?? "";
    const city = address.shipping_city ?? address.city ?? "";
    const lga = address.shipping_lga ?? address.lga ?? "";
    const stateName = address.shipping_state ?? address.state ?? "";
    const note = address.shipping_delivery_note ?? address.deliveryNote ?? "";
    const summary = $("[data-checkout-address-summary]");
    $("[data-checkout-address-line]").textContent = line1 || "Not provided";
    $("[data-checkout-address-city]").textContent = city || "Not provided";
    $("[data-checkout-address-lga]").textContent = lga || "Not provided";
    $("[data-checkout-address-state]").textContent = stateName || "Not provided";
    $("[data-checkout-address-text]").textContent = [recipient,phone,line1,[city,lga,stateName].filter(Boolean).join(", "),address.email || "",note].filter(Boolean).join(" · ");
    if (summary) summary.hidden = false;
  }

  async function prefillCheckoutFromSavedAddress() {
    const guestToken = localStorage.getItem("arftech-guest-shipping-address-token");
    const customerAddressSaved = localStorage.getItem("arftech-customer-shipping-address-saved") === "1";
    if (!state.customerToken && !guestToken && !customerAddressSaved) {
      status("No saved shipping address found. Use “Update your shipping address” on the catalogue before checkout.");
      return false;
    }
    try {
      let address = null;
      if (!state.customerToken) {
        try { state.customerToken = await getCustomerToken(); } catch { state.customerToken = null; }
      }
      if (state.customerToken || customerAddressSaved) {
        state.customerToken = state.customerToken || await getCustomerToken();
        const result = await request("/api/customer/shipping-addresses");
        state.customerAddresses = Array.isArray(result.addresses) ? result.addresses : [];
        address = state.customerAddresses.find(item => item.isDefault) || state.customerAddresses[0] || null;
        if (!address && localStorage.getItem("arftech-customer-address-book-managed") !== "1") {
          const legacy = await request("/api/customer/profile");
          const p = legacy.profile || {};
          address = p.shipping_address_line1 ? {
            shipping_recipient_name:p.shipping_recipient_name,email:p.email,
            shipping_phone_number:p.shipping_phone_number,shipping_address_line1:p.shipping_address_line1,
            shipping_city:p.shipping_city,shipping_state:p.shipping_state,shipping_lga:p.shipping_lga,
            shipping_postal_code:p.shipping_postal_code,shipping_delivery_note:p.shipping_delivery_note
          } : null;
        }
      } else {
        const result = await request("/api/store/guest-address",{headers:{"X-Guest-Address-Access":guestToken}});
        address = result.address || null;
      }
      if (!address || !(address.shipping_address_line1 || address.line1) || !address.email) {
        state.savedShippingAddress = null;
        status("No complete saved shipping address was found. Please update it from the catalogue before checkout.");
        return false;
      }
      applySavedShippingAddressToCheckout(address);
      return true;
    } catch(error) {
      state.savedShippingAddress = null;
      status("We could not load your saved shipping address ("+(error.message||"service unavailable")+"). No order was created.");
      return false;
    }
  }

  const stopPolling = () => { if (state.pollTimer) clearTimeout(state.pollTimer); state.pollTimer = null; };
  const showPanel = (name) => {
    $("[data-cart-review]").hidden = name !== "cart";
    $("[data-quote-panel]").hidden = name !== "quote";
    $("[data-receipt-panel]").hidden = name !== "receipt";
  };
  function renderReceiptBatchDetails(allocations) {
    if (!Array.isArray(allocations) || !allocations.length) return "";
    return '<div class="receipt-batch-details"><span>Actual dispatch batch details</span>' +
      allocations.map(allocation => {
        const formatDate = value => {
          if (!value) return "Not recorded";
          const date = new Date(value);
          return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleDateString();
        };
        return '<small>Lot ' + escapeHTML(allocation.lot_number || "Not recorded") +
          ' · ' + Number(allocation.quantity || 0) + ' unit(s)' +
          ' · MFG ' + formatDate(allocation.manufactured_on) +
          ' · EXP ' + formatDate(allocation.expires_on) + '</small>';
      }).join("") + '</div>';
  }

  function renderPaidReceipt(order, paymentMethod, message) {
    state.receiptOrder = order;
    state.orderId = order.id || state.orderId;
    showPanel("receipt");
    dialog.showModal();
    const items = Array.isArray(order.items) ? order.items : [];
    const amount = Number(order.payment_amount_kobo ?? order.provider_amount_kobo ?? order.paystack_amount_kobo ?? order.grand_total_kobo ?? 0);
    const reference = order.payment_reference || order.provider_reference || order.paystack_reference || "Verified payment";
    const method = paymentMethod === "wallet" ? "ARFTECH Digital Wallet" : "Paystack";
    const receiptRoutes = Array.isArray(order.delivery_quote_snapshot?.routeBreakdown) ? order.delivery_quote_snapshot.routeBreakdown : [];
    const receiptDeliveryRows = receiptRoutes.length > 1
      ? receiptRoutes.map(route => '<div><span>Delivery — ' + escapeHTML(route.dispatchState || "Dispatch centre") + '</span><strong>' + money(route.amountKobo) + '</strong></div>').join("")
      : '<div><span>Delivery</span><strong>' + (Number(order.delivery_total_kobo || 0) === 0 ? "FREE" : money(order.delivery_total_kobo)) + '</strong></div>';
    $("[data-receipt-content]").innerHTML =
      '<div><span>Order number</span><strong>' + escapeHTML(order.order_number || order.id || state.orderId) + '</strong></div>' +
      '<div><span>Payment method</span><strong>' + method + '</strong></div>' +
      '<div><span>Payment reference</span><strong>' + escapeHTML(reference) + '</strong></div>' +
      items.map(item => '<div><span>' + escapeHTML(item.product_name || item.productName || "Product") + ' × ' + Number(item.quantity || 0) + '</span><strong>' + money(Number(item.line_total_kobo ?? item.lineTotalKobo ?? 0)) + '</strong></div>' + renderReceiptBatchDetails(item.batch_allocations)).join("") +
      '<div><span>Product subtotal</span><strong>' + money(order.subtotal_kobo) + '</strong></div>' +
      receiptDeliveryRows +
      (paymentMethod === "paystack" && Number(order.paystack_fees_kobo || 0) > 0 ? '<div><span>Paystack processing fee</span><strong>' + money(order.paystack_fees_kobo) + '</strong></div>' : '') +
      '<div class="total"><span>Total paid</span><strong>' + money(amount) + '</strong></div>';
    $("[data-receipt-status]").textContent = message || "Payment confirmed. Your receipt is ready to download. An email copy is being processed for you and ARFTECH LIMITED.";
    $("[data-receipt-download]").hidden = false;
    $("[data-receipt-retry]").hidden = true;
  }
  const randomToken = () => {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    let binary = "";
    bytes.forEach(byte => binary += String.fromCharCode(byte));
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  };
  function guestAddressToken() {
    let token = localStorage.getItem("arftech-guest-shipping-address-token");
    if (!/^[A-Za-z0-9_-]{43}$/.test(token || "")) {
      token = randomToken();
      localStorage.setItem("arftech-guest-shipping-address-token", token);
    }
    return token;
  }

  const request = async (path, options = {}) => {
    if (!apiBase) throw new Error("The ARFTECH payment service address is not configured.");
    const method = String(options.method || "GET").toUpperCase();
    // Bound read-only requests so a weak mobile connection cannot leave checkout
    // waiting forever. Never time out or automatically retry payment/order mutations:
    // their server-side outcome may be unknown after a dropped connection.
    const readOnly = method === "GET" || method === "HEAD";
    const controller = readOnly && typeof AbortController === "function" ? new AbortController() : null;
    let timedOut = false;
    const timeout = controller ? setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 18000) : null;
    try {
      const response = await fetch(apiBase + path, {
        ...options,
        ...(controller ? { signal: controller.signal } : {}),
        headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...(state.customerToken ? { Authorization: "Bearer " + state.customerToken } : {}), ...((state.accessToken && (path === "/api/store/guest-checkout" || path.startsWith("/api/store/guest-orders/"))) ? { "X-Guest-Order-Access": state.accessToken } : {}), ...(options.headers || {}) },
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || data.error || "Checkout service is temporarily unavailable (HTTP " + response.status + ").");
      return data;
    } catch (error) {
      if (timedOut) throw new Error("The connection is taking longer than expected. Your order and payment have not been changed. Please try again.");
      throw error;
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  };


  const activeCheckoutItems = () => state.checkoutItems || state.cart;
  function effectiveUnitPrice(item) {
    const quantity=Number(item.quantity||1),tiers=Array.isArray(item.pricingTiers)?item.pricingTiers:[];
    const tier=tiers.filter(t=>Number(t.minimumQuantity)<=quantity&&(t.maximumQuantity==null||Number(t.maximumQuantity)>=quantity))
      .sort((a,b)=>Number(b.minimumQuantity)-Number(a.minimumQuantity))[0];
    const price=tier?Number(tier.unitPrice):Number(item.price);
    return Number.isFinite(price)&&price>0?price:Number(item.price);
  }
  function renderCart() {
    const checkoutItems = activeCheckoutItems();
    // The catalogue cart badge reflects the persistent cart, not a temporary direct-checkout selection.
    const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
    cartButton.textContent = "Cart (" + count + ")";
    cartButton.disabled = count === 0 || !checkoutModes.available;
    cartButton.setAttribute("aria-label", "Open shopping cart with " + count + " items");
    const lines = checkoutItems.map(item => {
      const cartActions = '<span class="store-cart-actions">' +
        '<button type="button" data-cart-minus="' + escapeHTML(item.id) + '" aria-label="Decrease ' + escapeHTML(item.name) + ' quantity" ' + (item.quantity <= (item.minimumOrder || 1) ? 'disabled' : '') + '>−</button>' +
        '<output aria-label="Quantity">' + item.quantity + '</output>' +
        '<button type="button" data-cart-plus="' + escapeHTML(item.id) + '" aria-label="Increase ' + escapeHTML(item.name) + ' quantity" ' + (item.quantity >= Math.min(item.stock, item.maximumOrder || item.stock) ? 'disabled' : '') + '>+</button>' +
        '<button type="button" data-cart-remove="' + escapeHTML(item.id) + '">Remove</button></span>';
      const unitPrice = effectiveUnitPrice(item);
      const activeTier = (Array.isArray(item.pricingTiers) ? item.pricingTiers : [])
        .filter(t => Number(t.minimumQuantity) <= Number(item.quantity) &&
          (t.maximumQuantity == null || Number(t.maximumQuantity) >= Number(item.quantity)))
        .sort((a,b) => Number(b.minimumQuantity) - Number(a.minimumQuantity))[0];
      const priceBasis = activeTier
        ? 'Command Centre quantity price · ' + Number(activeTier.minimumQuantity) +
          (activeTier.maximumQuantity == null ? '+ units' : '–' + Number(activeTier.maximumQuantity) + ' units') +
          ' · ' + money(Math.round(unitPrice * 100)) + ' each'
        : money(Math.round(unitPrice * 100)) + ' each';
      return '<div class="store-cart-line"><div class="store-cart-item-copy"><strong>' + escapeHTML(item.name) + '</strong>' +
        '<small class="store-cart-quantity">' + escapeHTML(priceBasis) + '</small><b class="store-cart-line-total">' + money(Math.round(unitPrice * 100) * item.quantity) + '</b></div>' + cartActions + '</div>';
    }).join("");
    const subtotal = checkoutItems.reduce((sum, item) => sum + Math.round(effectiveUnitPrice(item) * 100) * item.quantity, 0);
    $("[data-checkout-product]").innerHTML = lines
      ? lines + '<div class="store-cart-line store-cart-subtotal"><strong>Cart subtotal</strong><strong>' + money(subtotal) + '</strong></div>'
      : "Your cart is empty.";
    $("[data-continue-checkout]").disabled = !checkoutItems.length || Boolean(state.orderId);
  }
  dialog.addEventListener("click", event => {
    const plus = event.target.closest("[data-cart-plus]");
    const minus = event.target.closest("[data-cart-minus]");
    const remove = event.target.closest("[data-cart-remove]");
    const id = plus?.dataset.cartPlus || minus?.dataset.cartMinus || remove?.dataset.cartRemove;
    if (!id) return;
    if (state.orderId) { status("Your order is already prepared. Complete or allow that checkout to expire before changing the cart."); return; }
    const item = activeCheckoutItems().find(entry => entry.id === id);
    if (!item) return;
    if (remove) {
      if (state.checkoutItems) state.checkoutItems = state.checkoutItems.filter(entry => entry.id !== id);
      else state.cart = state.cart.filter(entry => entry.id !== id);
    }
    else if (plus && item.quantity < Math.min(item.stock, item.maximumOrder || item.stock)) item.quantity += 1;
    else if (minus && item.quantity > (item.minimumOrder || 1)) {
      item.quantity -= 1;
    }
    renderCart();
    status(activeCheckoutItems().length ? "Cart updated. Review quantities before continuing." : "Your cart is empty. Add products from the catalogue.");
  });
  cartButton.addEventListener("click", () => {
    if (state.orderId) {
      showPanel(state.receiptOrder ? "receipt" : "quote");
      dialog.showModal();
      status("You already have an order in progress. Continue reviewing that order here; a second order will not be started until it is resolved.");
      return;
    }
    if (!checkoutModes.available || !state.cart.length) return;
    state.checkoutItems = null;
    state.product = state.cart[0];
    renderCart();
    showPanel("cart");
    dialog.showModal();
  });


  // Paystack callback includes store_order so this capability-bound receipt can be restored.
  async function verifyReturnedGuestPayment() {
    const params = new URLSearchParams(window.location.search);
    const returnedOrderId = params.get("store_order") || state.orderId || sessionStorage.getItem("arftech-last-store-receipt-order");
    if (!returnedOrderId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(returnedOrderId)) return;
    sessionStorage.setItem("arftech-last-store-receipt-order", returnedOrderId);
    const token = localStorage.getItem("arftech-guest-order-" + returnedOrderId) || sessionStorage.getItem("arftech-guest-order-" + returnedOrderId);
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
      // A stale callback reference must not trap the customer in a receipt modal
      // or block a fresh checkout. The original paid order remains protected
      // server-side and must never be charged again from this browser session.
      state.orderId = null;
      state.accessToken = null;
      sessionStorage.removeItem("arftech-last-store-receipt-order");
      message.textContent = "We could not restore the secure session for the previous order. Do not pay again for that order. You can close this message and start a new order; contact info@arftech.com.ng with reference " + returnedOrderId + " if you need help.";
      retry.hidden = true;
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("store_order");
      cleanUrl.searchParams.delete("reference");
      cleanUrl.searchParams.delete("trxref");
      window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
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
        items.map(item => '<div><span>' + escapeHTML(item.product_name || "Product") + ' × ' + Number(item.quantity || 0) + '</span><strong>' + money(Number(item.line_total_kobo || 0)) + '</strong></div>' + renderReceiptBatchDetails(item.batch_allocations)).join("") +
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
  async function verifyReturnedWalletReceipt() {
    const params = new URLSearchParams(window.location.search);
    const orderNumber = params.get("wallet_receipt");
    if (!orderNumber || !/^ARF-[A-Z0-9-]{8,40}$/i.test(orderNumber)) return;
    showPanel("receipt");
    dialog.showModal();
    $("[data-receipt-download]").hidden = true;
    $("[data-receipt-status]").textContent = "Loading your verified ARFTECH Wallet receipt…";
    try {
      state.customerToken = await getCustomerToken();
      const result = await request("/api/customer/orders/" + encodeURIComponent(orderNumber) + "/store-checkout");
      const order = result.order || {};
      if (order.payment_status !== "paid" || String(order.payment_method || order.payment_provider).toLowerCase() !== "wallet") {
        throw new Error("A confirmed ARFTECH Wallet payment receipt was not found for this order.");
      }
      state.orderId = order.id;
      renderPaidReceipt(order, "wallet", "Your ARFTECH Wallet payment is confirmed. Download your receipt below. The payment confirmation email is being processed.");
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("wallet_receipt");
      window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    } catch (error) {
      $("[data-receipt-status]").textContent = error.message || "We could not load this Wallet receipt. Sign in to the customer account that paid for the order and try again.";
      $("[data-receipt-retry]").hidden = true;
    }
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
  function releaseCompletedOrderForNextPurchase() {
    if (state.receiptOrder?.payment_status !== "paid") return false;
    stopPolling();
    state.orderId = null;
    state.accessToken = null;
    state.guestIdempotencyKey = null;
    state.checkoutItems = null;
    state.product = null;
    state.cart = [];
    state.walletIdempotencyKey = null;
    state.receiptOrder = null;
    sessionStorage.removeItem("arftech-last-store-receipt-order");
    renderCart();
    showPanel("cart");
    return true;
  }
  $("[data-receipt-close]").addEventListener("click", () => {
    stopPolling();
    releaseCompletedOrderForNextPurchase();
    sessionStorage.removeItem("arftech-last-store-receipt-order");
    dialog.close();
  });

  let checkoutCloseInFlight = false;
  const close = () => {
    if (checkoutCloseInFlight) return;
    stopPolling();
    if (state.receiptOrder?.payment_status === "paid") {
      releaseCompletedOrderForNextPurchase();
    } else if (state.orderId && state.accessToken) {
      // Dismiss the checkout immediately. Keep the order capability in memory
      // until the server confirms cancellation, so a second order cannot race
      // the reservation release.
      checkoutCloseInFlight = true;
      const orderId = state.orderId;
      const closeButton = $(".store-checkout-close");
      if (closeButton) closeButton.disabled = true;
      showPanel("cart");
      dialog.close();
      void request("/api/store/guest-orders/" + encodeURIComponent(orderId) + "/cancel", {
        method: "POST", body: "{}"
      }).then(() => {
        sessionStorage.removeItem("arftech-guest-order-" + orderId);
        localStorage.removeItem("arftech-guest-order-" + orderId);
        if (state.orderId === orderId) {
          state.orderId = null;
          state.accessToken = null;
          state.guestIdempotencyKey = null;
          state.checkoutItems = null;
          state.product = null;
          state.walletIdempotencyKey = null;
          state.receiptOrder = null;
          $("[data-order-totals]").innerHTML = "";
          $("[data-final-payment]").hidden = true;
          $("[data-accept-quote]").hidden = true;
          renderCart();
        }
        window.dispatchEvent(new Event("arftech:catalogue-refresh"));
      }).catch(() => {
        // The order remains protected and can be reopened from the cart.
        // Avoid exposing API/error wording in the customer-facing Store UI.
        showCartFeedback("Your current order is still active. Open your cart to continue.", "warning");
        if (closeButton) closeButton.disabled = false;
      }).finally(() => {
        if (closeButton) closeButton.disabled = false;
        checkoutCloseInFlight = false;
      });
      return;
    } else {
      state.checkoutItems = null;
      renderCart();
      showPanel("cart");
    }
    dialog.close();
    window.dispatchEvent(new Event("arftech:catalogue-refresh"));
    checkoutCloseInFlight = false;
  };
  $(".store-checkout-close").addEventListener("click", () => { void close(); });
  dialog.addEventListener("click", event => { if (event.target === dialog) void close(); });
  dialog.addEventListener("cancel", event => { event.preventDefault(); void close(); });

  productRoot.addEventListener("click", event => {
    const directButton = event.target.closest("[data-checkout-direct-id]");
    const button = directButton || event.target.closest(".store-cart-icon-button, .store-pay-button");
    if (!button || button.disabled) return;
    event.preventDefault();
    if (!checkoutModes.available && directButton) { status("Secure checkout is reconnecting. Your product is eligible, but no order or payment can start until the checkout service confirms availability."); return; }
    if (state.orderId) {
      showPanel(state.receiptOrder ? "receipt" : "quote");
      dialog.showModal();
      status("Your previous order is still in progress. Continue that checkout here before starting another order.");
      showCartFeedback("You have an order in progress. Reopen it to continue.", "warning");
      return;
    }
    const card = button.closest(".store-product-card");
    let pricingTiers=[];
    try{const parsed=JSON.parse(button.dataset.checkoutTiers||"[]");if(Array.isArray(parsed))pricingTiers=parsed;}catch{}
    const product = {
      id: directButton ? button.dataset.checkoutDirectId : button.dataset.checkoutId,
      name: button.dataset.checkoutName || card?.querySelector("h3")?.textContent?.trim() || "Selected product",
      price: Number(button.dataset.checkoutPrice || 0),
      stock: Number(button.dataset.checkoutStock || 0),
      minimumOrder: Math.max(1, Number(button.dataset.checkoutMinimum || 1)),
      maximumOrder: Number(button.dataset.checkoutMaximum || 0) || null,
      pricingTiers
    };
    if (!/^[0-9a-f-]{36}$/i.test(product.id) || !Number.isFinite(product.price) || product.price <= 0 || product.stock < 1) {
      status("This product is not currently eligible for checkout.");
      return;
    }
    if (product.stock < product.minimumOrder) { status("This product does not currently have enough stock to meet its minimum order of " + product.minimumOrder + "."); return; }
    if (directButton) {
      state.checkoutItems = [{ ...product, quantity: product.minimumOrder }];
      state.product = product;
      renderCart();
      showPanel("cart");
      dialog.showModal();
      return;
    }
    state.checkoutItems = null;
    const existing = state.cart.find(item => item.id === product.id);
    if (existing) {
      if (existing.quantity >= Math.min(product.stock, product.maximumOrder || product.stock)) {
        const message = "The available stock limit for " + product.name + " has been reached.";
        status(message);
        showCartFeedback(message, "warning");
        return;
      }
      existing.quantity += 1;
    } else {
      if (state.cart.length >= 20) {
        const message = "Your cart can contain up to 20 different products. Remove an item before adding another.";
        status(message);
        showCartFeedback(message, "warning");
        return;
      }
      state.cart.push({ ...product, quantity: product.minimumOrder });
    }
    renderCart();
    button.classList.add("store-cart-added");
    setTimeout(() => button.classList.remove("store-cart-added"), 650);
    showCartFeedback("✓ Added to basket · " + product.name);
    status(product.name + " added to your cart.");
  });


  async function requestAutomaticDeliveryQuote(serviceLevel, checkoutType) {
    if (state.deliveryAddressChanged) return;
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
      message.textContent = serviceLevel === "normal"
        ? "Your Normal delivery charge has been calculated from the dispatch centre and destination. Review the delivery breakdown and final total before payment."
        : "Delivery quote calculated. Review the amount and accept before payment.";
      buttons.forEach(selector => {
        const button = $(selector);
        if (button) button.disabled = serviceLevel === "normal" && selector.includes("normal");
      });
      if (checkoutType === "wallet") pollAuthenticatedQuote(); else pollOrderQuote();
    } catch (error) {
      message.textContent = error.message === "delivery_route_unconfigured"
        ? "Delivery pricing for this destination is not configured yet. No payment was taken. Please contact ARFTECH for assistance."
        : "We couldn’t calculate delivery just now. No payment has been taken. Please try again.";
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

  $("[data-continue-checkout]").addEventListener("click", () => {
    const button = $("[data-continue-checkout]");
    if (!activeCheckoutItems().length || state.orderId || button.disabled) return;
    button.disabled = true;
    void beginSavedAddressCheckout();
  });

  async function beginSavedAddressCheckout() {
    stopPolling();
    state.deliveryAddressChanged = false;
    state.orderId=null; state.accessToken=null; state.guestIdempotencyKey=null;
    showPanel("quote");
    $("[data-order-totals]").innerHTML="";
    $("[data-final-payment]").hidden=true;
    $("[data-accept-quote]").hidden=true;
    $("[data-quote-status]").textContent="Loading your saved delivery address…";
    if (!await prefillCheckoutFromSavedAddress()) {
      $("[data-quote-status]").textContent="Checkout is paused. Update your shipping address from the catalogue, then select Checkout again.";
      $("[data-continue-checkout]").disabled = false;
      return;
    }
    sessionStorage.removeItem("arftech-last-store-receipt-order");
    const items=activeCheckoutItems();
    if (!items.length || items.some(item=>!/^[0-9a-f-]{36}$/i.test(item.id)||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>100000000)) {
      status("Your cart is empty or contains an invalid product or quantity.");
      $("[data-continue-checkout]").disabled = false;
      return;
    }
    const a=state.savedShippingAddress;
    const customer={fullName:String(a.shipping_recipient_name??a.recipient??"").trim(),phone:String(a.shipping_phone_number??a.phone??"").trim(),email:String(a.email??"").trim()};
    const fulfilment={method:"delivery",address:String(a.shipping_address_line1??a.line1??"").trim(),city:String(a.shipping_city??a.city??"").trim(),state:String(a.shipping_state??a.state??"").trim(),lga:String(a.shipping_lga??a.lga??"").trim(),postcode:String(a.shipping_postal_code??a.postalCode??"").trim(),deliveryNote:String(a.shipping_delivery_note??a.deliveryNote??"").trim()};
    if (!customer.fullName||!customer.phone||!customer.email||!fulfilment.address||!fulfilment.city||!fulfilment.state||!fulfilment.lga) {
      status("Your saved shipping address is incomplete. Update it from the catalogue. No order was created.");
      $("[data-continue-checkout]").disabled = false;
      return;
    }
    status("Preparing your order using your saved shipping address…");
    try {
      state.accessToken ||= randomToken(); state.guestIdempotencyKey ||= crypto.randomUUID();
      const result=await request("/api/store/guest-checkout",{method:"POST",headers:{"X-Guest-Order-Access":state.accessToken},body:JSON.stringify({paymentMethod:"paystack",idempotencyKey:state.guestIdempotencyKey,items:items.map(item=>({productId:item.id,quantity:item.quantity})),customer,fulfilment})});
      state.orderId=result.order.id;
      localStorage.setItem("arftech-guest-order-"+state.orderId,state.accessToken);
      sessionStorage.setItem("arftech-guest-order-"+state.orderId,state.accessToken);
      const subtotal=Number(result.order.subtotal_kobo||0);
      $("[data-order-totals]").innerHTML="<div><span>Product subtotal</span><strong>"+money(subtotal)+"</strong></div><div><span>Delivery</span><strong>Awaiting quote</strong></div><div class='total'><span>Final total</span><strong>Pending delivery quote</strong></div>";
      status("Order "+result.order.order_number+" is prepared. ARFTECH is calculating the delivery total.");
      requestAutomaticDeliveryQuote("normal","guest");
    } catch(error) {
      status(error.message||"We could not prepare this order. No payment was taken.");
      $("[data-quote-status]").textContent="Order preparation failed. Retry Checkout; no payment was started.";
      $("[data-continue-checkout]").disabled = false;
    }
  }
  $("[data-checkout-edit-address]").addEventListener("click",()=>{dialog.close();addressButton.click();});

  async function pollOrderQuote() {
    if (state.deliveryAddressChanged || !state.orderId || !state.accessToken) return;
    try {
      const result = await request("/api/store/guest-orders/" + encodeURIComponent(state.orderId));
      const order = result.order || {};
      const subtotal = Number(order.subtotal_kobo || 0);
      const quote = { status: order.delivery_quote_status, amount_kobo: order.delivery_quote_amount_kobo, provider: order.delivery_quote_provider, service_level: order.delivery_quote_service_level, delivery_window: order.delivery_quote_window, free_delivery_coverage: Array.isArray(order.free_delivery_coverage) ? order.free_delivery_coverage : [] };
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
        const routeBreakdown = Array.isArray(order.delivery_quote_snapshot?.routeBreakdown) ? order.delivery_quote_snapshot.routeBreakdown : [];
        const deliveryRows = routeBreakdown.length > 1
          ? routeBreakdown.map(route => "<div><span>Delivery — " + escapeHTML(route.dispatchState || "Dispatch centre") + "</span><strong>" + money(route.amountKobo) + "</strong></div>").join("")
          : "<div><span>Delivery</span><strong>" + (freeShipping ? "FREE" : money(quote.amount_kobo)) + "</strong></div>";
        const deliveryServiceLabel = quote.service_level === "fast" ? "Fast delivery" : quote.service_level === "normal" ? "Normal delivery" : "";
        const deliveryEstimateRow = (deliveryServiceLabel ? "<div><span>Delivery service</span><strong>" + deliveryServiceLabel + "</strong></div>" : "") + (quote.delivery_window ? "<div><span>Estimated delivery</span><strong>" + escapeHTML(quote.delivery_window) + "</strong></div>" : "");
        $("[data-order-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div>" + deliveryRows + deliveryEstimateRow + "<div class='total'><span>Final total</span><strong>" + money(subtotal + Number(quote.amount_kobo)) + "</strong></div>";
        const deliveryOptions = $("[data-quote-panel] .store-checkout-delivery-options");
        if (deliveryOptions) deliveryOptions.hidden = freeShipping;
        const coverageLabels = (quote.free_delivery_coverage || []).map(coverage => {
          if (coverage.scope === "country") return "all of " + (coverage.country || "Nigeria");
          if (coverage.scope === "states") return (coverage.states || []).join(", ");
          if (coverage.scope === "lgas") return Object.entries(coverage.lgas || {}).map(([state, lgas]) => state + " (" + lgas.join(", ") + ")").join("; ");
          return "";
        }).filter(Boolean);
        const coverageText = [...new Set(coverageLabels)].join("; ");
        $("[data-quote-status]").textContent = freeShipping
          ? "Free delivery applies to this order within " + (coverageText || "the configured coverage area") + ". No delivery fee applies; only your delivery information is required."
          : (coverageText
            ? "Free delivery for this product is limited to " + coverageText + ". Your delivery address is outside that coverage, so the applicable paid delivery charge applies."
            : "This order is not eligible for free delivery at the delivery address provided. The applicable paid delivery charge applies.") + " Review the final total and accept before continuing.";
        $("[data-accept-quote]").textContent = "Confirm delivery total ↗";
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
      $("[data-quote-status]").textContent = "ARFTECH’s delivery team is confirming the Normal delivery fee and ETA for your route. We’ll update this order when the quote is ready. No payment has been initiated.";
      state.pollTimer = setTimeout(pollOrderQuote, 7000);
    } catch {
      $("[data-quote-status]").textContent = "We’re still checking your delivery total. No payment has been started. We’ll try again automatically.";
      state.pollTimer = setTimeout(pollOrderQuote, 12000);
    }
  }

  $("[data-accept-quote]").addEventListener("click", async () => {
    if (state.deliveryAddressChanged) return;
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
      const acceptedRoutes = Array.isArray(order.delivery_quote_snapshot?.routeBreakdown) ? order.delivery_quote_snapshot.routeBreakdown : [];
      const acceptedDeliveryRows = acceptedRoutes.length > 1
        ? acceptedRoutes.map(route => "<div><span>Delivery — " + escapeHTML(route.dispatchState || "Dispatch centre") + "</span><strong>" + money(route.amountKobo) + "</strong></div>").join("")
        : "<div><span>Delivery</span><strong>" + (delivery === 0 ? "FREE" : money(delivery)) + "</strong></div>";
      $("[data-order-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div>" + acceptedDeliveryRows + "<div class='total'><span>Final total</span><strong>" + money(total) + "</strong></div>";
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
    if (state.deliveryAddressChanged) return;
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

  async function getCustomerToken() {
    const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
    const { createInternalNeonAuth } = await import("https://esm.sh/@neondatabase/auth@latest?bundle");
    if (typeof createInternalNeonAuth !== "function") throw new Error("The secure customer sign-in client could not be loaded.");
    const auth = createInternalNeonAuth(AUTH_URL);
    const token = await auth.getJWTToken();
    if (typeof token !== "string" || !token) throw new Error("Please sign in to your ARFTECH customer account before using Wallet checkout.");
    return token;
  }

  let pendingWalletPayment = null;
  function resetWalletButton() {
    const button = $("[data-final-wallet]");
    button.disabled = false;
    button.innerHTML = "<span><strong>Pay with ARFTECH Digital Wallet</strong><small>Sign in to use your Wallet balance</small></span><b>↗</b>";
  }
  walletConfirmDialog.querySelectorAll("[data-wallet-cancel]").forEach(cancelButton => cancelButton.addEventListener("click", () => {
    if (pendingWalletPayment?.processing) return;
    walletConfirmDialog.close();
    pendingWalletPayment = null;
    resetWalletButton();
    $("[data-final-payment-status]").textContent = "Wallet payment cancelled. No money was deducted.";
    status("Wallet payment cancelled. No debit was made.");
  }));
  walletConfirmDialog.addEventListener("cancel", event => {
    if (pendingWalletPayment?.processing) { event.preventDefault(); return; }
    pendingWalletPayment = null;
    resetWalletButton();
    $("[data-final-payment-status]").textContent = "Wallet payment cancelled. No money was deducted.";
    status("Wallet payment cancelled. No debit was made.");
  });
  async function startWalletPayment() {
    if (state.deliveryAddressChanged) return;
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
      let order;
      let alreadyClaimed = false;
      try {
        order = (await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/store-checkout")).order;
        alreadyClaimed = true;
      } catch {
        order = (await request("/api/store/guest-orders/" + encodeURIComponent(state.orderId), {
          headers: { "X-Guest-Order-Access": state.accessToken }
        })).order;
      }
      order = order || {};
      const total = Number(order.grand_total_kobo || 0);
      if (!Number.isSafeInteger(total) || total <= 0 || order.delivery_quote_status !== "accepted") {
        throw new Error("The accepted order total could not be verified. No Wallet debit was made.");
      }
      const wallet = await request("/api/customer/wallet");
      const balance = Number(wallet.wallet?.balance_kobo || 0);
      $("[data-final-payment-status]").textContent = "Available Wallet balance: " + money(balance) + " · Order total: " + money(total);
      if (!Number.isSafeInteger(balance) || balance < total) {
        if (alreadyClaimed) $("[data-final-paystack]").hidden = true;
        status(alreadyClaimed
          ? "Your ARFTECH Digital Wallet balance is insufficient. No debit was made. Add funds, then retry Wallet payment on this same order."
          : "Your ARFTECH Digital Wallet balance is insufficient. No order ownership was changed and no debit was made. Add funds or choose Paystack.");
        resetWalletButton();
        return;
      }
      pendingWalletPayment = { order, total, balance, alreadyClaimed, processing: false };
      walletConfirmDialog.querySelector("[data-wallet-confirm-summary]").innerHTML =
        '<div><span>Order</span><strong>' + escapeHTML(order.order_number || state.orderId) + '</strong></div>' +
        '<div><span>Order total</span><strong>' + money(total) + '</strong></div>' +
        '<div><span>Available Wallet balance</span><strong>' + money(balance) + '</strong></div>' +
        '<div class="total"><span>Balance after payment</span><strong>' + money(balance - total) + '</strong></div>';
      walletConfirmDialog.querySelector("[data-wallet-confirm-note]").textContent = "Confirm only if you agree to deduct " + money(total) + " from your ARFTECH Digital Wallet. Cancel will not debit your Wallet.";
      walletConfirmDialog.querySelector("[data-wallet-confirm]").disabled = false;
      walletConfirmDialog.showModal();
      button.textContent = "Awaiting your confirmation…";
    } catch (error) {
      status(error.message || "Wallet payment could not be prepared. No debit was made.");
      resetWalletButton();
    }
  }
  async function confirmWalletPayment() {
    if (state.deliveryAddressChanged) return;
    const pending = pendingWalletPayment;
    if (!pending || pending.processing) return;
    pending.processing = true;
    const confirmButton = walletConfirmDialog.querySelector("[data-wallet-confirm]");
    confirmButton.disabled = true;
    confirmButton.textContent = "Processing payment…";
    walletConfirmDialog.querySelectorAll("[data-wallet-cancel]").forEach(button => { button.disabled = true; });
    try {
      let order = pending.order;
      if (!pending.alreadyClaimed) {
        const claim = await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/wallet/claim-guest", {
          method: "POST", body: "{}", headers: { "X-Guest-Order-Access": state.accessToken }
        });
        order = claim.order || order;
      }
      state.walletIdempotencyKey ||= sessionStorage.getItem("arftech-wallet-order-key-" + state.orderId) || crypto.randomUUID().replaceAll("-", "");
      sessionStorage.setItem("arftech-wallet-order-key-" + state.orderId, state.walletIdempotencyKey);
      const payment = await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/wallet/confirm", {
        method: "POST", body: JSON.stringify({ confirm: true, idempotencyKey: state.walletIdempotencyKey })
      });
      sessionStorage.removeItem("arftech-pending-wallet-order");
      sessionStorage.removeItem("arftech-wallet-order-key-" + state.orderId);
      sessionStorage.setItem("arftech-last-wallet-store-order", order.order_number || state.orderId);
      walletConfirmDialog.close();
      pendingWalletPayment = null;
      let receiptOrder;
      try {
        receiptOrder = (await request("/api/customer/orders/" + encodeURIComponent(state.orderId) + "/store-checkout")).order;
      } catch {
        receiptOrder = { ...order, id: state.orderId, order_number: order.order_number, payment_status: "paid",
          payment_method: "wallet", payment_reference: order.payment_reference || "ARFTECH Wallet transaction",
          payment_amount_kobo: pending.total, grand_total_kobo: pending.total, subtotal_kobo: order.subtotal_kobo,
          delivery_total_kobo: order.delivery_total_kobo, stock_commit_status: payment.payment?.stockSettlement || "processing" };
      }
      receiptOrder.payment_status = "paid";
      receiptOrder.payment_method = "wallet";
      receiptOrder.payment_amount_kobo = receiptOrder.payment_amount_kobo || pending.total;
      receiptOrder.payment_reference = receiptOrder.payment_reference || order.payment_reference || "ARFTECH Wallet transaction";
      receiptOrder.stock_commit_status = payment.payment?.stockSettlement || receiptOrder.stock_commit_status || "processing";
      const emailMessage = Number(payment.receiptEmails?.dispatched || 0) >= 2
        ? "Email receipts have been sent to you and ARFTECH LIMITED."
        : "Email receipts have been queued for you and ARFTECH LIMITED.";
      renderPaidReceipt(receiptOrder, "wallet",
        "Wallet payment confirmed. Your receipt is ready to download. " + emailMessage + " Stock settlement: " + receiptOrder.stock_commit_status + ".");
      $("[data-final-payment]").hidden = true;
      $("[data-final-payment-status]").textContent = "Wallet payment confirmed.";
      $("[data-final-wallet]").textContent = "Wallet payment confirmed";
      status("Payment successful. Order " + (receiptOrder.order_number || state.orderId) + " is confirmed.");
    } catch (error) {
      walletConfirmDialog.close();
      pendingWalletPayment = null;
      status(error.message || "Wallet payment could not be confirmed. Check this same order before trying again.");
      resetWalletButton();
    } finally {
      walletConfirmDialog.querySelectorAll("[data-wallet-cancel]").forEach(button => { button.disabled = false; });
      confirmButton.disabled = false;
      confirmButton.textContent = "Confirm payment";
    }
  }
  walletConfirmDialog.querySelector("[data-wallet-confirm]").addEventListener("click", confirmWalletPayment);
  $("[data-final-wallet]").addEventListener("click", startWalletPayment);

  // Paystack returns to store.html?store_order=...; verify with the session capability.
  verifyReturnedGuestPayment();
  void verifyReturnedWalletReceipt();

  // Resume the same prepared order after customer sign-in.
  const pendingWalletOrder = sessionStorage.getItem("arftech-pending-wallet-order");
  if (pendingWalletOrder && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pendingWalletOrder)) {
    state.orderId = pendingWalletOrder;
    state.accessToken = sessionStorage.getItem("arftech-guest-order-" + pendingWalletOrder);
    if (state.accessToken) {
      showPanel("quote");
      dialog.showModal();
      void (async () => {
        try {
          try { state.customerToken = await getCustomerToken(); }
          catch {
            window.location.assign("account.html?returnTo=store");
            return;
          }
          let order;
          try {
            order = (await request("/api/customer/orders/" + encodeURIComponent(pendingWalletOrder) + "/store-checkout")).order;
          } catch {
            order = (await request("/api/store/guest-orders/" + encodeURIComponent(pendingWalletOrder), { headers: { "X-Guest-Order-Access": state.accessToken } })).order;
          }
          order = order || {};
          const subtotal = Number(order.subtotal_kobo || 0);
          const delivery = Number(order.delivery_total_kobo || 0);
          const total = Number(order.grand_total_kobo || 0);
          if (order.delivery_quote_status !== "accepted" || !Number.isSafeInteger(total) || total <= 0) {
            throw new Error("The saved order total is no longer accepted. Please contact ARFTECH before starting another checkout.");
          }
          const restoredRoutes = Array.isArray(order.delivery_quote_snapshot?.routeBreakdown) ? order.delivery_quote_snapshot.routeBreakdown : [];
          const restoredDeliveryRows = restoredRoutes.length > 1
            ? restoredRoutes.map(route => "<div><span>Delivery — " + escapeHTML(route.dispatchState || "Dispatch centre") + "</span><strong>" + money(route.amountKobo) + "</strong></div>").join("")
            : "<div><span>Delivery</span><strong>" + (delivery === 0 ? "FREE" : money(delivery)) + "</strong></div>";
          $("[data-order-totals]").innerHTML = "<div><span>Product subtotal</span><strong>" + money(subtotal) + "</strong></div>" + restoredDeliveryRows + "<div class='total'><span>Final total</span><strong>" + money(total) + "</strong></div>";
          $("[data-final-payment]").hidden = false;
          $("[data-final-paystack]").hidden = true;
          $("[data-final-wallet]").hidden = false;
          $("[data-quote-status]").textContent = "Your prepared order is restored. Connecting your ARFTECH Digital Wallet…";
          await startWalletPayment();
        } catch (error) {
          status(error.message || "We could not restore the prepared Wallet order. Do not start another checkout.");
        }
      })();
    } else {
      status("Your secure guest checkout session could not be restored. Do not create another payment; contact ARFTECH with order reference " + pendingWalletOrder + ".");
    }
  }
  sessionStorage.removeItem("arftech-wallet-store-product");
})();