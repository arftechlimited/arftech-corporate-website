const root = document.querySelector("#idfinder-customer");
if (root) {
  const catalogueNode = root.querySelector("#idfinder-catalogue");
  const policyStatus = root.querySelector("#idfinder-policy-status");
  const noticeNode = root.querySelector("#idfinder-notice");
  const historyNode = root.querySelector("#idfinder-history");
  const refreshButton = root.querySelector("#idfinder-refresh");
  const policyPanel = root.querySelector("#idfinder-policy");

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
      const requestId = request.requestId || request.request_id;
      card.append(element("p", "", "Request reference: " + String(requestId || "Available in support records")));
      if ((request.status === "succeeded" || request.state === "succeeded") && requestId && ["nin", "bvn"].includes(request.service)) {
        const resultButton = element("button", "signout", "View secure result");
        resultButton.type = "button";
        resultButton.addEventListener("click", async () => {
          resultButton.disabled = true;
          resultButton.textContent = "Loading secure result…";
          try {
            const payload = await window.arftechIdFinderRequest(
              "/api/customer/idfinder/results?requestId=" + encodeURIComponent(requestId) +
              "&service=" + encodeURIComponent(request.service)
            );
            const resultPanel = element("div", "dash-stat");
            resultPanel.append(element("strong", "", "Your identity verification result"));
            const fields = payload?.result && typeof payload.result === "object" ? payload.result : {};
            let count = 0;
            for (const [key, value] of Object.entries(fields)) {
              if (["photo", "base64Image", "signature"].includes(key) || value == null) continue;
              resultPanel.append(element("p", "account-legal", key.replace(/([A-Z])/g, " $1") + ": " + String(value)));
              count++;
            }
            if (!count) resultPanel.append(element("p", "account-legal", "No displayable result fields were returned."));
            resultPanel.append(element("p", "account-legal", "For privacy, this result is shown only in your signed-in account."));
            card.append(resultPanel);
            resultButton.remove();
          } catch (error) {
            resultButton.textContent = "Result temporarily unavailable";
            resultButton.disabled = false;
          }
        });
        card.append(resultButton);
      }
      historyNode.append(card);
    }
  }

  function renderConsentControls(consents) {
    root.querySelector("#idfinder-consent-controls")?.remove();
    if (!consents?.nin?.policyReleased || !consents?.bvn?.policyReleased) return;
    const panel = element("div", "dash-stat");
    panel.id = "idfinder-consent-controls";
    panel.append(element("strong", "", "Your identity-service consent"));
    panel.append(element("p", "account-legal", "Consent is optional and applies separately to NIN and BVN verification. It does not submit an identity request or authorize a wallet charge."));
    for (const service of ["nin", "bvn"]) {
      const current = consents[service];
      const row = element("div", "account-order");
      const heading = element("strong", "", service.toUpperCase() + " verification");
      row.append(heading);
      const status = element("p", "account-legal", current.consent?.active ? "Consent is active for the published notice." : "No active consent.");
      row.append(status);
      const action = element("button", "signout", current.consent?.active ? "Withdraw consent" : "I have read the notice and consent");
      action.type = "button";
      const confirmation = document.createElement("input");
      confirmation.type = "checkbox";
      confirmation.id = "idfinder-consent-confirm-" + service;
      confirmation.disabled = Boolean(current.consent?.active);
      const label = element("label", "account-legal", "I have read the identity verification notice and agree to this service processing my submitted information.");
      label.htmlFor = confirmation.id;
      if (!current.consent?.active) row.append(confirmation, label);
      action.disabled = !current.consent?.active;
      action.addEventListener("click", async () => {
        if (!current.consent?.active && !confirmation.checked) {
          status.textContent = "Please confirm that you have read and agree to the notice.";
          return;
        }
        action.disabled = true;
        status.textContent = current.consent?.active ? "Withdrawing consent…" : "Recording your consent…";
        try {
          await window.arftechIdFinderRequest("/api/customer/idfinder/consent", {
            method: current.consent?.active ? "DELETE" : "POST",
            body: current.consent?.active
              ? { service }
              : {
                  service,
                  purpose: "identity_verification",
                  policyVersion: current.policyVersion,
                  noticeSha256: current.noticeSha256,
                  explicitConsent: true,
                },
          });
          await load();
        } catch (error) {
          status.textContent = "Your consent change could not be saved. Please refresh and try again.";
          action.disabled = false;
        }
      });
      if (!current.consent?.active) {
        confirmation.addEventListener("change", () => { action.disabled = !confirmation.checked; });
      }
      row.append(action);
      panel.append(row);
    }
    policyPanel.append(panel);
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
      renderConsentControls({ nin: ninConsent, bvn: bvnConsent });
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
