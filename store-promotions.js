(() => {
  "use strict";
  const root = document.querySelector(".store-promo-showcase");
  const stage = root?.querySelector("[data-store-promo-stage]");
  if (!root || !stage) return;

  const catalogueBase = (document.querySelector('meta[name="arftech-catalogue-api-base"]')?.content || "https://catalogue-api.arftech.com.ng").trim().replace(/\/+$/, "");
  const safeHttps = value => {
    try { const url = new URL(String(value || ""), location.href); return url.protocol === "https:" ? url.href : ""; }
    catch { return ""; }
  };
  const driveId = value => {
    try {
      const url = new URL(String(value || ""));
      if (!/(^|\.)drive\.google\.com$/i.test(url.hostname)) return "";
      return url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || url.searchParams.get("id") || "";
    } catch { return ""; }
  };
  const imageSource = value => {
    const url = safeHttps(value);
    if (!url) return "";
    const id = driveId(url);
    return id ? "https://drive.google.com/thumbnail?id=" + encodeURIComponent(id) + "&sz=w2000" : url;
  };
  const videoSource = value => {
    const url = safeHttps(value);
    if (!url) return null;
    const id = driveId(url);
    if (id) return { type: "drive-video", source: "https://drive.google.com/file/d/" + encodeURIComponent(id) + "/preview?autoplay=1&mute=1" };
    if (/\.(mp4|webm|ogg)(?:[?#]|$)/i.test(url)) return { type: "video", source: url };
    return null;
  };
  const make = (tag, className) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  };
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let sequence = [];
  let active = 0;
  let timer = 0;
  let observer = null;
  let lastProductId = "";

  function shuffle(items) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function productMedia(products) {
    const images = [];
    const videos = [];
    (Array.isArray(products) ? products : []).forEach((product, productIndex) => {
      const name = String(product?.name || "").trim();
      if (!name) return;
      const productId = String(product.id || product._id || name + "-" + productIndex);
      (Array.isArray(product.imageUrls) ? product.imageUrls : []).forEach((value, imageIndex) => {
        const source = imageSource(value);
        if (source) images.push({ type: "image", source, name, productId, key: productId + "-image-" + imageIndex });
      });
      const video = videoSource(product.videoUrl);
      if (video) videos.push({ ...video, name, productId, key: productId + "-video" });
    });
    return { images, videos };
  }
  function buildSequence(products) {
    const { images, videos } = productMedia(products);
    if (!images.length && !videos.length) return [];
    let imagePool = [], videoPool = [], imageIndex = 0, videoIndex = 0;
    let previousProduct = "";
    const refill = (pool, source) => shuffle(source);
    const pick = (source, kind) => {
      let pool = kind === "image" ? imagePool : videoPool;
      let index = kind === "image" ? imageIndex : videoIndex;
      if (index >= pool.length) {
        pool = refill(pool, source);
        index = 0;
      }
      if (!pool.length) return null;
      let candidate = pool[index];
      if (candidate.productId === previousProduct && pool.length > 1) {
        const alternative = pool.findIndex((item, idx) => idx >= index && item.productId !== previousProduct);
        if (alternative >= 0) {
          [pool[index], pool[alternative]] = [pool[alternative], pool[index]];
          candidate = pool[index];
        }
      }
      if (kind === "image") { imagePool = pool; imageIndex = index + 1; }
      else { videoPool = pool; videoIndex = index + 1; }
      previousProduct = candidate.productId;
      return candidate;
    };
    imagePool = refill(imagePool, images);
    videoPool = refill(videoPool, videos);
    const result = [];
    for (let round = 0; round < 12; round++) {
      for (let slot = 0; slot < 2; slot++) {
        const image = pick(images, "image");
        if (image) result.push(image);
      }
      const video = pick(videos, "video");
      if (video) result.push(video);
    }
    return result;
  }
  function renderMedia(item) {
    const slide = make("article", "store-promo-slide is-active");
    slide.setAttribute("aria-hidden", "false");
    const visual = make("div", "store-promo-visual");
    if (item.type === "image") {
      const img = make("img");
      img.src = item.source;
      img.alt = item.name;
      img.loading = "eager";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", advance, { once: true });
      visual.append(img);
    } else if (item.type === "video") {
      const player = make("video");
      player.src = item.source;
      player.muted = true;
      player.defaultMuted = true;
      player.playsInline = true;
      player.autoplay = true;
      player.controls = false;
      player.loop = false;
      player.preload = "auto";
      player.setAttribute("aria-label", item.name);
      player.addEventListener("ended", advance, { once: true });
      player.addEventListener("error", advance, { once: true });
      visual.append(player);
    } else {
      const frame = make("iframe");
      frame.src = item.source;
      frame.title = item.name;
      frame.allow = "autoplay; encrypted-media; picture-in-picture";
      frame.allowFullscreen = true;
      frame.loading = "eager";
      frame.referrerPolicy = "no-referrer";
      visual.append(frame);
    }
    const copy = make("div", "store-promo-copy");
    const heading = make("h2");
    heading.textContent = item.name;
    copy.append(heading);
    slide.append(visual, copy);
    return slide;
  }
  function advance() {
    if (!sequence.length) return;
    if (timer) clearTimeout(timer);
    active = (active + 1) % sequence.length;
    showActive();
  }
  function showActive() {
    if (!sequence.length) return;
    stage.replaceChildren(renderMedia(sequence[active]));
    const item = sequence[active];
    const player = stage.querySelector("video");
    if (player) {
      const play = player.play();
      if (play?.catch) play.catch(() => {});
    }
    if (timer) clearTimeout(timer);
    if (!reducedMotion) timer = setTimeout(advance, item.type === "image" ? 5600 : 12000);
  }
  function renderVisionFallback() {
    if (timer) clearTimeout(timer);
    const slide = make("article", "store-promo-slide is-active store-vision-slide");
    const visual = make("div", "store-promo-vision-visual");
    visual.innerHTML = '<svg viewBox="0 0 900 500" role="img" aria-label="Connected technology network linking Nigeria, Africa and the world"><defs><radialGradient id="arfGlow"><stop offset="0" stop-color="#20d978" stop-opacity=".8"/><stop offset="1" stop-color="#20d978" stop-opacity="0"/></radialGradient></defs><circle cx="450" cy="250" r="205" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="1"/><circle cx="450" cy="250" r="150" fill="none" stroke="rgba(32,217,120,.22)" stroke-width="1"/><path d="M450 42V458M242 250H658M303 103 597 397M597 103 303 397" stroke="rgba(255,255,255,.12)" stroke-width="1"/><path d="M423 128 470 143 493 179 482 214 504 247 485 278 470 325 444 368 419 347 405 305 379 270 390 228 369 191 389 158Z" fill="rgba(32,217,120,.12)" stroke="#20d978" stroke-width="2.5"/><path d="M450 250 450 42M450 250 658 250M450 250 303 397M450 250 597 103" stroke="#20d978" stroke-opacity=".6" stroke-width="1.5" stroke-dasharray="5 9"/><circle cx="450" cy="250" r="9" fill="#20d978"/><circle cx="450" cy="250" r="34" fill="url(#arfGlow)"/><circle cx="423" cy="128" r="5" fill="#fff"/><circle cx="485" cy="278" r="6" fill="#20d978"/><circle cx="658" cy="250" r="5" fill="#fff"/><circle cx="303" cy="397" r="5" fill="#20d978"/><circle cx="597" cy="103" r="5" fill="#fff"/></svg>';
    const copy = make("div", "store-promo-copy store-vision-copy");
    const heading = make("h2");
    heading.textContent = "From Nigeria. Across Africa. Connected to the world.";
    const message = make("p");
    message.textContent = "Building practical technology, digital services and infrastructure for what comes next.";
    copy.append(heading, message);
    slide.append(visual, copy);
    stage.replaceChildren(slide);
    sequence = [];
    if (!reducedMotion) timer = setTimeout(() => { loadCatalogue(); }, 12000);
  }
  function render(products) {
    const next = buildSequence(products);
    if (!next.length) return false;
    if (observer) observer.disconnect();
    if (timer) clearTimeout(timer);
    sequence = next;
    active = 0;
    showActive();
    return true;
  }
  function productsFromStoreCards() {
    return [...document.querySelectorAll("#store-products .store-product-card")].map(card => {
      const name = card.querySelector(".store-product-copy h3")?.textContent?.trim() || "";
      const image = card.querySelector(".store-product-main-image")?.currentSrc || card.querySelector(".store-product-main-image")?.src || "";
      return { name, imageUrls: image ? [image] : [] };
    });
  }
  async function loadCatalogue() {
    try {
      const response = await fetch(catalogueBase + "/public/catalogue/products", {
        headers: { Accept: "application/json" }, mode: "cors", credentials: "omit", cache: "no-store"
      });
      if (!response.ok) throw new Error("catalogue_http_" + response.status);
      const data = await response.json();
      if (Array.isArray(data.products) && render(data.products)) return;
    } catch (error) {
      console.warn("Store showcase is waiting for the live catalogue.", error);
    }
    if (render(productsFromStoreCards())) return;
    renderVisionFallback();
    const productRoot = document.querySelector("#store-products");
    if (productRoot && "MutationObserver" in window) {
      observer = new MutationObserver(() => {
        if (render(productsFromStoreCards())) { if (timer) clearTimeout(timer); observer.disconnect(); }
      });
      observer.observe(productRoot, { childList: true, subtree: true });
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (timer) clearTimeout(timer);
      stage.querySelector("video")?.pause();
    } else if (sequence.length) showActive();
  });
  loadCatalogue();
})();