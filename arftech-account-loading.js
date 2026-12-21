/* ARFTECH unified customer loading screen — mobile-first; presentation only. */
(() => {
  "use strict";
  if (document.getElementById("arf-global-loading")) return;

  const style = document.createElement("style");
  style.id = "arf-global-loading-style";
  style.textContent = `
    #arf-global-loading{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;box-sizing:border-box;padding:max(24px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom));overflow:hidden;background:#fff;color:#17221b;opacity:1;visibility:visible;transition:opacity .32s ease,visibility .32s ease}
    #arf-global-loading.arf-loading-hidden{opacity:0;visibility:hidden;pointer-events:none}
    #arf-global-loading:before{content:"";position:absolute;left:50%;top:50%;width:min(94vw,680px);height:min(72svh,760px);transform:translate(-50%,-50%);background:url("https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Africa_detailed_borders_blank.svg/2151px-Africa_detailed_borders_blank.svg.png") center/contain no-repeat;opacity:.025;pointer-events:none;z-index:0}
    #arf-global-loading .arf-loading-inner{position:relative;z-index:1;width:min(100%,480px);box-sizing:border-box;margin:0 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:23px;text-align:center;padding:20px 8px}
    #arf-global-loading img{display:block;width:clamp(58px,16vw,76px);height:clamp(58px,16vw,76px);object-fit:contain;margin:0 auto;animation:arf-logo-glow 2.2s ease-in-out infinite}
    #arf-global-loading .arf-loading-tagline{display:block;width:100%;max-width:440px;margin:0 auto;text-align:center!important;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;font-size:clamp(19px,5.1vw,26px);line-height:1.4;letter-spacing:-.025em;font-weight:600;color:#1b2921;text-wrap:balance}
    #arf-global-loading .arf-loading-track{width:min(150px,48vw);height:3px;margin:2px auto 0;overflow:hidden;border-radius:99px;background:#e8eee9}
    #arf-global-loading .arf-loading-track:after{content:"";display:block;width:42%;height:100%;border-radius:99px;background:#16834d;animation:arf-loading-sweep 1.25s ease-in-out infinite}
    @keyframes arf-logo-glow{0%,100%{filter:drop-shadow(0 0 5px #18a76530)}50%{filter:drop-shadow(0 0 13px #18a76570)}}
    @keyframes arf-loading-sweep{from{transform:translateX(-110%)}to{transform:translateX(260%)}}
    @media(max-width:360px){#arf-global-loading .arf-loading-inner{gap:19px;padding-inline:4px}#arf-global-loading .arf-loading-tagline{font-size:19px}}
    @media(prefers-reduced-motion:reduce){#arf-global-loading,#arf-global-loading *{animation:none!important;transition:none!important}}
  `;
  document.head.appendChild(style);

  const overlay = document.createElement("div");
  overlay.id = "arf-global-loading";
  overlay.setAttribute("role", "status");
  overlay.setAttribute("aria-label", "Loading ARFTECH");
  overlay.setAttribute("aria-hidden", "false");
  overlay.innerHTML = '<div class="arf-loading-inner"><img src="/favicon.svg" alt="ARFTECH logo" width="76" height="76"><p class="arf-loading-tagline">Building practical technology for a connected world</p><div class="arf-loading-track" aria-hidden="true"></div></div>';
  document.body.prepend(overlay);

  let hidden = false;
  const hide = () => {
    if (hidden) return;
    hidden = true;
    overlay.classList.add("arf-loading-hidden");
    overlay.setAttribute("aria-hidden", "true");
  };
  const show = () => {
    hidden = false;
    overlay.classList.remove("arf-loading-hidden");
    overlay.setAttribute("aria-hidden", "false");
  };
  if (document.readyState === "complete") window.setTimeout(hide, 850);
  else window.addEventListener("load", () => window.setTimeout(hide, 850), {once:true});
  window.setTimeout(hide, 4500);

  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    let target;
    try { target = new URL(link.href, window.location.href); } catch { return; }
    if (target.origin !== window.location.origin) return;
    if (target.pathname === window.location.pathname && target.search === window.location.search) return;
    show();
  }, true);
  window.addEventListener("pageshow", hide);
})();