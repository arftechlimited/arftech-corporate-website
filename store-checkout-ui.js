(() => {
  "use strict";
  const productRoot = document.querySelector("#store-products");
  if (!productRoot) return;

  function activateCheckoutButtons() {
    productRoot.querySelectorAll(".store-pay-button").forEach(button => {
      const price = Number(button.dataset.checkoutPrice);
      const stock = Number(button.dataset.checkoutStock);
      const hasPrice = Number.isFinite(price) && price > 0;
      const hasStock = Number.isSafeInteger(stock) && stock > 0;
      const available = hasPrice && hasStock;
      button.disabled = !available;
      button.textContent = !hasPrice ? "Price on request" : !hasStock ? "Out of stock" : "Checkout";
      button.title = available
        ? "Choose Paystack guest checkout or sign in to use ARFTECH Wallet."
        : !hasPrice ? "Price must be confirmed before checkout." : "This product is currently out of stock.";
      button.setAttribute("aria-disabled", String(!available));
      if (available) button.setAttribute("aria-label", "Checkout " + (button.dataset.checkoutName || "selected product"));
      else button.setAttribute("aria-label", button.textContent);
    });
  }

  const dialog = document.createElement("dialog");
  dialog.className = "store-checkout-dialog";
  dialog.setAttribute("aria-labelledby", "store-checkout-title");
  dialog.innerHTML = `
    <div class="store-checkout-head">
      <div>
        <div class="store-checkout-kicker">ARFTECH / UNIQUE STORE</div>
        <h2 id="store-checkout-title">Choose how to <span style="color:#00a651">checkout.</span></h2>
        <p>Choose the payment route that suits you. You do not need an ARFTECH account to use guest Paystack checkout.</p>
      </div>
      <button class="store-checkout-close" type="button" aria-label="Close checkout options">×</button>
    </div>
    <div class="store-checkout-product" data-checkout-product></div>
    <button class="store-checkout-choice" type="button" data-guest-checkout>
      <span><strong>Continue as guest · Paystack</strong><small>Buy without creating or signing in to an ARFTECH account</small></span><b>↗</b>
    </button>
    <button class="store-checkout-choice" type="button" data-wallet-checkout>
      <span><strong>Pay with ARFTECH Wallet</strong><small>Sign in to your customer account to use your wallet balance</small></span><b>↗</b>
    </button>
    <p class="store-checkout-note">Guest Paystack payment is not active yet. We are completing the secure order and payment connection. No payment will be taken from this screen.</p>
    <p class="store-checkout-status" role="status" aria-live="polite"></p>
  `;
  document.body.append(dialog);

  const close = () => dialog.close();
  dialog.querySelector(".store-checkout-close").addEventListener("click", close);
  dialog.addEventListener("click", event => { if (event.target === dialog) close(); });

  productRoot.addEventListener("click", event => {
    const button = event.target.closest(".store-pay-button");
    if (!button) return;
    event.preventDefault();
    const card = button.closest(".store-product-card");
    const name = card?.querySelector("h3")?.textContent?.trim() || "Selected product";
    dialog.querySelector("[data-checkout-product]").textContent = name;
    dialog.querySelector(".store-checkout-status").textContent = "";
    dialog.showModal();
  });

  dialog.querySelector("[data-guest-checkout]").addEventListener("click", () => {
    dialog.querySelector(".store-checkout-status").textContent =
      "Guest checkout is being connected. You will be able to enter your contact and delivery details and pay directly through Paystack when this connection is complete.";
  });

  dialog.querySelector("[data-wallet-checkout]").addEventListener("click", () => {
    window.location.href = "account.html";
  });

  activateCheckoutButtons();
  new MutationObserver(activateCheckoutButtons).observe(productRoot, { childList: true, subtree: true });
})();
