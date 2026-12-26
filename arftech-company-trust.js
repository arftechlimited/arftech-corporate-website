(() => {
  "use strict";
  if (window.__arftechCompanyTrustNotice) return;
  window.__arftechCompanyTrustNotice = true;

  // Company information dialog explains the connected business ecosystem.
  const COMPANY = "ARFTECH LIMITED";
  const RC = "10039209";
  const SESSION_KEY = "arftech-company-trust-seen";
  const REPEAT_MS = 6 * 60 * 60 * 1000;
  const LAST_KEY = "arftech-company-trust-last-shown";

  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  // Add a quiet registration line beneath the existing loading message; keep loader timing and layout intact.
  const loadingTagline = document.querySelector(".arftech-loading-tagline, .arf-loading-tagline");
  if (loadingTagline && !document.querySelector(".arf-loading-company-line")) {
    const loadingLine = make("small", "arf-loading-company-line", COMPANY + " · Connected business technology");
    loadingTagline.insertAdjacentElement("afterend", loadingLine);
  }

  const dialog = make("dialog", "arf-company-trust-dialog");
  dialog.setAttribute("aria-labelledby", "arf-company-trust-title");
  const panel = make("div", "arf-company-trust-panel");
  const close = make("button", "arf-company-trust-close", "Close");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());
  const eyebrow = make("p", "arf-company-trust-eyebrow", "COMPANY INFORMATION");
  const title = make("h2", "", "Corporate Affairs Commission (CAC) registration number");
  title.id = "arf-company-trust-title";
  const headingRow = make("div", "arf-company-trust-heading-row");
  const headingCopy = make("div", "arf-company-trust-heading-copy");
  const cacMark = make("span", "arf-company-trust-cac-mark", "CAC");
  cacMark.setAttribute("role", "img");
  cacMark.setAttribute("aria-label", "Corporate Affairs Commission initials");
  headingCopy.append(eyebrow, title);
  headingRow.append(headingCopy, cacMark);
  const name = make("p", "arf-company-trust-name", COMPANY);
  const registrationRow = make("div", "arf-company-trust-registration");
  const numberLabel = make("span", "arf-company-trust-label", "CAC registration number");
  const number = make("strong", "arf-company-trust-number", "RC " + RC);
  registrationRow.append(numberLabel, number);
  const systemTitle = make("h3", "arf-company-trust-system-title", "ONE CONNECTED BUSINESS ECOSYSTEM");
  const systemCopy = make("p", "arf-company-trust-note", "ARFTECH combines intelligent systems, advanced technology, mathematical thinking and practical business strategies to connect suppliers, sellers and customers. Acting as a coordinated digital layer between businesses, our platform enables more direct communication, smoother coordination and stronger business connections—linking supplier to seller and seller to customer through one connected ecosystem, built to make commerce work more effectively across Africa.");
  const partnershipPrompt = make("p", "arf-company-trust-partnership-prompt", "For partnership opportunities, please complete our short form.");
  const partnershipLink = make("button", "arf-company-trust-partnership-link", "Explore partnership opportunities");
  partnershipLink.type = "button";
  const official = make("a", "arf-company-trust-official", "Visit the Corporate Affairs Commission");
  official.href = "https://www.cac.gov.ng/";
  official.target = "_blank";
  official.rel = "noopener noreferrer";
  const companyContacts = make("p", "arf-company-trust-contacts");
  const emailContact = make("a", "", "info@arftech.com.ng");
  emailContact.href = "mailto:info@arftech.com.ng";
  const phoneContact = make("a", "", "07053167121");
  phoneContact.href = "tel:+2347053167121";
  companyContacts.append(emailContact, make("span", "", " · "), phoneContact);
  panel.append(close, headingRow, name, registrationRow, systemTitle, systemCopy, partnershipPrompt, partnershipLink, official, companyContacts);
  dialog.append(panel);
  document.body.append(dialog);

  const partnershipDialog = make("dialog", "arf-company-trust-dialog arf-company-partnership-dialog");
  partnershipDialog.setAttribute("aria-labelledby", "arf-company-partnership-title");
  const partnershipPanel = make("div", "arf-company-trust-panel");
  partnershipPanel.innerHTML = `
    <button class="arf-company-trust-close" type="button" data-partnership-close>Close</button>
    <p class="arf-company-trust-eyebrow">ARFTECH LIMITED / PARTNERSHIPS</p>
    <h2 id="arf-company-partnership-title">Partnership interest form</h2>
    <p class="arf-company-trust-note">Share your contact details, tell us about your organisation and select the opportunity you would like to discuss.</p>
    <div class="arf-company-form-share-row"><button class="arf-company-form-share" type="button" data-partnership-share>Share this form</button><span class="arf-company-form-share-status" role="status" aria-live="polite"></span></div>
    <form class="arf-company-partnership-form" novalidate>
      <div class="arf-company-form-section">
        <h3>Your contact information</h3>
        <label>Full name <span class="arf-company-required">Required</span><input name="fullName" autocomplete="name" required maxlength="120"></label>
        <label>Phone number <span class="arf-company-required">Required</span><input name="phone" type="tel" autocomplete="tel" required minlength="7" maxlength="30"></label>
        <label>Email address <span class="arf-company-optional">(optional)</span><input name="email" type="email" autocomplete="email" maxlength="254"></label>
      </div>
      <div class="arf-company-form-section">
        <h3>Business information</h3>
        <label>Business / organisation name <span class="arf-company-required">Required</span><input name="businessName" autocomplete="organization" required maxlength="160"></label>
        <fieldset><legend>Which best describes you? <span class="arf-company-required">Required</span></legend>
          <label class="arf-company-choice"><input type="radio" name="applicantType" value="Supplier" required> Supplier</label>
          <label class="arf-company-choice"><input type="radio" name="applicantType" value="Company / B2B business"> Company / B2B business</label>
        </fieldset>
        <label>Business website <span class="arf-company-optional">(optional, if available)</span><input name="companyWebsite" type="url" inputmode="url" placeholder="https://example.com" maxlength="500"></label>
        <fieldset><legend>Do you have CAC registration documents? <span class="arf-company-required">Required</span></legend>
          <label class="arf-company-choice"><input type="radio" name="hasCAC" value="Yes" required> Yes</label>
          <label class="arf-company-choice"><input type="radio" name="hasCAC" value="No"> No</label>
        </fieldset>
      </div>
      <div class="arf-company-form-section">
        <h3>Partnership details</h3>
        <fieldset class="arf-company-services"><legend>What would you like to discuss with ARFTECH? <span class="arf-company-required">Select at least one</span></legend>
          <label class="arf-company-choice"><input type="checkbox" name="engagement" value="Contract opportunity"> Contract opportunity</label>
          <label class="arf-company-choice"><input type="checkbox" name="engagement" value="Web development"> Web development</label>
          <label class="arf-company-choice"><input type="checkbox" name="engagement" value="Business analysis"> Business analysis</label>
          <label class="arf-company-choice"><input type="checkbox" name="engagement" value="Other business or technology partnership"> Other business or technology partnership</label>
        </fieldset>
        <label>Tell us about your business, offer or proposed project <span class="arf-company-required">Required</span><textarea name="contribution" rows="4" required maxlength="1200" placeholder="Briefly describe your business, what you offer or the project you would like to discuss."></textarea></label>
        <fieldset><legend>Would you describe yourself as computer literate? <span class="arf-company-required">Required</span></legend>
          <label class="arf-company-choice"><input type="radio" name="computerLiteracy" value="Yes" required> Yes</label>
          <label class="arf-company-choice"><input type="radio" name="computerLiteracy" value="Basic knowledge"> Basic knowledge</label>
          <label class="arf-company-choice"><input type="radio" name="computerLiteracy" value="No"> No</label>
        </fieldset>
      </div>
      <label class="arf-company-honeypot" aria-hidden="true">Company fax<input name="website" tabindex="-1" autocomplete="off"></label>
      <p class="arf-company-form-status" role="status" aria-live="polite"></p>
      <button class="arf-company-trust-submit" type="submit">Submit partnership interest</button>
    </form>`;
  partnershipDialog.append(partnershipPanel);
  const shareButton = partnershipPanel.querySelector("[data-partnership-share]");
  const shareStatus = partnershipPanel.querySelector(".arf-company-form-share-status");
  const getPartnershipUrl = () => {
    const url = new URL(window.location.href);
    url.searchParams.set("partnership", "1");
    url.hash = "";
    return url.toString();
  };
  shareButton.addEventListener("click", async () => {
    const shareUrl = getPartnershipUrl();
    const shareData = { title: "ARFTECH LIMITED Partnership Form", text: "Please complete this ARFTECH LIMITED partnership interest form.", url: shareUrl };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        shareStatus.textContent = "Share options opened.";
      } else if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
        shareStatus.textContent = "Form link copied. You can now paste it anywhere.";
      } else {
        window.prompt("Copy this partnership form link:", shareUrl);
        shareStatus.textContent = "Copy the link to share the form.";
      }
    } catch (error) {
      if (error && error.name === "AbortError") return;
      shareStatus.textContent = "Sharing was unavailable. Please try again.";
    }
  });
  document.body.append(partnershipDialog);
  partnershipDialog.querySelector("[data-partnership-close]").addEventListener("click", () => partnershipDialog.close());
  partnershipDialog.addEventListener("click", event => { if (event.target === partnershipDialog) partnershipDialog.close(); });
  partnershipLink.addEventListener("click", () => {
    dialog.close();
    partnershipDialog.showModal();
  });

  const confirmationDialog = make("dialog", "arf-company-trust-dialog arf-company-confirmation-dialog");
  const confirmationPanel = make("div", "arf-company-trust-panel");
  confirmationPanel.innerHTML = '<p class="arf-company-trust-eyebrow">ARFTECH LIMITED</p><h2>Thank you for your interest.</h2><p class="arf-company-trust-note">Thank you. The ARFTECH team will review your submission and get back to you as soon as possible.</p><button class="arf-company-trust-submit" type="button" data-confirmation-close>Close</button>';
  confirmationDialog.append(confirmationPanel);
  document.body.append(confirmationDialog);
  confirmationDialog.querySelector("[data-confirmation-close]").addEventListener("click", () => confirmationDialog.close());

  partnershipDialog.querySelector("form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = form.querySelector(".arf-company-form-status");
    const submit = form.querySelector('button[type="submit"]') || form.querySelector(".arf-company-trust-submit");
    const data = new FormData(form);
    const engagements = data.getAll("engagement").map(value => String(value));
    if (!form.reportValidity()) return;
    if (!engagements.length) {
      status.textContent = "Please select at least one type of engagement you would like to discuss.";
      return;
    }
    const apiBase = document.querySelector('meta[name="arftech-api-base"]')?.content?.trim().replace(/\/$/, "") || "https://catalogue-api.arftech.com.ng";
    if (!apiBase) {
      status.textContent = "The partnership form is temporarily unavailable. Please contact info@arftech.com.ng.";
      return;
    }
    const details = [
      "Business / organisation: " + String(data.get("businessName") || "").trim(),
      "Applicant type: " + String(data.get("applicantType") || ""),
      "CAC registration documents: " + String(data.get("hasCAC") || ""),
      "Requested engagement: " + engagements.join(", "),
      "Website: " + String(data.get("companyWebsite") || "").trim(),
      "Business / project details: " + String(data.get("contribution") || "").trim(),
      "Computer literacy: " + String(data.get("computerLiteracy") || ""),
    ].join("\n\n");
    const payload = {
      contactName: String(data.get("fullName") || "").trim(),
      contactEmail: String(data.get("email") || "").trim(),
      contactPhone: String(data.get("phone") || "").trim(),
      productName: "Partnership application",
      message: details,
      urgency: "normal",
      purpose: "discussion",
      website: String(data.get("website") || ""),
    };
    submit.disabled = true;
    submit.textContent = "Submitting…";
    status.textContent = "";
    try {
      const response = await fetch(apiBase + "/public/catalogue/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.accepted === false) throw new Error("partnership_submission_failed");
      form.reset();
      partnershipDialog.close();
      confirmationDialog.showModal();
    } catch {
      status.textContent = "We could not submit your form just now. Please try again or email info@arftech.com.ng.";
    } finally {
      submit.disabled = false;
      submit.textContent = "Submit partnership interest";
    }
  });

  const openDetails = () => {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else window.alert(COMPANY + "\nCorporate Affairs Commission (CAC) registration number: RC " + RC);
  };

  const link = make("button", "arf-company-trust-link", "CAC registration number · RC " + RC);
  link.type = "button";
  link.addEventListener("click", openDetails);
  const partnershipFooterLink = make("button", "arf-company-trust-link arf-company-partnership-footer-link", "Partnership");
  partnershipFooterLink.type = "button";
  partnershipFooterLink.addEventListener("click", () => partnershipDialog.showModal());
  const footer = document.querySelector(".footer");
  if (footer) {
    const footerBottom = footer.querySelector(".footer-bottom");
    const footerLinks = footer.querySelector(".footer-links");
    const destination = footerBottom || footerLinks || footer;
    destination.append(link, partnershipFooterLink);
  } else {
    link.classList.add("arf-company-trust-floating-link");
    partnershipFooterLink.classList.add("arf-company-trust-floating-link");
    partnershipFooterLink.style.bottom = "58px";
    document.body.append(link, partnershipFooterLink);
  }

  const showNotice = () => {
    if (document.hidden || document.querySelector(".arf-company-trust-toast")) return;
    const toast = make("aside", "arf-company-trust-toast");
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-label", "ARFTECH CAC registration information");
    const icon = make("span", "arf-company-trust-icon", "✓");
    icon.setAttribute("aria-hidden", "true");
    const copy = make("span", "arf-company-trust-copy");
    const heading = make("strong", "", "Corporate Affairs Commission (CAC) registration number");
    const sub = make("small", "", "RC " + RC + " · " + COMPANY);
    copy.append(heading, sub);
    const actions = make("div", "arf-company-trust-actions");
    const more = make("button", "arf-company-trust-more", "Details");
    more.type = "button";
    more.addEventListener("click", openDetails);
    const dismiss = make("button", "arf-company-trust-dismiss", "Dismiss");
    dismiss.type = "button";
    dismiss.setAttribute("aria-label", "Dismiss CAC registration notification");
    dismiss.addEventListener("click", () => {
      toast.classList.add("is-leaving");
      window.setTimeout(() => toast.remove(), 300);
    });
    actions.append(more, dismiss);
    toast.append(icon, copy, actions);
    document.body.append(toast);
    window.setTimeout(() => {
      toast.classList.add("is-leaving");
      window.setTimeout(() => toast.remove(), 350);
    }, 6500);
  };

  const shouldShow = () => {
    try {
      const sessionSeen = sessionStorage.getItem(SESSION_KEY) === "1";
      const last = Number(localStorage.getItem(LAST_KEY) || 0);
      if (sessionSeen && Date.now() - last < REPEAT_MS) return false;
      sessionStorage.setItem(SESSION_KEY, "1");
      localStorage.setItem(LAST_KEY, String(Date.now()));
      return true;
    } catch {
      return true;
    }
  };

  if (new URLSearchParams(window.location.search).get("partnership") === "1") {
    window.setTimeout(() => partnershipDialog.showModal(), 350);
  }

  if (shouldShow()) {
    window.setTimeout(showNotice, 1100);
    window.setInterval(() => {
      try {
        const last = Number(localStorage.getItem(LAST_KEY) || 0);
        if (Date.now() - last >= REPEAT_MS) {
          localStorage.setItem(LAST_KEY, String(Date.now()));
          showNotice();
        }
      } catch { /* Storage may be unavailable; the first notice still works. */ }
    }, REPEAT_MS);
  }
})();
