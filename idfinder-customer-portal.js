const root = document.querySelector("#idfinder-customer");
if (root) {
  const catalogueNode = root.querySelector("#idfinder-catalogue");
  const policyStatus = root.querySelector("#idfinder-policy-status");
  const noticeNode = root.querySelector("#idfinder-notice");
  const historyNode = root.querySelector("#idfinder-history");
  const refreshButton = root.querySelector("#idfinder-refresh");

  function money(kobo, currency = "NGN") {
    const amount = Number(kobo);
    if (!Number.isSafeInteger(amount) || amount < 0) return "Price unavailable";
    return new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount / 100);
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }
  function renderCatalogue(data) {
    catalogueNode.replaceChildren();
    const services = Array.isArray(data?.services) ? data.services : [];
    if (!services.length) {
      catalogueNode.append(element("div", "dash-empty", "Approved verification prices are temporarily unavailable."));
      return;
    }
    for (const quote of services) {
      const label = quote.service === "nin"
        ? (quote.ninType === "prem" ? "NIN Premium verification" : "NIN Non-premium verification")
        : quote.service === "bvn" ? "BVN verification" : "Identity verification";
      const card = element("article", "account-order");
      const head = element("div", "account-order-head");
      head.append(element("strong", "", label), element("span", "order-status", money(quote.customerPriceKobo, quote.currency)));
      card.append(head, element("p", "", "Approved customer price • " + Number(quote.markupPercent || 0) + "% markup"));
      catalogueNode.append(card);
    }
    catalogueNode.append(element("p", "account-legal", "Other identity services are not listed until their exact supplier operation and approved customer price are verified."));
  }
  function renderHistory(data) {
    historyNode.replaceChildren();
    const requests = Array.isArray(data?.requests) ? data.requests : [];
    if (!requests.length) {
      historyNode.append(element("div", "dash-empty", "You have no identity service requests yet."));
      return;
    }
    for (const request of requests) {
      const card = element("article", "account-order");
      const head = element("div", "account-order-head");
      const service = request.service === "nin" ? "NIN verification" : request.service === "bvn" ? "BVN verification" : "Identity service";
      head.append(element("strong", "", service), element("span", "order-status", String(request.state || request.status || "unknown").replaceAll("_", " ")));
      card.append(head);
      const date = request.created_at || request.createdAt;
      if (date) {
        const parsed = new Date(date);
        card.append(element("p", "", Number.isNaN(parsed.getTime()) ? "Submitted date unavailable" : "Created " + parsed.toLocaleString()));
      }
      card.append(element("p", "", "Request reference: " + String(request.request_id || request.requestId || "Available in support records")));
      historyNode.append(card);
    }
  }
  async function load() {
    if (typeof window.arftechIdFinderRequest !== "function") {
      policyStatus.textContent = "Secure customer session is not ready. Reopen this account after signing in.";
      return;
    }
    refreshButton.disabled = true;
    policyStatus.textContent = "Checking policy and request availability…";
    try {
      const [catalogue, history, ninConsent, bvnConsent] = await Promise.all([
        window.arftechIdFinderRequest("/api/customer/idfinder/requests?catalogue=verification"),
        window.arftechIdFinderRequest("/api/customer/idfinder/requests?limit=20&offset=0"),
        window.arftechIdFinderRequest("/api/customer/idfinder/consent?service=nin"),
        window.arftechIdFinderRequest("/api/customer/idfinder/consent?service=bvn"),
      ]);
      renderCatalogue(catalogue);
      renderHistory(history);
      const released = ninConsent?.policyReleased === true && bvnConsent?.policyReleased === true;
      policyStatus.textContent = released
        ? "The consent notice is published. Customer request submission remains separately controlled."
        : "Consent policy is pending final review. Customer consent and live submissions are disabled.";
      noticeNode.textContent = ninConsent?.notice || bvnConsent?.notice || "The identity verification notice is not currently available.";
    } catch (error) {
      policyStatus.textContent = "Identity service information is temporarily unavailable. Your wallet and other services are unaffected.";
      catalogueNode.replaceChildren(element("div", "dash-empty", "Could not load approved identity service prices."));
      historyNode.replaceChildren(element("div", "dash-empty", "Could not load identity request history."));
      noticeNode.textContent = "The notice could not be loaded.";
    } finally {
      refreshButton.disabled = false;
    }
  }
  refreshButton?.addEventListener("click", load);
  load();
}
