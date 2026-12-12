/* ARFTECH customer dashboard v6 — place live wallet controls in the agreed first-screen order.
   Moves existing DOM nodes so their original event handlers and payment logic remain intact. */
(() => {
  "use strict";
  const mountWalletSummary = () => {
    const view = document.querySelector("#signed-in-view");
    const target = document.querySelector("#wallet-hero-wallet");
    const wallet = document.querySelector("#wallet");
    if (!view || !target || !wallet) return;

    const balance = document.querySelector("#wallet-balance")?.closest(".dash-stat");
    if (balance && balance.parentElement !== target) {
      balance.classList.add("dashboard-primary-balance");
      target.prepend(balance);
    }

    const fundingPanel = document.querySelector("#wallet-account-panel");
    if (fundingPanel) {
      const addMoney = [...fundingPanel.querySelectorAll("button")]
        .find(button => button.textContent.trim().toLowerCase() === "add money");
      if (addMoney && addMoney.parentElement !== target) {
        addMoney.classList.add("dashboard-add-money");
        addMoney.setAttribute("aria-label", "Add money to your ARFTECH Wallet");
        target.append(addMoney);
      }
    }

    const orderHeading = document.querySelector("#orders .dash-section-head h2");
    if (orderHeading && orderHeading.textContent.trim() === "Recent orders") {
      orderHeading.textContent = "Shopping transaction history";
    }

    const report = document.querySelector(".welcome-report");
    if (report) report.hidden = true;
  };

  const start = () => {
    mountWalletSummary();
    const observer = new MutationObserver(() => mountWalletSummary());
    observer.observe(document.querySelector("#signed-in-view") || document.body, {
      childList: true,
      subtree: true
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
