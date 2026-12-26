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
  const name = make("p", "arf-company-trust-name", COMPANY);
  const systemTitle = make("h3", "arf-company-trust-system-title", "One Connected Business Ecosystem");
  const systemCopy = make("p", "arf-company-trust-note", "ARFTECH combines intelligent systems, advanced technology, mathematical thinking and practical business strategies to connect suppliers, sellers and customers. Acting as a coordinated digital layer between businesses, our platform enables more direct communication, smoother coordination and stronger business connections—linking supplier to seller and seller to customer through one connected ecosystem, built to make commerce work more effectively across Africa.");
  const numberLabel = make("span", "arf-company-trust-label", "Corporate Affairs Commission (CAC) registration number");
  const number = make("strong", "arf-company-trust-number", "RC " + RC);
  const official = make("a", "arf-company-trust-official", "Visit the Corporate Affairs Commission");
  official.href = "https://www.cac.gov.ng/";
  official.target = "_blank";
  official.rel = "noopener noreferrer";
  panel.append(close, eyebrow, title, name, systemTitle, systemCopy, numberLabel, number, official);
  dialog.append(panel);
  document.body.append(dialog);

  const openDetails = () => {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else window.alert(COMPANY + "\nCorporate Affairs Commission (CAC) registration number: RC " + RC);
  };

  const link = make("button", "arf-company-trust-link", "CAC registration number · RC " + RC);
  link.type = "button";
  link.addEventListener("click", openDetails);
  const footer = document.querySelector(".footer");
  if (footer) {
    const footerLinks = footer.querySelector(".footer-links") || footer.querySelector(".footer-bottom");
    if (footerLinks) footerLinks.append(link);
    else footer.append(link);
  } else {
    link.classList.add("arf-company-trust-floating-link");
    document.body.append(link);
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
