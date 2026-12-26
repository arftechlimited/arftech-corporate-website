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
    <p class="arf-company-trust-note">Tell us about your business, the services you are interested in and how you would like to contribute.</p>
    <form class="arf-company-partnership-form" novalidate>
      <label>Full name<input name="fullName" autocomplete="name" required maxlength="120"></label>
      <label>Business / organisation name<input name="businessName" autocomplete="organization" required maxlength="160"></label>
      <fieldset><legend>Do you have CAC registration documents?</legend>
        <label class="arf-company-choice"><input type="radio" name="hasCAC" value="Yes" required> Yes</label>
        <label class="arf-company-choice"><input type="radio" name="hasCAC" value="No"> No</label>
      </fieldset>
      <fieldset class="arf-company-services"><legend>Which ARFTECH services are you interested in?</legend>
        <label class="arf-company-choice"><input type="checkbox" name="services" value="Software and digital platforms"> Software and digital platforms</label>
        <label class="arf-company-choice"><input type="checkbox" name="services" value="Artificial intelligence and automation"> Artificial intelligence and automation</label>
        <label class="arf-company-choice"><input type="checkbox" name="services" value="Cloud and enterprise technology"> Cloud and enterprise technology</label>
        <label class="arf-company-choice"><input type="checkbox" name="services" value="ICT infrastructure"> ICT infrastructure</label>
        <label class="arf-company-choice"><input type="checkbox" name="services" value="Digital commerce"> Digital commerce</label>
        <label class="arf-company-choice"><input type="checkbox" name="services" value="Technology consulting and project delivery"> Technology consulting and project delivery</label>
        <label class="arf-company-choice"><input type="checkbox" name="services" value="Digital mobility, logistics and connected services"> Digital mobility, logistics and connected services</label>
        <label class="arf-company-choice"><input type="checkbox" name="services" value="Technology hubs and digital enablement"> Technology hubs and digital enablement</label>
        <label class="arf-company-choice"><input type="checkbox" name="services" value="Other / open to recommendation"> Other / open to recommendation</label>
      </fieldset>
      <label>What would you like to contribute to the partnership?<textarea name="contribution" rows="4" required maxlength="1200"></textarea></label>
      <fieldset><legend>Would you describe yourself as computer literate?</legend>
        <label class="arf-company-choice"><input type="radio" name="computerLiteracy" value="Yes" required> Yes</label>
        <label class="arf-company-choice"><input type="radio" name="computerLiteracy" value="Basic knowledge"> Basic knowledge</label>
        <label class="arf-company-choice"><input type="radio" name="computerLiteracy" value="No"> No</label>
      </fieldset>
      <label>Phone number<input name="phone" type="tel" autocomplete="tel" required minlength="7" maxlength="30"></label>
      <label>Email address <span class="arf-company-optional">(optional)</span><input name="email" type="email" autocomplete="email" maxlength="254"></label>
      <label class="arf-company-honeypot" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
      <p class="arf-company-form-status" role="status" aria-live="polite"></p>
      <button class="arf-company-trust-submit" type="submit">Submit partnership interest</button>
    </form>`;
  partnershipDialog.append(partnershipPanel);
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
    const services = data.getAll("services").map(value => String(value));
    if (!form.reportValidity()) return;
    if (!services.length) {
      status.textContent = "Please select at least one ARFTECH service you are interested in.";
      return;
    }
    const apiBase = document.querySelector('meta[name="arftech-api-base"]')?.content?.trim().replace(/\/$/, "") || "https://catalogue-api.arftech.com.ng";
    if (!apiBase) {
      status.textContent = "The partnership form is temporarily unavailable. Please contact info@arftech.com.ng.";
      return;
    }
    const details = [
      "Business / organisation: " + String(data.get("businessName") || "").trim(),
      "CAC registration documents: " + String(data.get("hasCAC") || ""),
      "ARFTECH services of interest: " + services.join(", "),
      "Proposed contribution: " + String(data.get("contribution") || "").trim(),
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
    const more = make("button", "arf-company-trust-more", "Details");
    more.type = "button";
    more.addEventListener("click", openDetails);
    toast.append(icon, copy, more);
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
