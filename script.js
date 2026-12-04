const menuButton = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");
let previousBodyOverflow = "";

function setNavigationOpen(open, returnFocus = false) {
  if (!menuButton || !nav) return;
  nav.classList.toggle("open", open);
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  if (open) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    nav.querySelector("a")?.focus();
  } else {
    document.body.style.overflow = previousBodyOverflow;
    if (returnFocus) menuButton.focus();
  }
}

menuButton?.addEventListener("click", () => {
  setNavigationOpen(!nav?.classList.contains("open"));
});

nav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => setNavigationOpen(false));
});

// Close the drawer when a tap or click lands outside it.
document.addEventListener("pointerdown", (event) => {
  if (!nav?.classList.contains("open")) return;
  if (nav.contains(event.target) || menuButton?.contains(event.target)) return;
  setNavigationOpen(false);
});

// Keep the page usable if the viewport changes while the drawer is open.
window.addEventListener("resize", () => {
  if (window.matchMedia("(min-width: 1051px)").matches && nav?.classList.contains("open")) {
    setNavigationOpen(false);
  }
});

const yearElement = document.querySelector("#year");
if (yearElement) yearElement.textContent = new Date().getFullYear();

const revealTargets = document.querySelectorAll(
  ".intro-layout, .principles, .solution-card, .detail-card, .about-values article, .statement-content, .sector-list > div, .contact-layout"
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


// Allow keyboard users to dismiss the mobile navigation and return to its toggle.
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && nav?.classList.contains("open")) {
    setNavigationOpen(false, true);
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
