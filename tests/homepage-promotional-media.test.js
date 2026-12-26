"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");

const homepageSlider = fs.readFileSync(path.join(root, "arftech-promo-slider.js"), "utf8");
const homepageStyles = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const showcaseStyles = fs.readFileSync(path.join(root, "homepage-promo-showcase.css"), "utf8");
const commandCentreApp = fs.readFileSync(path.join(root, "command-centre/web/app.js"), "utf8");
const commandCentreStyles = fs.readFileSync(path.join(root, "command-centre/web/styles.css"), "utf8");
const promotionalRoutes = fs.readFileSync(path.join(root, "command-centre/api/src/promotional-posts/routes.ts"), "utf8");

test("homepage and Store fetch promotional posts from the public Command Centre feed", () => {
  assert.ok(homepageSlider.includes("https://command-centre.arftech.com.ng/public/promotional-posts?destination=homepage"));
  assert.ok(!homepageSlider.includes("https://api.arftech.com.ng/public/promotional-posts"));
  const storePromotions = fs.readFileSync(path.join(root, "store-promotions.js"), "utf8");
  assert.ok(storePromotions.includes("https://command-centre.arftech.com.ng/public/promotional-posts?destination=store"));
  assert.ok(!storePromotions.includes("https://api.arftech.com.ng/public/promotional-posts"));
});

test("homepage chooses a fresh random promotional slide at every transition", () => {
  assert.ok(homepageSlider.includes("Math.floor(Math.random() * slides.length)"));
  assert.ok(homepageSlider.includes("const randomNext = () =>"));
  assert.ok(homepageSlider.includes("Math.floor(Math.random() * (slides.length - 1))"));
  assert.ok(homepageSlider.includes("return candidate >= active ? candidate + 1 : candidate"));
  assert.ok(homepageSlider.includes("setInterval(() => show(randomNext()), 16000)"));
  assert.ok(homepageSlider.includes("show(randomNext()); start();"));
  assert.ok(homepageSlider.includes("track.replaceChildren(...posts.map(makeManagedSlide))"));
  assert.ok(homepageSlider.includes("dots.forEach(dot => dot.addEventListener('click', () => { show(Number(dot.dataset.promoDot)); start(); }))"));
  assert.ok(!homepageSlider.includes("show(active + 1)"));
  assert.ok(!homepageSlider.includes("show(active - 1)"));
  assert.ok(!homepageSlider.includes("posts.sort("));
  assert.ok(!homepageSlider.includes("posts.reverse("));
});

test("homepage promotional media uses the Google Drive preview player for shared videos", () => {
  assert.ok(homepageSlider.includes("drive.google.com/file/d/"));
  assert.ok(homepageSlider.includes("/preview"));
  assert.ok(homepageSlider.includes("player.allowFullscreen = true"));
  assert.ok(homepageSlider.includes("/preview?autoplay=1&mute=1"));
  assert.ok(homepageSlider.includes("player.allow = 'autoplay; fullscreen; picture-in-picture'"));
  assert.ok(homepageSlider.includes("drive.google.com/thumbnail?id="));
  assert.ok(!homepageSlider.includes("drive.google.com/uc?export=download&id="));
});

test("homepage direct-file promotional videos are muted by default and user controlled", () => {
  assert.ok(homepageSlider.includes("video.controls = false"));
  assert.ok(homepageSlider.includes("video.playsInline = true"));
  assert.ok(homepageSlider.includes("video.muted = true"));
  assert.ok(homepageSlider.includes("video.defaultMuted = true"));
  assert.ok(homepageSlider.includes("video.autoplay = true"));
  assert.ok(homepageSlider.includes("video.loop = true"));
  assert.ok(homepageSlider.includes("const video = slide.querySelector('video')"));
  assert.ok(homepageSlider.includes("if (!selected) {"))
  assert.ok(homepageSlider.includes("frame.dataset.src"));
  assert.ok(homepageSlider.includes("frame.src = 'about:blank'"));
  assert.ok(homepageSlider.includes("video.preload = 'auto'"));
  assert.ok(homepageSlider.includes("nextVideo.load()"));
  assert.ok(!homepageSlider.includes("className = 'promo-video-sound'"));
  assert.ok(!homepageSlider.includes("video.muted = !video.muted"));
});


test("Command Centre promotional posts upload media to R2 before publishing", () => {
  assert.ok(commandCentreApp.includes('name="mediaFile" type="file"'));
  assert.ok(commandCentreApp.includes('"/api/admin/promotional-posts/media"'));
  assert.ok(commandCentreApp.includes('"X-Media-Content-Type":mime'));
  assert.ok(commandCentreApp.includes('payload.mediaUrl=uploaded.mediaUrl'));
  assert.ok(commandCentreApp.includes('Upload an image or video') || commandCentreApp.includes('Upload image or video'));
  assert.ok(commandCentreApp.includes("200*1024*1024"));
  assert.ok(commandCentreApp.includes("Videos: up to 200 MB"));
  assert.ok(promotionalRoutes.includes('limit: "200mb"'));
  assert.ok(promotionalRoutes.includes("200*1024*1024"));
});

test("homepage promotional media uses a high-definition 16:9 frame", () => {
  assert.ok(homepageStyles.includes("aspect-ratio:16/9;min-height:300px;max-height:560px"));
});

test("Command Centre Drive video previews use the Google Drive preview player", () => {
  assert.ok(commandCentreApp.includes("drive.google.com/uc?export=download&id="));
  assert.ok(commandCentreApp.includes('drive.google.com/file/d/"+encodeURIComponent(driveId)+"/preview'));
  assert.ok(commandCentreApp.includes('document.createElement("video")'));
  assert.ok(commandCentreApp.includes("video.defaultMuted=true"));
  assert.ok(commandCentreApp.includes('video.setAttribute("muted","")'));
  assert.ok(commandCentreApp.includes('drive.google.com/file/d/"+encodeURIComponent(driveId)+"/preview'));
  assert.ok(commandCentreStyles.includes("aspect-ratio:16/9;min-height:0;max-height:360px"));
});


test("homepage promotional posts use a full-width half-screen media showcase", () => {
  assert.ok(homepageSlider.includes("/homepage-promo-showcase.css"));
  assert.ok(homepageSlider.includes("root.classList.add('has-managed-promotions')"));
  assert.ok(showcaseStyles.includes("height: clamp(360px, 54svh, 640px)"));
  assert.ok(showcaseStyles.includes("height: clamp(360px, 58svh, 720px)"));
  assert.ok(showcaseStyles.includes("height: clamp(340px, 50svh, 520px)"));
  assert.ok(showcaseStyles.includes("height: clamp(300px, 48svh, 520px)"));
  assert.ok(showcaseStyles.includes("object-fit: cover !important"));
  assert.ok(showcaseStyles.includes("object-position: center center"));
  assert.ok(showcaseStyles.includes("position: absolute"));
});


test("promotional posts support optional click-through destinations and clean hero presentation", () => {
  assert.ok(commandCentreApp.includes('name="destinationUrl"'));
  assert.ok(commandCentreApp.includes('destinationUrl:String(v.destinationUrl||"").trim()||null'));
  assert.ok(commandCentreApp.includes('f.elements.destinationUrl.value=p.destinationUrl||""'));
  assert.ok(homepageSlider.includes('const destination = safeLink(post.destinationUrl)'));
  assert.ok(homepageSlider.includes('link.append(panel)'));
  assert.ok(!homepageSlider.includes("className = 'promo-video-sound'"));
  assert.ok(showcaseStyles.includes("height: clamp(360px, 62svh, 720px)"));
  assert.ok(showcaseStyles.includes("font-weight: 600"));
  assert.ok(showcaseStyles.includes("height: clamp(320px, 54svh, 560px)"));
  assert.ok(showcaseStyles.includes(".promo-counter"));
});


test("homepage promotional feed bypasses intermediary caches and keeps slide controls available", () => {
  assert.ok(promotionalRoutes.includes('"no-store, no-cache, must-revalidate, max-age=0"'));
  assert.ok(homepageSlider.includes("cache: 'no-store'"));
  assert.ok(homepageSlider.includes("headers: { Accept: 'application/json' }"));
  assert.ok(homepageSlider.includes("CORS-simple"));
  assert.ok(!homepageSlider.includes("'Cache-Control': 'no-cache'"));
  assert.ok(!homepageSlider.includes("'Pragma': 'no-cache'"));
  assert.ok(showcaseStyles.includes(".promo-showcase.has-managed-promotions [data-promo-pause] { display: flex; }"));
  assert.ok(showcaseStyles.includes("font-weight: 600"));
  assert.ok(!showcaseStyles.includes("font-weight: 800"));
});


test("homepage keeps only the neutral brand hero as fallback until current managed posts load", () => {
  const homepageHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.ok(homepageHtml.includes('class="promo-slide promo-slide-brand is-active"'));
  assert.ok(!homepageHtml.includes('class="promo-slide promo-slide-feature"'));
  assert.ok(!homepageHtml.includes('class="promo-slide promo-slide-message"'));
  assert.ok(!homepageHtml.includes('data-promo-dot="1"'));
  assert.ok(homepageSlider.includes("track.replaceChildren(...posts.map(makeManagedSlide))"));
  assert.ok(homepageSlider.includes("loadManagedPosts().finally(initialise)"));
});
