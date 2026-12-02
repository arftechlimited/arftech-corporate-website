(() => {
"use strict";

let storeItems = [];
const categoryRoot = document.querySelector("#store-categories");
const productRoot = document.querySelector("#store-products");
const resultTitle = document.querySelector("#store-result-title");
const resultCount = document.querySelector("#store-result-count");
const sortSelect = document.querySelector("#store-sort");
const enquirySection = document.querySelector("#store-enquiry");
const enquiryPanel = enquirySection?.querySelector(".store-form-panel");
const enquiryForm = document.querySelector("#store-enquiry-form");
const enquiryItem = document.querySelector("#store-item");
const enquiryProductId = document.querySelector("#store-product-id");
// Keep Store wallet payments disabled until the customer identity and checkout APIs are aligned and end-to-end tested.
const STORE_WALLET_CHECKOUT_ENABLED = false;
const STORE_AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
const STORE_PLATFORM_API = "https://arftech-platform-api-mc83.onrender.com";
let storeAuth;
let storeAuthReady;
async function getStoreCustomerToken() {
  if (!storeAuthReady) {
    storeAuthReady = import("https://esm.sh/@neondatabase/auth@latest?bundle").then(({ createInternalNeonAuth }) => {
      if (typeof createInternalNeonAuth !== "function") throw new Error("Customer sign-in is temporarily unavailable.");
      storeAuth = createInternalNeonAuth(STORE_AUTH_URL);
      if (typeof storeAuth.getJWTToken !== "function") throw new Error("Secure customer session is unavailable.");
      return storeAuth;
    });
  }
  await storeAuthReady;
  const token = await storeAuth.getJWTToken();
  if (typeof token !== "string" || !token) throw new Error("Please sign in to your ARFTECH account before purchasing.");
  return token;
}
function isStorePayable(item) {
  return !!item && item.verified === true && item.paymentEnabled === true && item.isPublished === true &&
    item.workflowStatus === "approved" && String(item.currency || "").toUpperCase() === "NGN" &&
    String(item.availability || "").toLowerCase().replace(/[ -]/g, "_") === "in_stock" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(item.id || "")) &&
    Number.isFinite(Number(item.price)) && Number(item.price) > 0;
}


function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}


function googleDriveFileId(value) {
  try {
    const url = new URL(String(value));
    if (!/drive\.google\.com$/.test(url.hostname)) return "";
    const pathMatch = url.pathname.match(/\/file\/d\/([^/]+)/);
    return pathMatch?.[1] || url.searchParams.get("id") || "";
  } catch { return ""; }
}

function displayImageUrl(value) {
  const id = googleDriveFileId(value);
  return id ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1600` : value;
}

function displayVideoUrl(value) {
  const id = googleDriveFileId(value);
  return id ? `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview` : "";
}
function setupEnquiryDialog() {
  if (!enquiryPanel || !enquiryForm) return null;
  const dialog = document.createElement("dialog");
  dialog.className = "store-enquiry-dialog";
  dialog.setAttribute("aria-labelledby", "store-dialog-title");
  dialog.innerHTML = '<div class="store-dialog-head"><div><div class="section-kicker">ARFTECH / UNIQUE STORE</div><h2 id="store-dialog-title">Make an <em>enquiry.</em></h2><p>Tell us what you need. Our team will follow up with the relevant details.</p></div><button class="store-dialog-close" type="button" aria-label="Close enquiry form">×</button></div>';
  dialog.append(enquiryPanel);
  document.body.append(dialog);
  enquirySection?.remove();
  dialog.querySelector(".store-dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  return dialog;
}
const enquiryDialog = setupEnquiryDialog();

function openEnquiry(item) {
  if (!enquiryDialog || !enquiryItem) return;
  enquiryItem.value = item.name;
  if (enquiryProductId) enquiryProductId.value = item.id;
  const note = document.querySelector("#store-form-note");
  if (note) note.textContent = "";
  enquiryDialog.showModal();
  enquiryItem.focus();
}


function setupCheckoutDialog() {
  const dialog = document.createElement("dialog");
  dialog.className = "store-checkout-dialog";
  dialog.setAttribute("aria-labelledby", "store-checkout-title");
  dialog.innerHTML = '<div class="store-checkout-head"><div><div class="section-kicker">ARFTECH / SECURE CHECKOUT</div><h2 id="store-checkout-title">Buy with your <em>ARFTECH Wallet.</em></h2><p>Review your order. Your wallet is only charged after you confirm.</p></div><button class="store-checkout-close" type="button" aria-label="Close checkout">×</button></div><div class="store-checkout-product"></div><label for="store-checkout-quantity">Quantity</label><select id="store-checkout-quantity"></select><div class="store-checkout-total"><span>Total to pay</span><strong id="store-checkout-total">₦0.00</strong></div><p class="store-checkout-status" role="status" aria-live="polite"></p><div class="store-checkout-actions"><a class="store-checkout-signin" href="account.html">Sign in / Create account</a><button class="store-checkout-confirm" type="button">Confirm purchase</button></div><p class="store-checkout-footnote">Prices are revalidated by ARFTECH before payment. Orders appear in your customer dashboard.</p>';
  document.body.append(dialog);
  dialog.querySelector(".store-checkout-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  return dialog;
}
const checkoutDialog = setupCheckoutDialog();
let checkoutSelection = null;
const checkoutKeys = new Map();
function checkoutKeyFor(item, quantity) {
  const key = String(item.id) + ":" + String(quantity);
  if (checkoutKeys.has(key)) return checkoutKeys.get(key);
  const storageKey = "arftech-store-checkout:" + key;
  let idempotencyKey = "";
  try { idempotencyKey = sessionStorage.getItem(storageKey) || ""; } catch {}
  if (!idempotencyKey) {
    idempotencyKey = crypto.randomUUID();
    try { sessionStorage.setItem(storageKey, idempotencyKey); } catch {}
  }
  checkoutKeys.set(key, idempotencyKey);
  return idempotencyKey;
}
function clearCheckoutKey(item, quantity) {
  const key = String(item.id) + ":" + String(quantity);
  checkoutKeys.delete(key);
  try { sessionStorage.removeItem("arftech-store-checkout:" + key); } catch {}
}
function formatStoreNaira(value) { return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(value); }
function updateCheckoutTotal() {
  if (!checkoutSelection) return;
  const quantity = Number(checkoutDialog.querySelector("#store-checkout-quantity").value || 1);
  checkoutSelection.idempotencyKey = checkoutKeyFor(checkoutSelection.item, quantity);
  checkoutDialog.querySelector("#store-checkout-total").textContent = formatStoreNaira(Number(checkoutSelection.item.price) * quantity);
}
function openStoreCheckout(item) {
  if (!STORE_WALLET_CHECKOUT_ENABLED || !isStorePayable(item)) return;
  checkoutSelection = { item, idempotencyKey: "" };
  const product = checkoutDialog.querySelector(".store-checkout-product");
  product.replaceChildren();
  const name = document.createElement("strong"); name.textContent = item.name;
  const price = document.createElement("span"); price.textContent = formatStoreNaira(Number(item.price)) + " each";
  product.append(name, price);
  const quantity = checkoutDialog.querySelector("#store-checkout-quantity");
  quantity.replaceChildren(...Array.from({ length: 20 }, (_, index) => { const option = document.createElement("option"); option.value = String(index + 1); option.textContent = String(index + 1); return option; }));
  quantity.value = "1";
  quantity.onchange = updateCheckoutTotal;
  checkoutDialog.querySelector(".store-checkout-status").textContent = "";
  checkoutDialog.querySelector(".store-checkout-confirm").disabled = false;
  checkoutDialog.querySelector(".store-checkout-confirm").textContent = "Confirm purchase";
  checkoutDialog.querySelector(".store-checkout-signin").textContent = "Sign in / Create account";
  checkoutDialog.querySelector(".store-checkout-signin").href = "account.html";
  updateCheckoutTotal();
  checkoutDialog.showModal();
}
checkoutDialog.querySelector(".store-checkout-confirm").addEventListener("click", async () => {
  if (!STORE_WALLET_CHECKOUT_ENABLED) {
    checkoutDialog.querySelector(".store-checkout-status").textContent = "Wallet checkout is temporarily unavailable while secure account integration is completed.";
    return;
  }
  if (!checkoutSelection) return;
  const button = checkoutDialog.querySelector(".store-checkout-confirm");
  const status = checkoutDialog.querySelector(".store-checkout-status");
  const quantity = Number(checkoutDialog.querySelector("#store-checkout-quantity").value || 1);
  button.disabled = true; button.textContent = "Processing securely…"; status.textContent = "Verifying your account and wallet. Please wait.";
  try {
    const token = await getStoreCustomerToken();
    const response = await fetch(STORE_PLATFORM_API + "/api/customer/store-checkout", {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + token },
      cache: "no-store", body: JSON.stringify({ idempotency_key: checkoutSelection.idempotencyKey, items: [{ product_id: checkoutSelection.item.id, quantity }] })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (result.error === "insufficient_wallet_balance") throw new Error("Insufficient wallet balance. Required: " + formatStoreNaira(Number(result.required || 0)) + "; available: " + formatStoreNaira(Number(result.available || 0)) + ". Fund your wallet and retry.");
      if (response.status === 401 || result.error === "unauthorized") throw new Error("Please sign in to your ARFTECH account, then return to the Store to complete checkout.");
      if (result.error === "product_not_available_for_payment") throw new Error("This product is no longer available for online payment. Please make an enquiry.");
      throw new Error(result.error === "catalogue_temporarily_unavailable" ? "Product verification is temporarily unavailable. Please try again shortly." : "We could not complete checkout. Please retry safely.");
    }
    const order = result.order || {};
    const confirmedTotal = Number(order.grand_total);
    const totalText = Number.isFinite(confirmedTotal) && confirmedTotal >= 0
      ? " Total charged: " + formatStoreNaira(confirmedTotal) + "."
      : "";
    status.textContent = (result.already_processed ? "This purchase was already processed. " : "Purchase confirmed. ") +
      "Order: " + (order.order_number || order.id || "created") + "." + totalText + " View it in My Account.";
    button.textContent = "Purchase confirmed";
    clearCheckoutKey(checkoutSelection.item, quantity);
    const signIn = checkoutDialog.querySelector(".store-checkout-signin"); signIn.textContent = "View my orders"; signIn.href = "customer-dashboard-live.html#orders";
  } catch (error) {
    status.textContent = error.message || "Checkout could not be completed. Please try again.";
    button.disabled = false; button.textContent = "Retry securely";
  }
});

function setupMediaViewer() {
  const dialog = document.createElement("dialog");
  dialog.className = "store-media-dialog";
  dialog.setAttribute("aria-label", "Product media viewer");
  dialog.innerHTML = '<button class="store-media-close" type="button" aria-label="Close media viewer">×</button><div class="store-media-stage"></div>';
  document.body.append(dialog);
  dialog.querySelector(".store-media-close").addEventListener("click", () => {
    const frame = dialog.querySelector("iframe");
    if (frame) frame.src = "about:blank";
    dialog.close();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      const frame = dialog.querySelector("iframe");
      if (frame) frame.src = "about:blank";
      dialog.close();
    }
  });
  return dialog;
}
const mediaViewer = setupMediaViewer();

const detailsDialog = (() => {
  const dialog = document.createElement("dialog");
  dialog.className = "store-details-dialog";
  dialog.setAttribute("aria-label", "Full product details");
  dialog.innerHTML = '<button class="store-details-close" type="button" aria-label="Close product details">×</button><div class="store-details-content"></div>';
  document.body.append(dialog);
  dialog.querySelector(".store-details-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  return dialog;
})();
function openProductDetails(item) {
  if (!detailsDialog || !item) return;
  const specs = item.specifications && typeof item.specifications === "object" ? item.specifications : {};
  const section = (heading, value) => {
    if (!value || (Array.isArray(value) && !value.length)) return "";
    const content = Array.isArray(value)
      ? '<ul>' + value.map(entry => '<li>' + escapeHTML(entry) + '</li>').join("") + '</ul>'
      : '<p>' + escapeHTML(value).replace(/\n/g, "<br>") + '</p>';
    return '<section class="store-detail-section"><h3>' + heading + '</h3>' + content + '</section>';
  };
  const availability = ({in_stock:"In stock",limited:"Limited availability",out_of_stock:"Currently unavailable",on_request:"Availability on request"})[item.availability] || "Contact us to confirm";
  const content = detailsDialog.querySelector(".store-details-content");
  content.innerHTML =
    '<div class="store-details-kicker">ARFTECH / UNIQUE STORE</div>' +
    '<div class="store-details-heading"><div><span class="store-details-category">' + escapeHTML(item.category || "Product") + '</span><h2>' + escapeHTML(item.name) + '</h2><p>' + escapeHTML(item.description || "") + '</p></div><div class="store-details-availability">' + escapeHTML(availability) + '</div></div>' +
    section("Full product description", specs.fullDescription) +
    section("Key features", specs.keyFeatures) +
    section("Key benefits", specs.keyBenefits) +
    section("Technical specifications", specs.technicalSpecifications) +
    section("Application instructions", specs.applicationInstructions) +
    section("Safety information", specs.safetyInformation) +
    '<div class="store-details-footer"><span>' + (item.price && Number(item.price) > 0 ? "₦" + Number(item.price).toLocaleString("en-NG") : "Price on request") + '</span><button class="store-enquire-button" type="button" data-detail-enquire="' + escapeHTML(item.id) + '">Enquire about this product <b>↗</b></button></div>' +
    (item.brochureUrl ? '<a class="store-details-brochure" href="' + escapeHTML(item.brochureUrl) + '" target="_blank" rel="noopener noreferrer">View product brochure ↗</a>' : "");
  detailsDialog.showModal();
}


function openMediaViewer(type, source, title) {
  if (!mediaViewer || !source) return;
  const stage = mediaViewer.querySelector(".store-media-stage");
  if (type === "video") {
    stage.innerHTML = '<iframe src="' + escapeHTML(source) + '" title="' + escapeHTML(title) + ' product video" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
  } else {
    stage.innerHTML = '<img src="' + escapeHTML(source) + '" alt="' + escapeHTML(title) + '">';
  }
  mediaViewer.showModal();
}

function productDate(item) {
  const value = item.publishedAt || item.published_at || item.createdAt || item.created_at || item.updatedAt || item.updated_at;
  const time = value ? new Date(value).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
}

function isNewProduct(item) {
  // Only publication/creation dates qualify; editing an old listing must not make it new.
  const value = item.publishedAt || item.published_at || item.createdAt || item.created_at;
  const time = value ? new Date(value).getTime() : 0;
  if (!Number.isFinite(time) || time <= 0) return false;
  const age = Date.now() - time;
  return age >= 0 && age <= 14 * 24 * 60 * 60 * 1000;
}

function sortCatalogueItems(items) {
  const mode = sortSelect?.value || "recommended";
  const copy = [...items];
  const byDateDesc = (a, b) => productDate(b) - productDate(a);
  if (mode === "newest") return copy.sort(byDateDesc);
  if (mode === "oldest") return copy.sort((a, b) => productDate(a) - productDate(b));
  if (mode === "name") return copy.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" }));
  if (mode === "price-low" || mode === "price-high") {
    return copy.sort((a, b) => {
      const pa = Number(a.price), pb = Number(b.price);
      const hasA = Number.isFinite(pa) && pa > 0, hasB = Number.isFinite(pb) && pb > 0;
      if (hasA !== hasB) return hasA ? -1 : 1;
      if (!hasA) return String(a.name || "").localeCompare(String(b.name || ""));
      return mode === "price-low" ? pa - pb : pb - pa;
    });
  }

  // Recommended: rotate across categories. Within each category, approved
  // featured items lead, followed by the newest published items.
  const preferred = ["Agriculture", "Health and wellness", "Phones and accessories", "ICT infrastructure", "General Products & Supplies"];
  const buckets = new Map();
  for (const item of copy) {
    const key = String(item.category || "Other");
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }
  const categoryNames = [
    ...preferred.filter(name => buckets.has(name)),
    ...[...buckets.keys()].filter(name => !preferred.includes(name)).sort((a, b) => a.localeCompare(b))
  ];
  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => Number(b.featured === true) - Number(a.featured === true) || byDateDesc(a, b));
  }
  const rotated = [];
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (const category of categoryNames) {
      const bucket = buckets.get(category);
      if (bucket?.length) {
        rotated.push(bucket.shift());
        remaining = true;
      }
    }
  }
  return rotated;
}

function renderStore(selectedCategory = "All categories") {
  if (!categoryRoot || !productRoot) return;
  const standardCategories = ["Agriculture", "Health and wellness", "Phones and accessories", "ICT infrastructure", "General Products & Supplies"];
  const discoveredCategories = [...new Set(storeItems.map(item => String(item.category || "").trim()).filter(Boolean))]
    .filter(category => !standardCategories.includes(category))
    .sort((a, b) => a.localeCompare(b));
  const categories = ["All categories", ...standardCategories, ...discoveredCategories];
  categoryRoot.innerHTML = categories.map(category => {
    const count = category === "All categories" ? storeItems.length : storeItems.filter(x => x.category === category).length;
    return `<button class="store-category${category === selectedCategory ? " active" : ""}" type="button" data-category="${escapeHTML(category)}" aria-pressed="${category === selectedCategory}">${escapeHTML(category)} <span class="store-category-count">${count}</span></button>`;
  }).join("");
  const filtered = selectedCategory === "All categories" ? storeItems : storeItems.filter(x => x.category === selectedCategory);
  const visible = sortCatalogueItems(filtered);
  if (!visible.length) {
    productRoot.innerHTML = '<div class="store-empty-state"><h3>Our catalogue is being updated.</h3><p>There are no published products in this category yet. Contact our team if you need help sourcing a product.</p><a href="mailto:info@arftech.com.ng">Contact ARFTECH ↗</a></div>';
  } else {
    productRoot.innerHTML = visible.map(item => {
      const hasPrice = Number.isFinite(Number(item.price)) && Number(item.price) > 0;
      const canPay = STORE_WALLET_CHECKOUT_ENABLED && isStorePayable(item);
      const images = Array.isArray(item.imageUrls) ? item.imageUrls.slice(0, 3).filter(url => typeof url === "string" && url.startsWith("https://")) : [];
      const image = images[0] ? displayImageUrl(images[0]) : "";
      const video = typeof item.videoUrl === "string" ? displayVideoUrl(item.videoUrl) : "";
      const mediaThumbs = [
        ...images.map((url, index) => `<button class="store-product-thumb${index === 0 ? " active" : ""}" type="button" data-gallery-image="${index}" data-gallery-src="${escapeHTML(displayImageUrl(url))}" aria-label="View image ${index + 1}" aria-pressed="${index === 0}"><img src="${escapeHTML(displayImageUrl(url))}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`),
        ...(video ? [`<button class="store-product-thumb store-video-thumb" type="button" data-gallery-video="${escapeHTML(video)}" aria-label="Play product video"><span class="store-video-thumb-icon">▶</span><span class="store-video-thumb-label">VIDEO</span></button>`] : [])
      ].join("");
      const gallery = mediaThumbs ? `<div class="store-product-thumbnails" aria-label="Product images and video">${mediaThumbs}</div>` : "";
      return `<article class="store-product-card">
        <button class="store-product-image store-main-media-button" type="button" data-main-image="${escapeHTML(image)}" aria-label="Enlarge ${escapeHTML(item.name)} image">
          ${image ? '<img class="store-product-main-image" src="' + escapeHTML(image) + '" alt="' + escapeHTML(item.name) + '" loading="lazy" referrerpolicy="no-referrer">' : '<span class="store-product-image-placeholder">ARFTECH</span>'}
          <span class="store-product-category">${escapeHTML(item.category)}</span>
          ${isNewProduct(item) ? '<span class="store-product-new-badge">NEW</span>' : ""}
        </button>
        ${gallery}
        <div class="store-product-copy">
          <h3>${escapeHTML(item.name)}</h3>
          <p>${escapeHTML(item.description || "")}</p>
          <button class="store-details-button" type="button" data-details-id="${escapeHTML(item.id)}">View full product details <span>↗</span></button>
          <div class="store-product-bottom">
            <span class="store-product-price">${hasPrice ? "₦" + Number(item.price).toLocaleString("en-NG") : "Price on request"}</span>
            <div class="store-product-actions">
              <button class="store-enquire-button" type="button" data-item-id="${escapeHTML(item.id)}">Make an enquiry <span>↗</span></button>
              ${canPay ? '<button class="store-pay-button store-pay-ready" type="button" data-checkout-id="' + escapeHTML(item.id) + '">Buy with wallet</button>' : '<button class="store-pay-button" type="button" disabled title="Online checkout is not available for this product. Please enquire to order.">Pay Now</button>'}
            </div>
          </div>
          ${item.brochureUrl ? '<a class="store-brochure-link" href="' + escapeHTML(item.brochureUrl) + '" target="_blank" rel="noopener noreferrer">View brochure ↗</a>' : ""}
        </div>
      </article>`;
    }).join("");
  }
  if (resultTitle) resultTitle.textContent = selectedCategory;
  if (resultCount) resultCount.textContent = `${visible.length} ${visible.length === 1 ? "product" : "products"}`;
  if (sortSelect) sortSelect.disabled = visible.length < 2;
}
async function loadPublicCatalogue(){
 const apiBase=document.querySelector('meta[name="arftech-api-base"]')?.content?.trim().replace(/\/$/,"");
 if(!apiBase){productRoot.innerHTML='<div class="store-empty-state"><h3>Catalogue temporarily unavailable.</h3><p>Please contact info@arftech.com.ng for product information.</p></div>';return;}
 try{const response=await fetch(apiBase+"/public/catalogue/products",{headers:{Accept:"application/json"}});if(!response.ok)throw new Error("catalogue_request_failed");const data=await response.json();storeItems=Array.isArray(data.products)?data.products:[];renderStore();}
 catch{productRoot.innerHTML='<div class="store-empty-state"><h3>We could not load the catalogue.</h3><p>Please try again shortly or contact <a href="mailto:info@arftech.com.ng">info@arftech.com.ng</a>.</p><button class="store-enquire-button" type="button" id="store-retry">Try again</button></div>';}
}
sortSelect?.addEventListener("change", () => {
  const active = categoryRoot?.querySelector(".store-category.active")?.dataset.category || "All categories";
  renderStore(active);
});

categoryRoot?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (button) renderStore(button.dataset.category);
});

productRoot?.addEventListener("error", (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  if (image.classList.contains("store-product-main-image")) {
    const button = image.closest(".store-main-media-button");
    image.remove();
    if (button) {
      button.dataset.mainImage = "";
      const placeholder = document.createElement("span");
      placeholder.className = "store-product-image-placeholder";
      placeholder.textContent = "ARFTECH";
      button.prepend(placeholder);
    }
    return;
  }
  const thumbnailImage = image.closest(".store-product-thumb");
  if (thumbnailImage) thumbnailImage.remove();
}, true);

productRoot?.addEventListener("click", (event) => {
  const checkoutButton = event.target.closest("[data-checkout-id]");
  if (checkoutButton) { const item = storeItems.find(entry => entry.id === checkoutButton.dataset.checkoutId); if (item) openStoreCheckout(item); return; }
  const detailsButton = event.target.closest("[data-details-id]");
  if (detailsButton) {
    const item = storeItems.find(entry => entry.id === detailsButton.dataset.detailsId);
    if (item) openProductDetails(item);
    return;
  }
  const detailEnquire = event.target.closest("[data-detail-enquire]");
  if (detailEnquire) {
    const item = storeItems.find(entry => entry.id === detailEnquire.dataset.detailEnquire);
    if (item) { detailsDialog.close(); openEnquiry(item); }
    return;
  }
  const videoButton = event.target.closest("[data-gallery-video]");
  if (videoButton) {
    videoButton.classList.add("active");
    videoButton.closest(".store-product-card")?.querySelectorAll("[data-gallery-image]").forEach(button => button.classList.remove("active"));
    const itemName = videoButton.closest(".store-product-card")?.querySelector("h3")?.textContent || "Product";
    openMediaViewer("video", videoButton.dataset.galleryVideo, itemName);
    return;
  }
  const galleryButton = event.target.closest("[data-gallery-image]");
  if (galleryButton) {
    const card = galleryButton.closest(".store-product-card");
    const mainImage = card?.querySelector(".store-product-main-image");
    const mainButton = card?.querySelector("[data-main-image]");
    if (mainImage) mainImage.src = galleryButton.dataset.gallerySrc;
    if (mainButton) mainButton.dataset.mainImage = galleryButton.dataset.gallerySrc;
    card?.querySelectorAll("[data-gallery-image], [data-gallery-video]").forEach(button => {
      const active = button === galleryButton;
      button.classList.toggle("active", active);
      if (button.hasAttribute("aria-pressed")) button.setAttribute("aria-pressed", String(active));
    });
    return;
  }
  const mainImageButton = event.target.closest("[data-main-image]");
  if (mainImageButton && mainImageButton.dataset.mainImage) {
    const itemName = mainImageButton.closest(".store-product-card")?.querySelector("h3")?.textContent || "Product";
    openMediaViewer("image", mainImageButton.dataset.mainImage, itemName);
    return;
  }
  if (event.target.closest("#store-retry")) { loadPublicCatalogue(); return; }
  const button = event.target.closest("[data-item-id]");
  if (!button) return;
  const item = storeItems.find((entry) => entry.id === button.dataset.itemId);
  if (item) openEnquiry(item);
});

enquiryForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const phoneField = enquiryForm.querySelector("#store-phone");
  const emailField = enquiryForm.querySelector("#store-email");
  phoneField?.setCustomValidity("");
  emailField?.setCustomValidity("");
  if (!phoneField?.value.trim() && !emailField?.value.trim()) {
    phoneField?.setCustomValidity("Please provide a phone number or an email address.");
    emailField?.setCustomValidity("Please provide a phone number or an email address.");
    phoneField?.reportValidity();
    return;
  }
  if (!enquiryForm.reportValidity()) return;
  const fields = new FormData(enquiryForm);
  const requestType = String(fields.get("request") || "");
  const purpose = requestType.toLowerCase().includes("booking") || requestType.toLowerCase().includes("demonstration")
    ? "booking" : requestType.toLowerCase().includes("advice") || requestType.toLowerCase().includes("consultation")
    ? "advice" : "discussion";
  const payload = {
    contactName: String(fields.get("name") || "").trim(),
    contactPhone: String(fields.get("phone") || "").trim(),
    contactEmail: String(fields.get("email") || "").trim(),
    productId: String(fields.get("productId") || "").trim() || undefined,
    productName: String(fields.get("item") || "").trim(),
    message: String(fields.get("message") || "").trim(),
    urgency: requestType.toLowerCase().includes("urgent") ? "urgent" : "normal",
    purpose,
    website: String(fields.get("website") || "")
  };
  const note = document.querySelector("#store-form-note");
  const submit = enquiryForm.querySelector('button[type="submit"]');
  const apiBase = document.querySelector('meta[name="arftech-api-base"]')?.content?.trim().replace(/\/$/, "");
  if (!apiBase) {
    if (note) note.textContent = "The enquiry service is temporarily unavailable. Please email info@arftech.com.ng.";
    return;
  }
  if (submit) { submit.disabled = true; submit.textContent = "Submitting…"; }
  try {
    const response = await fetch(apiBase + "/public/catalogue/enquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "submission_failed");
    if (note) note.textContent = result.referenceCode
      ? "Thank you. Your enquiry has been received. Reference: " + result.referenceCode
      : "Thank you. Your enquiry has been received.";
    enquiryForm.reset();
    if (enquiryProductId) enquiryProductId.value = "";
    if (enquiryDialog) setTimeout(() => enquiryDialog.close(), 1800);
  } catch {
    if (note) note.textContent = "We could not submit your enquiry just now. Please try again or email info@arftech.com.ng.";
  } finally {
    if (submit) { submit.disabled = false; submit.innerHTML = "Submit enquiry <b>↗</b>"; }
  }
});

loadPublicCatalogue();

})();
