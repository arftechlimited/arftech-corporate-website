/* ARFTECH customer account loading screen — mobile-first presentation only; no auth or account logic. */
(() => {
  "use strict";
  if (document.getElementById("arf-global-loading")) return;

  const style = document.createElement("style");
  style.id = "arf-global-loading-style";
  style.textContent = `
    #arf-global-loading{
      position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;
      box-sizing:border-box;padding: max(24px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom));
      overflow:hidden;background:#fff;color:#17221b;opacity:1;visibility:visible;
      transition:opacity .38s ease,visibility .38s ease;
    }
    #arf-global-loading.arf-loading-hidden{opacity:0;visibility:hidden;pointer-events:none}
    #arf-global-loading:before{
      content:"";position:absolute;left:50%;top:50%;width:min(94vw,680px);height:min(72svh,760px);
      transform:translate(-50%,-50%);background-image:url("https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Africa_detailed_borders_blank.svg/2151px-Africa_detailed_borders_blank.svg.png");
      background-repeat:no-repeat;background-position:center;background-size:contain;opacity:.025;
      pointer-events:none;z-index:0;
    }
    #arf-global-loading .arf-loading-inner{
      position:relative;z-index:1;width:min(100%,480px);box-sizing:border-box;
      display:flex;flex-direction:column;align-items:center;justify-content:center;
      text-align:center;margin-inline:auto;padding:20px 8px;
    }
    #arf-global-loading img{
      display:block;width:clamp(58px,16vw,76px);height:clamp(58px,16vw,76px);
      object-fit:contain;margin:0 auto 25px;filter:drop-shadow(0 0 9px #18a76555);
      animation:arf-logo-glow 2.2s ease-in-out infinite;
    }
    #arf-global-loading .arf-loading-tagline{
      display:block;width:100%;max-width:440px;margin:0 auto;
      font-size:clamp(19px,5.1vw,26px);line-height:1.4;font-weight:600;
      letter-spacing:-.025em;color:#1b2921;text-align:center;
      text-wrap:balance;text-shadow:0 0 15px #20a76525;
    }
    #arf-global-loading .arf-loading-track{
      width:min(190px,55vw);height:3px;margin:26px auto 0;overflow:hidden;
      border-radius:9px;background:#e8efe9;
    }
    #arf-global-loading .arf-loading-track:after{
      content:"";display:block;width:42%;height:100%;border-radius:9px;
      background:#16834d;animation:arf-loading-sweep 1.25s ease-in-out infinite;
    }
    @keyframes arf-logo-glow{0%,100%{filter:drop-shadow(0 0 5px #18a76530)}50%{filter:drop-shadow(0 0 15px #18a76585)}}
    @keyframes arf-loading-sweep{from{transform:translateX(-110%)}to{transform:translateX(260%)}}
    @media(max-width:360px){
      #arf-global-loading .arf-loading-inner{padding-inline:4px}
      #arf-global-loading .arf-loading-tagline{font-size:19px}
    }
    @media(prefers-reduced-motion:reduce){
      #arf-global-loading,#arf-global-loading img,#arf-global-loading .arf-loading-track:after{animation:none;transition:none}
    }
  `;
  document.head.appendChild(style);

  const overlay = document.createElement("div");
  overlay.id = "arf-global-loading";
  overlay.setAttribute("role","status");
  overlay.setAttribute("aria-label","Loading ARFTECH customer account");
  overlay.innerHTML = '<div class="arf-loading-inner"><img src="/favicon.svg" alt="ARFTECH logo"><div class="arf-loading-tagline">Building practical technology for a connected world</div><div class="arf-loading-track" aria-hidden="true"></div></div>';
  document.body.appendChild(overlay);

  const started = performance.now();
  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    const wait = Math.max(0,1050 - (performance.now() - started));
    window.setTimeout(() => overlay.classList.add("arf-loading-hidden"), wait);
  };
  if (document.readyState === "complete") dismiss();
  else window.addEventListener("load", dismiss, {once:true});
  window.setTimeout(dismiss, 4500);
  // Keep the overlay mounted so it can be reused for page-to-page navigation.
  overlay.setAttribute("aria-hidden","true");
  overlay.addEventListener("transitionend", () => {}, { once: true });
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    let target;
    try { target = new URL(link.href, window.location.href); } catch { return; }
    if (target.origin !== window.location.origin) return;
    if (target.pathname === window.location.pathname && target.search === window.location.search) return;
    dismissed = false;
    overlay.classList.remove("arf-loading-hidden");
    overlay.setAttribute("aria-hidden", "false");
  }, true);
  window.addEventListener("pageshow", () => {
    dismissed = true;
    overlay.classList.add("arf-loading-hidden");
    overlay.setAttribute("aria-hidden", "true");
  });
})();