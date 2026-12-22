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
if (hero && !document.querySelector(".site-header .header-shortcuts, main > .header-shortcuts")) {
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


// ARFTECH unified loading and same-site navigation transition.
(() => {
  if (document.querySelector(".arftech-loading-screen")) return;
  const style = document.createElement("style");
  style.id = "arftech-loading-screen-styles";
  style.textContent = `
    .arftech-loading-screen{
      position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;
      box-sizing:border-box;padding:max(24px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom));
      overflow:hidden;background:#fff;color:#17221b;opacity:1;visibility:visible;
      transition:opacity .32s ease,visibility .32s ease;
    }
    .arftech-loading-screen.is-hidden{opacity:0;visibility:hidden;pointer-events:none}
    .arftech-loading-screen:before{
      content:"";position:absolute;left:50%;top:50%;width:min(94vw,680px);height:min(72svh,760px);
      transform:translate(-50%,-50%);
      background:url("https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Africa_detailed_borders_blank.svg/2151px-Africa_detailed_borders_blank.svg.png") center/contain no-repeat;
      opacity:.025;pointer-events:none;z-index:0;
    }
    .arftech-loading-stack{
      position:relative;z-index:1;width:min(100%,480px);box-sizing:border-box;margin:0 auto;
      display:flex;flex-direction:column;align-items:center;justify-content:center;
      gap:23px;text-align:center;padding:20px 8px;
    }
    .arftech-loading-logo{width:clamp(58px,16vw,76px);height:clamp(58px,16vw,76px);display:grid;place-items:center;margin:0 auto}
    .arftech-loading-logo img{display:block;width:100%;height:100%;object-fit:contain;animation:arfUnifiedGlow 2.2s ease-in-out infinite}
    .arftech-loading-tagline{
      display:block;width:100%;max-width:440px;margin:0 auto;text-align:center!important;
      font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
      font-size:clamp(19px,5.1vw,26px);line-height:1.4;letter-spacing:-.025em;
      font-weight:600;color:#1b2921;text-wrap:balance;
    }
    .arftech-loading-track{width:min(150px,48vw);height:3px;margin:2px auto 0;overflow:hidden;border-radius:99px;background:#e8eee9}
    .arftech-loading-track:after{content:"";display:block;width:42%;height:100%;border-radius:99px;background:#16834d;animation:arfUnifiedProgress 1.25s ease-in-out infinite}
    @keyframes arfUnifiedGlow{0%,100%{filter:drop-shadow(0 0 5px #18a76530)}50%{filter:drop-shadow(0 0 13px #18a76570)}}
    @keyframes arfUnifiedProgress{from{transform:translateX(-110%)}to{transform:translateX(260%)}}
    @media(max-width:360px){.arftech-loading-stack{gap:19px;padding-inline:4px}.arftech-loading-tagline{font-size:19px}}
    @media(prefers-reduced-motion:reduce){.arftech-loading-screen,.arftech-loading-screen *{animation:none!important;transition:none!important}}
  `;
  document.head.appendChild(style);
  const screen=document.createElement("div");
  screen.className="arftech-loading-screen";
  screen.setAttribute("role","status");
  screen.setAttribute("aria-label","Loading ARFTECH");
  screen.setAttribute("aria-hidden","false");
  screen.innerHTML='<div class="arftech-loading-stack"><div class="arftech-loading-logo"><img src="/favicon.svg" alt="ARFTECH logo" width="76" height="76"></div><p class="arftech-loading-tagline">Building practical technology for a connected world</p><div class="arftech-loading-track" aria-hidden="true"></div></div>';
  document.body.prepend(screen);

  let dismissed=false;
  const hide=()=>{if(dismissed)return;dismissed=true;screen.classList.add("is-hidden");screen.setAttribute("aria-hidden","true");};
  const show=()=>{dismissed=false;screen.classList.remove("is-hidden");screen.setAttribute("aria-hidden","false");};
  if(document.readyState==="complete")window.setTimeout(hide,850);
  else window.addEventListener("load",()=>window.setTimeout(hide,850),{once:true});
  window.setTimeout(hide,4500);

  // Reuse the same transition when customers move between Home, Store and Digital Service.
  document.addEventListener("click",(event)=>{
    const link=event.target.closest?.("a[href]");
    if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    if(link.target&&link.target!=="_self")return;
    if(link.hasAttribute("download"))return;
    let target;
    try{target=new URL(link.href,window.location.href);}catch{return;}
    if(target.origin!==window.location.origin)return;
    if(target.pathname===window.location.pathname&&target.search===window.location.search&&target.hash)return;
    if(target.pathname===window.location.pathname&&target.search===window.location.search)return;
    show();
  },true);
  window.addEventListener("pageshow",hide);
})();
