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
