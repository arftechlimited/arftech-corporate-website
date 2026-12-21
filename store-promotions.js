(() => {
  "use strict";
  const root = document.querySelector(".store-promo-showcase");
  const stage = root?.querySelector("[data-store-promo-stage]");
  if (!root || !stage) return;

  const catalogueBase = (document.querySelector('meta[name="arftech-catalogue-api-base"]')?.content || "https://catalogue-api.arftech.com.ng").trim().replace(/\/+$/, "");
  const driveId = value => {
    try {
      const url = new URL(String(value || ""));
      if (!/(^|\.)drive\.google\.com$/i.test(url.hostname)) return "";
      return url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || url.searchParams.get("id") || "";
    } catch { return ""; }
  };
  const safeHttps = value => {
    try { const url = new URL(String(value || ""), location.href); return url.protocol === "https:" ? url.href : ""; }
    catch { return ""; }
  };
  const imageSource = value => {
    const url = safeHttps(value);
    if (!url) return "";
    const id = driveId(url);
    return id ? "https://drive.google.com/thumbnail?id=" + encodeURIComponent(id) + "&sz=w2000" : url;
  };
  const directVideo = value => {
    const url = safeHttps(value);
    return /\.(mp4|webm|ogg)(?:[?#]|$)/i.test(url) ? url : "";
  };
  const make = (tag, className) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  };

  let slides = [];
  let active = 0;
  let timer = 0;
  let observer = null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function createSlide(product, index) {
    const name = String(product?.name || "").trim();
    const images = Array.isArray(product?.imageUrls) ? product.imageUrls.map(imageSource).filter(Boolean) : [];
    const video = directVideo(product?.videoUrl);
    const driveVideo = !video ? driveId(product?.videoUrl) : "";
    if (!name || (!images.length && !video && !driveVideo)) return null;

    const slide = make("article", "store-promo-slide");
    slide.setAttribute("aria-hidden", "true");
    const visual = make("div", "store-promo-visual");

    if (video) {
      const player = make("video");
      player.src = video;
      player.muted = true;
      player.defaultMuted = true;
      player.playsInline = true;
      player.autoplay = true;
      player.loop = false;
      player.controls = false;
      player.preload = index < 2 ? "auto" : "metadata";
      player.setAttribute("aria-label", name);
      visual.append(player);
    } else if (images.length) {
      const img = make("img");
      img.src = images[0];
      img.alt = name;
      img.loading = index < 2 ? "eager" : "lazy";
      img.decoding = "async";
      img.fetchPriority = index === 0 ? "high" : "auto";
      img.referrerPolicy = "no-referrer";
      if (images.length > 1) {
        let attempt = 0;
        img.addEventListener("error", () => {
          attempt += 1;
          if (attempt < images.length) img.src = images[attempt];
        });
      }
      visual.append(img);
    } else {
      const frame = make("iframe");
      frame.src = "https://drive.google.com/file/d/" + encodeURIComponent(driveVideo) + "/preview?autoplay=1";
      frame.title = name;
      frame.allow = "autoplay; encrypted-media; picture-in-picture";
      frame.allowFullscreen = true;
      frame.loading = index < 2 ? "eager" : "lazy";
      frame.referrerPolicy = "no-referrer";
      visual.append(frame);
    }

    const copy = make("div", "store-promo-copy");
    const heading = make("h2");
    heading.textContent = name;
    copy.append(heading);
    slide.append(visual, copy);
    return slide;
  }

  function pauseInactiveVideos() {
    slides.forEach((slide, index) => {
      const player = slide.querySelector("video");
      if (player && index !== active) {
        player.pause();
        try { player.currentTime = 0; } catch {}
      }
    });
  }

  function show(index) {
    if (!slides.length) return;
    active = (index + slides.length) % slides.length;
    pauseInactiveVideos();
    slides.forEach((slide, i) => {
      const selected = i === active;
      slide.classList.toggle("is-active", selected);
      slide.setAttribute("aria-hidden", String(!selected));
      slide.inert = !selected;
    });
    const current = slides[active];
    const player = current.querySelector("video");
    if (player) {
      try { player.currentTime = 0; } catch {}
      const play = player.play();
      if (play?.catch) play.catch(() => {});
    }
    if (timer) clearTimeout(timer);
    if (!reducedMotion && slides.length > 1) {
      timer = setTimeout(() => show(active + 1), player ? 6500 : 7600);
    }
  }

  function render(products) {
    const nextSlides = (Array.isArray(products) ? products : [])
      .map((product, index) => createSlide(product, index))
      .filter(Boolean)
      .slice(0, 16);
    if (!nextSlides.length) return false;
    if (observer) observer.disconnect();
    if (timer) clearTimeout(timer);
    slides = nextSlides;
    stage.replaceChildren(...slides);
    show(0);
    return true;
  }

  function productsFromStoreCards() {
    const cards = [...document.querySelectorAll("#store-products .store-product-card")];
    return cards.map(card => {
      const name = card.querySelector(".store-product-copy h3")?.textContent?.trim() || "";
      const image = card.querySelector(".store-product-main-image")?.currentSrc || card.querySelector(".store-product-main-image")?.src || "";
      return { name, imageUrls: image ? [image] : [] };
    });
  }

  async function loadCatalogue() {
    try {
      const response = await fetch(catalogueBase + "/public/catalogue/products", {
        headers: { Accept: "application/json" },
        mode: "cors",
        credentials: "omit",
        cache: "no-store"
      });
      if (!response.ok) throw new Error("catalogue_http_" + response.status);
      const data = await response.json();
      if (Array.isArray(data.products) && render(data.products)) return;
    } catch (error) {
      console.warn("Store showcase is waiting for the live catalogue cards.", error);
    }
    if (render(productsFromStoreCards())) return;
    const productRoot = document.querySelector("#store-products");
    if (productRoot && "MutationObserver" in window) {
      observer = new MutationObserver(() => {
        if (render(productsFromStoreCards())) observer.disconnect();
      });
      observer.observe(productRoot, { childList: true, subtree: true });
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (timer) clearTimeout(timer);
      slides.forEach(slide => slide.querySelector("video")?.pause());
    } else if (slides.length) {
      show(active);
    }
  });
  loadCatalogue();
})();