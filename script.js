const menuButton = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");

// Keep a clear, consistent route back to the corporate home page on every section.
if (nav && !nav.querySelector('a.nav-home')) {
  const homeLink = document.createElement("a");
  homeLink.className = "nav-home";
  homeLink.href = "index.html";
  homeLink.textContent = "Home";
  nav.insertBefore(homeLink, nav.firstChild);
}


// Keep compact customer destinations in the main page flow and sticky while scrolling.
const hero = document.querySelector("main .hero");
if (hero && !document.querySelector("main > .header-shortcuts")) {
  const shortcuts = document.createElement("div");
  shortcuts.className = "header-shortcuts";
  shortcuts.setAttribute("aria-label", "Customer destinations");
  shortcuts.innerHTML = `
    <a class="header-shortcut header-shortcut-store" href="store.html" aria-label="Open Store" title="Store">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 8.5h16l-1.2 11H5.2L4 8.5Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/></svg>
      <span>Store</span>
    </a>
    <a class="header-shortcut header-shortcut-digital" href="account.html" aria-label="Open Digital Service" title="Digital Service">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.5" y="4" width="17" height="12.5" rx="1.8"/><path d="M8 20h8M12 16.5V20M8 9h3M8 12h6"/></svg>
      <span>Digital Service</span>
    </a>`;
  hero.parentNode.insertBefore(shortcuts, hero);
}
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


// ARFTECH branded loading experience: shared across public pages using this site script.
(() => {
  if (document.querySelector(".arftech-loading-screen")) return;

  const style = document.createElement("style");
  style.id = "arftech-loading-screen-styles";
  style.textContent = `
    .arftech-loading-screen{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;padding:24px;background:#fff;opacity:1;visibility:visible;transition:opacity .42s ease,visibility .42s ease}
    .arftech-loading-screen.is-hidden{opacity:0;visibility:hidden;pointer-events:none}
    /* Africa border artwork: Maqdisi, Wikimedia Commons, CC BY-SA 4.0: https://commons.wikimedia.org/wiki/File:Africa_detailed_borders_blank.svg */
    .arftech-loading-screen:before{content:"";position:absolute;inset:50% auto auto 50%;width:min(94vw,760px);height:min(76vh,900px);transform:translate(-50%,-50%);background-image:url("https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Africa_detailed_borders_blank.svg/2151px-Africa_detailed_borders_blank.svg.png");background-repeat:no-repeat;background-position:center;background-size:contain;opacity:.025;pointer-events:none;z-index:0}
    .arftech-loading-stack{position:relative;z-index:1;width:min(100%,500px);display:flex;flex-direction:column;align-items:center;gap:23px;text-align:center}
    .arftech-loading-logo{width:76px;height:76px;display:grid;place-items:center;position:relative;opacity:0;transform:translateY(8px) scale(.94);animation:arfLogoReveal .9s cubic-bezier(.2,.75,.25,1) forwards}
    .arftech-loading-logo:before{content:"";position:absolute;inset:4px;border-radius:22px;background:radial-gradient(circle,rgba(7,132,71,.2),rgba(7,132,71,0) 72%);filter:blur(9px);animation:arfLogoGlow 2.6s ease-in-out infinite}
    .arftech-loading-logo:after{content:"";position:absolute;inset:-5px;border:1px solid rgba(7,132,71,.14);border-radius:25px;animation:arfRingGlow 2.6s ease-in-out infinite}
    .arftech-loading-logo img{position:relative;z-index:1;width:62px;height:62px;object-fit:contain;filter:drop-shadow(0 0 7px rgba(7,132,71,.28));animation:arfLogoLight 3.2s ease-in-out 1s infinite}
    .arftech-loading-tagline{display:block;width:100%;margin:0 auto;max-width:460px;text-align:center!important;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;font-size:clamp(19px,2.2vw,27px);line-height:1.42;letter-spacing:-.02em;font-weight:550;color:#078447;text-wrap:balance;opacity:0;transform:translateY(8px);animation:arfTextReveal 1.1s cubic-bezier(.2,.75,.25,1) .12s forwards,arfSoftGlow 3.2s ease-in-out 1.2s infinite}
    .arftech-loading-pencil{position:absolute;right:clamp(14px,7vw,46px);bottom:clamp(-44px,-5vh,-20px);width:19px;height:19px;color:#34483b;opacity:.38;transform:rotate(-9deg)}
    .arftech-loading-pencil svg{display:block;width:100%;height:100%}
    .arftech-loading-track{width:108px;height:3px;border-radius:99px;background:#e8eee9;overflow:hidden;position:relative;opacity:0;animation:arfFadeIn .6s ease .65s forwards}
    .arftech-loading-track:after{content:"";position:absolute;inset:0;width:38%;border-radius:99px;background:linear-gradient(90deg,transparent,#078447,transparent);animation:arfProgress 1.5s ease-in-out infinite}
    @keyframes arfLogoReveal{to{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes arfLogoGlow{0%,100%{opacity:.55;transform:scale(.92)}50%{opacity:1;transform:scale(1.12)}}
    @keyframes arfRingGlow{0%,100%{opacity:.35;transform:scale(.96)}50%{opacity:1;transform:scale(1.04)}}
    @keyframes arfLogoLight{0%,100%{filter:drop-shadow(0 0 5px rgba(7,132,71,.22))}50%{filter:drop-shadow(0 0 13px rgba(7,132,71,.58))}}
    @keyframes arfTextReveal{to{opacity:1;transform:translateY(0)}}
    @keyframes arfSoftGlow{0%,100%{text-shadow:0 0 0 rgba(7,132,71,0)}50%{text-shadow:0 0 10px rgba(7,132,71,.2),0 0 20px rgba(7,132,71,.1)}}
    @keyframes arfFadeIn{to{opacity:1}}
    @keyframes arfProgress{0%{transform:translateX(-115%)}100%{transform:translateX(285%)}}
    @media(max-width:360px){.arftech-loading-stack{gap:20px}.arftech-loading-tagline{font-size:19px}}
    @media(prefers-reduced-motion:reduce){.arftech-loading-screen,.arftech-loading-screen *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition:none!important}.arftech-loading-logo,.arftech-loading-tagline,.arftech-loading-track{opacity:1;transform:none}}
  `;
  document.head.appendChild(style);

  const screen = document.createElement("div");
  screen.className = "arftech-loading-screen";
  screen.setAttribute("role", "status");
  screen.setAttribute("aria-label", "Loading ARFTECH");
  screen.innerHTML = `
    <div class="arftech-loading-stack">
      <div class="arftech-loading-logo"><img src="/favicon.svg" alt="ARFTECH logo" width="62" height="62"></div>
      <p class="arftech-loading-tagline">Building Practical Technology<br>For a Connected World</p>
      <span class="arftech-loading-pencil" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="m4 16.8-.8 4 4-.8L20 7.2 16.8 4 4 16.8Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/><path d="m14.9 5.9 3.2 3.2" fill="none" stroke="currentColor" stroke-width="1.25"/></svg></span>
      <div class="arftech-loading-track" aria-hidden="true"></div>
    </div>`;
  document.body.prepend(screen);

  const startedAt = Date.now();
  let finished = false;
  const dismiss = () => {
    if (finished) return;
    finished = true;
    const delay = Math.max(0, 1050 - (Date.now() - startedAt));
    window.setTimeout(() => {
      screen.classList.add("is-hidden");
      window.setTimeout(() => screen.remove(), 500);
    }, delay);
  };
  if (document.readyState === "complete") dismiss();
  else window.addEventListener("load", dismiss, { once: true });
  window.setTimeout(dismiss, 4500);
})();
