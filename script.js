const menuButton = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");

menuButton?.addEventListener("click", () => {
  const isOpen = nav.classList.toggle("open");
  menuButton.setAttribute("aria-expanded", String(isOpen));
  menuButton.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
});

nav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    nav.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
    menuButton?.setAttribute("aria-label", "Open navigation");
  });
});

const yearElement = document.querySelector("#year");
if (yearElement) yearElement.textContent = new Date().getFullYear();

const revealTargets = document.querySelectorAll(
  ".intro-layout, .principles, .solution-card, .statement-content, .sector-list > div, .contact-layout"
);
revealTargets.forEach((element) => element.classList.add("reveal"));

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries, currentObserver) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        currentObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  revealTargets.forEach((element) => observer.observe(element));
} else {
  revealTargets.forEach((element) => element.classList.add("visible"));
}


// Allow keyboard users to dismiss the mobile navigation.
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && nav?.classList.contains("open")) {
    nav.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
    menuButton?.setAttribute("aria-label", "Open navigation");
    menuButton?.focus();
  }
});

const enquiryForm = document.querySelector("#enquiry-form");
enquiryForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!enquiryForm.reportValidity()) return;
  const fields = new FormData(enquiryForm);
  const subject = "Website enquiry - " + fields.get("topic");
  const body = [
    "Name: " + fields.get("name"),
    "Email: " + fields.get("email"),
    "Enquiry type: " + fields.get("topic"),
    "",
    "Message:",
    fields.get("message")
  ].join("\n");
  const mailto = "mailto:info@arftech.com.ng?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  const note = document.querySelector("#form-note");
  if (note) note.textContent = "Opening your email application. Review the message and send it to complete your enquiry.";
  window.location.href = mailto;
});


// Load the small navigation treatment on every page that shares the corporate header.
if (!document.querySelector('link[data-unique-store-styles]')) {
  const storeStyles = document.createElement("link");
  storeStyles.rel = "stylesheet";
  storeStyles.href = "store.css";
  storeStyles.dataset.uniqueStoreStyles = "true";
  document.head.appendChild(storeStyles);
}


// Unique Services airtime checkout: authenticate the customer and call the
// fail-closed purchase API. No client-side wallet balance or provider secrets.
const airtimeForm = document.querySelector("#airtime-purchase-form");
if (airtimeForm) {
  const airtimeNote = document.querySelector("#airtime-purchase-note");
  const airtimeButton = airtimeForm.querySelector("button[type=submit]");
  const airtimeAuthUrl = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
  const airtimeApiUrl = "https://arftech-platform-api-mc83.onrender.com";
  let airtimeAuthPromise;
  let airtimeRequestFingerprint = "";
  let airtimeIdempotencyKey = "";
  function airtimeMessage(message, state = "") {
    airtimeNote.textContent = message;
    airtimeNote.dataset.state = state;
  }
  async function getAirtimeCustomerToken() {
    if (!airtimeAuthPromise) {
      airtimeAuthPromise = import("https://esm.sh/@neondatabase/auth@latest?bundle")
        .then(({ createAuthClient }) => {
          if (typeof createAuthClient !== "function") throw new Error("Customer sign-in service is unavailable.");
          return createAuthClient(airtimeAuthUrl);
        });
    }
    const client = await airtimeAuthPromise;
    const token = await client.getJWTToken();
    if (typeof token !== "string" || !token) throw new Error("Please sign in to your ARFTECH customer account before purchasing airtime.");
    return token;
  }
  airtimeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!airtimeForm.reportValidity()) return;
    const fields = new FormData(airtimeForm);
    const amount = Number(fields.get("amount"));
    if (!Number.isSafeInteger(amount) || amount < 50 || amount > 1000000) {
      airtimeMessage("Enter an amount between ₦50 and ₦1,000,000.", "error");
      return;
    }
    // Reuse the same key for retries of the same request. A timeout or
    // ambiguous network error must not become a second paid order on retry.
    const requestFingerprint = JSON.stringify([
      String(fields.get("network")),
      String(fields.get("phone")).trim(),
      amount,
    ]);
    if (requestFingerprint !== airtimeRequestFingerprint) {
      airtimeRequestFingerprint = requestFingerprint;
      airtimeIdempotencyKey = crypto.randomUUID();
    }
    airtimeButton.disabled = true;
    airtimeMessage("Checking your secure customer session…");
    try {
      const token = await getAirtimeCustomerToken();
      airtimeMessage("Checking purchase availability. Your wallet will not be charged unless checkout is enabled and confirmed.");
      const response = await fetch(airtimeApiUrl + "/api/customer/airtime/purchase", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          network: String(fields.get("network")),
          phoneNumber: String(fields.get("phone")).trim(),
          amountKobo: amount * 100,
          idempotencyKey: airtimeIdempotencyKey,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (result.error === "airtime_purchases_not_enabled") {
          airtimeMessage("Airtime checkout is not live yet. Your wallet has NOT been charged. Please try again after ARFTECH completes supplier and payment verification.", "error");
          return;
        }
        if (response.status >= 500) {
          airtimeMessage("We could not confirm the purchase result. Do not submit another request yet. Check your customer order history or contact ARFTECH support. Your request reference has been retained.", "error");
          return;
        }
        throw new Error(result.message || result.error || "Airtime checkout could not be accepted. Please review the details and try again.");
      }
      airtimeMessage("Your airtime request was accepted by ARFTECH. Check your customer order history for the latest fulfilment status; acceptance does not mean airtime has been delivered.", "success");
      // A confirmed accepted order completes this idempotency attempt. A
      // later intentional purchase with identical details must get a new key.
      airtimeRequestFingerprint = "";
      airtimeIdempotencyKey = "";
    } catch (error) {
      // A network failure can occur after the API has received the request.
      // Preserve the idempotency key and avoid falsely claiming no debit.
      airtimeMessage("We could not confirm the purchase result. Do not submit another request yet. Check your customer order history or contact ARFTECH support. Your request reference has been retained.", "error");
    } finally {
      airtimeButton.disabled = false;
    }
  });
}
