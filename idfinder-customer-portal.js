const root = document.querySelector("#idfinder-customer");
if (root) {
  const catalogueNode = root.querySelector("#idfinder-catalogue");
  const policyStatus = root.querySelector("#idfinder-policy-status");
  const noticeNode = root.querySelector("#idfinder-notice");
  const historyNode = root.querySelector("#idfinder-history");
  const refreshButton = root.querySelector("#idfinder-refresh");
  const submissionNode = element("section", "account-order");
  submissionNode.id = "idfinder-submission";
  if (noticeNode?.parentNode) noticeNode.parentNode.insertBefore(submissionNode, noticeNode.nextSibling);
  else root.append(submissionNode);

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
      if (request.state === "succeeded" && requestId && ["nin", "bvn"].includes(request.service)) {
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
  function newIdempotencyKey() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  }
  function renderSubmissionForm(catalogue, ninConsent, bvnConsent) {
    submissionNode.replaceChildren();
    const services = Array.isArray(catalogue?.services) ? catalogue.services : [];
    const availableServices = [...new Set(services.map((item) => item?.service).filter((item) => ["nin", "bvn"].includes(item)))];
    const released = ninConsent?.policyReleased === true && bvnConsent?.policyReleased === true;
    if (!released) {
      submissionNode.append(element("p", "account-legal", "Customer submission is unavailable until the consent policy is released."));
      return;
    }
    if (!availableServices.length) {
      submissionNode.append(element("p", "account-legal", "NIN and BVN submission will appear here once verified supplier prices are approved."));
      return;
    }

    submissionNode.append(element("strong", "", "Submit a new identity verification"));
    submissionNode.append(element("p", "account-legal", "Only submit your own 11-digit identity number. Your number is sent securely for verification and is not displayed in your request history."));
    const form = element("form", "account-order");
    const serviceLabel = element("label", "account-legal", "Service");
    const serviceSelect = element("select", "account-input");
    serviceSelect.name = "service";
    for (const service of availableServices) {
      const option = element("option", "", service === "nin" ? "NIN verification" : "BVN verification");
      option.value = service;
      serviceSelect.append(option);
    }
    serviceLabel.append(serviceSelect);

    const typeLabel = element("label", "account-legal", "NIN verification type");
    const typeSelect = element("select", "account-input");
    typeSelect.name = "ninType";
    for (const type of [...new Set(services.filter((item) => item?.service === "nin").map((item) => item.ninType).filter((item) => ["nonprem", "prem"].includes(item)))]) {
      const option = element("option", "", type === "prem" ? "Premium" : "Non-premium");
      option.value = type;
      typeSelect.append(option);
    }
    typeLabel.append(typeSelect);

    const numberLabel = element("label", "account-legal", "11-digit identity number");
    const numberInput = element("input", "account-input");
    numberInput.type = "password";
    numberInput.name = "identityNumber";
    numberInput.inputMode = "numeric";
    numberInput.maxLength = 11;
    numberInput.minLength = 11;
    numberInput.autocomplete = "off";
    numberInput.required = true;
    numberInput.placeholder = "Enter your own 11-digit number";
    numberLabel.append(numberInput);

    const priceNode = element("p", "account-legal", "");
    const consentLabel = element("label", "account-legal");
    const consentInput = element("input", "");
    consentInput.type = "checkbox";
    consentInput.required = true;
    consentLabel.append(consentInput, document.createTextNode(" I have read and explicitly agree to the identity verification notice above."));
    const statusNode = element("p", "account-legal", "");
    const submitButton = element("button", "signout", "Submit verification");
    submitButton.type = "submit";

    function updateForm() {
      const service = serviceSelect.value;
      typeLabel.hidden = service !== "nin";
      const selectedQuote = services.find((item) => item?.service === service &&
        (service !== "nin" || item.ninType === typeSelect.value));
      priceNode.textContent = selectedQuote
        ? "Customer price: " + money(selectedQuote.customerPriceKobo, selectedQuote.currency) + " (" + Number(selectedQuote.markupPercent || 0) + "% markup)"
        : "An approved price is not available for this option.";
      submitButton.disabled = !selectedQuote;
    }
    serviceSelect.addEventListener("change", updateForm);
    typeSelect.addEventListener("change", updateForm);
    form.append(serviceLabel, typeLabel, numberLabel, priceNode, consentLabel, submitButton, statusNode);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const service = serviceSelect.value;
      const number = numberInput.value.trim();
      if (!/^\d{11}$/.test(number)) {
        statusNode.textContent = "Enter a valid 11-digit number.";
        return;
      }
      if (!consentInput.checked) {
        statusNode.textContent = "Please confirm that you have read and agree to the notice.";
        return;
      }
      const consent = service === "nin" ? ninConsent : bvnConsent;
      if (!consent?.policyReleased || !consent?.policyVersion || !consent?.noticeSha256) {
        statusNode.textContent = "The consent policy is not ready. Please refresh and try again later.";
        return;
      }
      submitButton.disabled = true;
      statusNode.textContent = "Submitting securely. Please do not close this page.";
      let identityNumber = number;
      try {
        const consentResult = await window.arftechIdFinderRequest("/api/customer/idfinder/consent", {
          method: "POST",
          body: {
            service,
            purpose: "identity_verification",
            policyVersion: consent.policyVersion,
            noticeSha256: consent.noticeSha256,
            explicitConsent: true,
          },
        });
        const consentEventId = consentResult?.consent?.id;
        if (typeof consentEventId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(consentEventId)) {
          throw new Error("consent_event_unavailable");
        }
        const body = {
          service,
          purpose: "identity_verification",
          consentEventId,
          idempotencyKey: newIdempotencyKey(),
          identityNumber,
        };
        if (service === "nin") body.ninType = typeSelect.value;
        const result = await window.arftechIdFinderRequest("/api/customer/idfinder/requests", {
          method: "POST",
          body,
        });
        const request = result?.request || {};
        const reference = request.requestId ? " Reference: " + request.requestId : "";
        if (request.status === "succeeded") {
          statusNode.textContent = "Verification completed. Your secure result is available in request history." + reference;
        } else if (request.status === "pending") {
          statusNode.textContent = "Your verification is processing. Check request history for updates." + reference;
        } else {
          statusNode.textContent = "Your request was received and is awaiting status reconciliation. Do not submit it again." + reference;
        }
        numberInput.value = "";
        consentInput.checked = false;
        await load();
      } catch (error) {
        numberInput.value = "";
        consentInput.checked = false;
        const code = error?.payload?.error || error?.code || "";
        statusNode.textContent = code === "idfinder_insufficient_wallet_balance"
          ? "Your wallet balance is insufficient. Fund your wallet before submitting again."
          : "We could not confirm the request outcome. Check request history before attempting another submission.";
      } finally {
        identityNumber = null;
        submitButton.disabled = false;
        updateForm();
      }
    });
    updateForm();
    submissionNode.append(form);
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
      renderSubmissionForm(catalogue, ninConsent, bvnConsent);
      const released = ninConsent?.policyReleased === true && bvnConsent?.policyReleased === true;
      policyStatus.textContent = released
        ? "The consent notice is active. You can submit a verification request below."
        : "Consent policy is pending final review. Customer consent and live submissions are disabled.";
      noticeNode.textContent = ninConsent?.notice || bvnConsent?.notice || "The identity verification notice is not currently available.";
    } catch (error) {
      policyStatus.textContent = "Identity service information is temporarily unavailable. Your wallet and other services are unaffected.";
      catalogueNode.replaceChildren(element("div", "dash-empty", "Could not load approved identity service prices."));
      historyNode.replaceChildren(element("div", "dash-empty", "Could not load identity request history."));
      noticeNode.textContent = "The notice could not be loaded.";
      submissionNode.replaceChildren(element("p", "account-legal", "Submission is unavailable while identity service information is loading."));
    } finally {
      refreshButton.disabled = false;
    }
  }
  refreshButton?.addEventListener("click", load);
  load();
}
