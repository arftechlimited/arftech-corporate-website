/* ARFTECH customer account loading screen — presentation only; no auth or account logic. */
(() => {
  "use strict";
  if (document.getElementById("arf-global-loading")) return;
  const style = document.createElement("style");
  style.id = "arf-global-loading-style";
  style.textContent = `
    #arf-global-loading{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:#fff;color:#17221b;opacity:1;visibility:visible;transition:opacity .38s ease,visibility .38s ease}
    #arf-global-loading.arf-loading-hidden{opacity:0;visibility:hidden;pointer-events:none}
    #arf-global-loading .arf-loading-inner{width:min(88vw,520px);display:flex;flex-direction:column;align-items:center;text-align:center;padding:28px}
    #arf-global-loading img{display:block;width:clamp(54px,9vw,76px);height:clamp(54px,9vw,76px);object-fit:contain;margin-bottom:28px;filter:drop-shadow(0 0 9px #18a76555);animation:arf-logo-glow 2.2s ease-in-out infinite}
    #arf-global-loading .arf-loading-tagline{font-size:clamp(19px,3vw,27px);line-height:1.35;font-weight:600;letter-spacing:-.025em;color:#1b2921;text-wrap:balance;text-shadow:0 0 15px #20a76525}
    #arf-global-loading .arf-loading-track{width:min(190px,55vw);height:3px;margin-top:28px;overflow:hidden;border-radius:9px;background:#e8efe9}
    #arf-global-loading .arf-loading-track:after{content:"";display:block;width:42%;height:100%;border-radius:9px;background:#16834d;animation:arf-loading-sweep 1.25s ease-in-out infinite}
    @keyframes arf-logo-glow{0%,100%{filter:drop-shadow(0 0 5px #18a76530)}50%{filter:drop-shadow(0 0 15px #18a76585)}}
    @keyframes arf-loading-sweep{from{transform:translateX(-110%)}to{transform:translateX(260%)}}
    @media(max-width:360px){#arf-global-loading .arf-loading-tagline{font-size:19px}}
    @media(prefers-reduced-motion:reduce){#arf-global-loading,#arf-global-loading img,#arf-global-loading .arf-loading-track:after{animation:none;transition:none}}
  `;
  document.head.appendChild(style);
  const overlay = document.createElement("div");
  overlay.id = "arf-global-loading";
  overlay.setAttribute("role","status");
  overlay.setAttribute("aria-label","Loading ARFTECH customer account");
  overlay.innerHTML = '<div class="arf-loading-inner"><img src="/favicon.svg" alt="ARFTECH LIMITED"><div class="arf-loading-tagline">Building Practical Technology For a Connected World</div><div class="arf-loading-track" aria-hidden="true"></div></div>';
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
  window.setTimeout(() => overlay.remove(), 5200);
})();