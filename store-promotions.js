(() => {
  "use strict";
  const root = document.querySelector(".store-promo-showcase");
  const stage = root?.querySelector("[data-store-promo-stage]");
  if (!root || !stage) return;

  const catalogueBase = (document.querySelector('meta[name="arftech-catalogue-api-base"]')?.content || "https://catalogue-api.arftech.com.ng").trim().replace(/\\/+$/, "");
  const safeHttps = value => {
    try { const url = new URL(String(value || ""), location.href); return url.protocol === "https:" ? url.href : ""; }
    catch { return ""; }
  };
  const driveId = value => {
    try {
      const url = new URL(String(value || ""));
      if (!/(^|\\.)drive\\.google\\.com$/i.test(url.hostname)) return "";
      return url.pathname.match(/\\/file\\/d\\/([^/]+)/)?.[1] || url.searchParams.get("id") || "";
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
    if (/\\.(mp4|webm|ogg)(?:[?#]|$)/i.test(url)) return { type: "video", source: url };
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
    const imagePool = shuffle(images);
    const videoPool = shuffle(videos);
    const result = [];
    let imageIndex = 0, videoIndex = 0, previousProduct = "";
    const total = images.length + videos.length;
    for (let guard = 0; result.length < total && guard < total * 4 + 6; guard++) {
      for (let slot = 0; slot < 2 && imageIndex < imagePool.length; slot++) {
        let pick = imagePool[imageIndex++];
        if (pick.productId === previousProduct && imageIndex < imagePool.length) {
          const alternative = imagePool.findIndex((item, idx) => idx >= imageIndex && item.productId !== previousProduct);
          if (alternative >= 0) {
            const [other] = imagePool.splice(alternative, 1);
            imagePool.splice(imageIndex - 1, 0, pick);
            pick = other;
          }
        }
        result.push(pick);
        previousProduct = pick.productId;
      }
      if (videoIndex < videoPool.length) {
        let pick = videoPool[videoIndex++];
        if (pick.productId === previousProduct && videoIndex < videoPool.length) {
          const alternative = videoPool.findIndex((item, idx) => idx >= videoIndex && item.productId !== previousProduct);
          if (alternative >= 0) {
            const [other] = videoPool.splice(alternative, 1);
            videoPool.splice(videoIndex - 1, 0, pick);
            pick = other;
          }
        }
        result.push(pick);
        previousProduct = pick.productId;
      }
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
      stage.querySelector("video")?.pause();
    } else if (sequence.length) showActive();
  });
  loadCatalogue();
})();