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

function formatStoreNaira(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? "₦" + amount.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "Price on request";
}

function dispatchLocationLabel(item) {
  const locations=Array.isArray(item?.dispatchLocations)?item.dispatchLocations.filter(x=>x&&x.state&&x.city):[];
  if(!locations.length)return item?.originState?String(item.originState):"Dispatch location confirmed before checkout";
  return [...new Set(locations.map(x=>{
    const state=String(x.state),key=state.toLowerCase();
    const centre=key==="fct"||key.includes("federal capital territory")||key==="abuja"?"Abuja Dispatch Centre":
      key==="kano"?"Kano Dispatch Centre":key==="lagos"?"Lagos Dispatch Centre":"Dispatch location";
    return centre+" — "+[x.stockLocation,x.city,state].filter(Boolean).map(String).join(", ");
  }))].join(" · ");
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
  if (id) return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
  return /\.(mp4|webm|ogg)(?:[?#]|$)/i.test(String(value)) ? value : "";
}
function productWhatsAppSupportUrl(item) {
  const name = String(item?.name || "a Store product").trim();
  const id = String(item?.id || "").trim();
  const productUrl = item?.id ? productShareUrl(item) : "https://arftech.com.ng/store.html";
  const message = "Hello ARFTECH Customer Support, I would like to ask about " + name +
    (id ? " (Product reference: " + id + ")" : "") +
    ". Please assist me. Product link: " + productUrl;
  return "https://wa.me/message/EKTTW3QR2TYYC1?text=" + encodeURIComponent(message);
}

function productShareUrl(item) {
  const url = new URL("/store/share/" + encodeURIComponent(String(item.id)), window.location.origin);
  url.searchParams.set("v", "2");
  return url.toString();
}
async function shareProduct(item) {
  const url=productShareUrl(item), title=item.name+" | ARFTECH UNIQUE STORE";
  const message="View "+item.name+" on ARFTECH UNIQUE STORE. See product details and order options:";
  if(navigator.share){try{await navigator.share({title,text:message,url});return;}catch(error){if(error?.name==="AbortError")return;}}
  const panel=document.querySelector(".store-share-dialog"); if(!panel)return;
  const encoded=encodeURIComponent(message+" "+url);
  panel.querySelector("[data-share-whatsapp]").href="https://wa.me/?text="+encoded;
  panel.querySelector("[data-share-facebook]").href="https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(url);
  panel.querySelector("[data-share-copy]").dataset.copyUrl=url; panel.showModal();
}
function setupShareDialog(){
  const dialog=document.createElement("dialog"); dialog.className="store-share-dialog"; dialog.setAttribute("aria-label","Share product");
  dialog.innerHTML='<button type="button" class="store-share-close" aria-label="Close share options">×</button><h3>Share this product</h3><p>Send its own product page, photo preview and order options.</p><div class="store-share-actions"><a data-share-whatsapp target="_blank" rel="noopener noreferrer">WhatsApp</a><a data-share-facebook target="_blank" rel="noopener noreferrer">Facebook</a><button type="button" data-share-tiktok>Share to TikTok</button><button type="button" data-share-copy>Copy product link</button></div><span class="store-share-status" role="status" aria-live="polite"></span>';
  document.body.append(dialog); dialog.querySelector(".store-share-close").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();});
  dialog.querySelector("[data-share-copy]").addEventListener("click",async event=>{const status=dialog.querySelector(".store-share-status");try{await navigator.clipboard.writeText(event.currentTarget.dataset.copyUrl);status.textContent="Product link copied. Paste it into TikTok, Instagram or any social post.";}catch{status.textContent="Copy is unavailable here. Use your phone's Share option.";}});
  dialog.querySelector("[data-share-tiktok]").addEventListener("click",async()=>{const status=dialog.querySelector(".store-share-status");const url=dialog.querySelector("[data-share-copy]").dataset.copyUrl;try{if(navigator.share){await navigator.share({title:"ARFTECH product",text:"View this product and its order options on ARFTECH UNIQUE STORE:",url});return;}await navigator.clipboard.writeText(url);status.textContent="Link copied. Paste it into your TikTok post or bio.";}catch(error){if(error?.name!=="AbortError")status.textContent="Copy the product link and paste it into TikTok.";}});
  return dialog;
}
const shareDialog=setupShareDialog();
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

function setupMediaViewer() {
  const dialog = document.createElement("dialog");
  dialog.className = "store-media-dialog";
  dialog.setAttribute("aria-label", "Product media viewer");
  dialog.innerHTML = '<button class="store-media-close" type="button" aria-label="Close media viewer">×</button><button class="store-media-nav store-media-prev" type="button" aria-label="Previous product image">‹</button><div class="store-media-stage"></div><button class="store-media-nav store-media-next" type="button" aria-label="Next product image">›</button><span class="store-media-counter" aria-live="polite"></span>';
  document.body.append(dialog);
  dialog.querySelector(".store-media-close").addEventListener("click", () => {
    closeMediaViewer();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      closeMediaViewer();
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
let activeProductMedia = [];
let activeProductMediaIndex = 0;
function renderProductGallery() {
  const gallery = detailsDialog?.querySelector(".store-detail-gallery");
  if (!gallery || !activeProductMedia.length) return;
  const media = activeProductMedia[activeProductMediaIndex];
  const stage = gallery.querySelector(".store-detail-gallery-stage");
  const isVideo = media.type === "video";
  stage.classList.toggle("is-video", isVideo);
  if (isVideo) {
    const driveId = googleDriveFileId(media.source);
    const preview = driveId ? 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(driveId) + '&sz=w1000' : '';
    stage.innerHTML = '<button type="button" class="store-video-open" data-open-product-video aria-label="Open product demonstration">' +
      (preview ? '<img src="' + escapeHTML(preview) + '" alt="' + escapeHTML(media.title) + ' video preview" loading="eager" referrerpolicy="no-referrer">' : '<span class="store-video-generic-preview">PRODUCT VIDEO</span>') +
      '<span class="store-video-play-mark" aria-hidden="true">▶</span></button>';
  } else {
    stage.innerHTML = '<img src="' + escapeHTML(media.source) + '" alt="' + escapeHTML(media.title) + '" loading="eager" referrerpolicy="no-referrer">';
  }
  const counter = gallery.querySelector(".store-detail-gallery-counter");
  if (counter) counter.textContent = (activeProductMediaIndex + 1) + " / " + activeProductMedia.length;
  gallery.querySelectorAll("[data-product-media-index]").forEach(button => {
    const active = Number(button.dataset.productMediaIndex) === activeProductMediaIndex;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const previous = gallery.querySelector("[data-product-media-prev]");
  const next = gallery.querySelector("[data-product-media-next]");
  if (previous) previous.disabled = activeProductMedia.length < 2;
  if (next) next.disabled = activeProductMedia.length < 2;
}
function moveProductGallery(step) {
  if (activeProductMedia.length < 2) return;
  activeProductMediaIndex = (activeProductMediaIndex + step + activeProductMedia.length) % activeProductMedia.length;
  renderProductGallery();
}
function openProductDetails(item) {
  if (!detailsDialog || !item) return;
  activeDetailsItem = item;
  const specs = item.specifications && typeof item.specifications === "object" ? item.specifications : {};
  const section = (heading, value) => {
    if (!value || (Array.isArray(value) && !value.length)) return "";
    const content = Array.isArray(value)
      ? '<ul>' + value.map(entry => '<li>' + escapeHTML(entry) + '</li>').join("") + '</ul>'
      : '<p>' + escapeHTML(value).replace(/\n/g, "<br>") + '</p>';
    return '<section class="store-detail-section"><h3>' + heading + '</h3>' + content + '</section>';
  };
  const stockQuantity = Number.isInteger(Number(item.stockQuantity)) && Number(item.stockQuantity) >= 0 ? Number(item.stockQuantity) : 0;
  const customerMinimumOrder = Number.isInteger(Number(item.customerMinimumOrder ?? item.specifications?.customerMinimumOrder)) && Number(item.customerMinimumOrder ?? item.specifications.customerMinimumOrder) >= 1 ? Number(item.customerMinimumOrder ?? item.specifications.customerMinimumOrder) : 1;
  const customerMaximumOrder = item.customerMaximumOrder == null ? null : Number(item.customerMaximumOrder);
  const pricingTiers = Array.isArray(item.pricingTiers) ? item.pricingTiers.filter(t => t && Number(t.minimumQuantity) >= customerMinimumOrder) : [];
  const bulkPricingMarkup = item.quantityPricingEnabled && pricingTiers.length
    ? '<div class="store-detail-section"><h3>Automatic bulk pricing</h3><ul>' + pricingTiers.map(t => '<li>' + Number(t.minimumQuantity) + (t.maximumQuantity == null ? '+ units' : '–' + Number(t.maximumQuantity) + ' units') + ': ' + formatStoreNaira(t.unitPrice) + ' each</li>').join('') + '</ul><p>Bulk prices apply automatically when you order the qualifying quantity.</p></div>'
    : '';
  const hasPrice = Number.isFinite(Number(item.price)) && Number(item.price) > 0;
  const hasDispatchLocation = Array.isArray(item.dispatchLocations) && item.dispatchLocations.some(location => location && location.state && location.city && Number(location.stockQuantity) > 0);
  const canOrder = hasPrice && stockQuantity >= customerMinimumOrder && item.paymentEnabled === true && hasDispatchLocation;
  const availability = !hasPrice ? "Price confirmation required" : stockQuantity > 0 ? `${stockQuantity} available · In stock` : "Out of stock";
  const productImages = Array.isArray(item.imageUrls)
    ? item.imageUrls.filter(url => typeof url === "string" && url.startsWith("https://")).map(url => ({ type: "image", source: displayImageUrl(url), title: item.name }))
    : [];
  const productVideo = typeof item.videoUrl === "string" ? displayVideoUrl(item.videoUrl) : "";
  activeProductMedia = [...productImages, ...(productVideo ? [{ type: "video", source: productVideo, title: item.name }] : [])];
  activeProductMediaIndex = 0;
  const galleryMarkup = activeProductMedia.length ? (
    '<section class="store-detail-gallery" aria-label="Product images and videos">' +
      '<div class="store-detail-gallery-heading"><span>PRODUCT GALLERY</span><span class="store-detail-gallery-counter"></span></div>' +
      '<div class="store-detail-gallery-stage-wrap"><button class="store-detail-gallery-nav" type="button" data-product-media-prev aria-label="Previous product media">‹</button><div class="store-detail-gallery-stage"></div><button class="store-detail-gallery-nav" type="button" data-product-media-next aria-label="Next product media">›</button></div>' +
      '<div class="store-detail-gallery-thumbs" aria-label="Choose product image or video">' +
      activeProductMedia.map((media, index) => '<button class="store-detail-gallery-thumb' + (index === 0 ? ' active' : '') + '" type="button" data-product-media-index="' + index + '" aria-label="' + (media.type === "video" ? "Play product video" : "View product image " + (index + 1)) + '" aria-pressed="' + (index === 0) + '">' + (media.type === "video" ? (googleDriveFileId(media.source) ? '<img src="https://drive.google.com/thumbnail?id=' + encodeURIComponent(googleDriveFileId(media.source)) + '&sz=w400" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="store-detail-video-thumb">▶</span>' : '<span class="store-detail-video-thumb">▶ VIDEO</span>') : '<img src="' + escapeHTML(media.source) + '" alt="" loading="lazy">') + '</button>').join("") +
      '</div></section>'
  ) : "";
  const attributeLabels = [
    ["brand","Brand"],["productType","Product type"],["variant","Variant / model"],
    ["material","Material"],["colour","Colour"],["manufacturer","Manufacturer"],
    ["countryManufactured","Country manufactured"],["countryOfOrigin","Country of origin"],["distributedBy","Distributed by"],
    ["ingredients","Ingredients / composition"],["ageSuitability","Age suitability"],["ageDetails","Age details"],
    ["expiryOrShelfLife","Expiry / shelf life"],["storageInstructions","Storage instructions"],["warnings","Warnings / precautions"],
    ["certification","Registration / certification"],["capacityOrDimensions","Capacity / dimensions"],["gtin","Barcode / GTIN"]
  ];
  const attributeRows = attributeLabels
    .filter(([key]) => specs[key] != null && String(specs[key]).trim() !== "")
    .map(([key,label]) => [label, String(specs[key])]);
  if (Number.isFinite(Number(specs.netWeightValue)) && Number(specs.netWeightValue) > 0 && specs.netWeightUnit) {
    attributeRows.push(["Net weight", Number(specs.netWeightValue).toLocaleString("en-NG") + " " + String(specs.netWeightUnit)]);
  }
  if (Number.isFinite(Number(specs.netVolumeValue)) && Number(specs.netVolumeValue) > 0 && specs.netVolumeUnit) {
    attributeRows.push(["Net volume", Number(specs.netVolumeValue).toLocaleString("en-NG") + " " + String(specs.netVolumeUnit)]);
  }
  if (Number.isInteger(Number(specs.packQuantity)) && Number(specs.packQuantity) > 0 && specs.packUnit) {
    attributeRows.push(["Pack contents", Number(specs.packQuantity).toLocaleString("en-NG") + " " + String(specs.packUnit)]);
  }
  const productAttributeGroups = [
    { title: "Product information", labels: ["Brand","Product type","Variant / model","Manufacturer","Country manufactured","Country of origin","Distributed by","Registration / certification","Barcode / GTIN"] },
    { title: "Contents and suitability", labels: ["Ingredients / composition","Material","Colour","Net weight","Net volume","Pack contents","Capacity / dimensions","Age suitability","Age details"] },
    { title: "Expiry, storage and precautions", labels: ["Expiry / shelf life","Storage instructions","Warnings / precautions"] }
  ];
  const productAttributesMarkup = productAttributeGroups.map(group => {
    const rows = attributeRows.filter(([label]) => group.labels.includes(label));
    return rows.length
      ? '<section class="store-detail-section store-product-attributes"><h3>' + group.title + '</h3><dl>' +
        rows.map(([label,value]) => '<div class="store-product-attribute-row"><dt>' + escapeHTML(label) + '</dt><dd>' + escapeHTML(value) + '</dd></div>').join("") +
        '</dl></section>'
      : "";
  }).join("");
  const content = detailsDialog.querySelector(".store-details-content");
  content.innerHTML =
    '<div class="store-details-kicker">ARFTECH / UNIQUE STORE</div>' +
    galleryMarkup +
    '<header class="store-details-heading"><div class="store-details-title-copy"><span class="store-details-category">' + escapeHTML(item.category || "Product") + '</span><h2>' + escapeHTML(item.name) + '</h2><p>' + escapeHTML(item.description || "") + '</p></div><div class="store-details-availability' + (stockQuantity > 0 && hasPrice ? ' is-available' : ' is-unavailable') + '" role="status">' + escapeHTML(availability) + '</div></header>' +
    '<div class="store-details-order-facts"><section class="store-detail-fact"><span>ORDER QUANTITY</span><strong>Minimum ' + customerMinimumOrder + (customerMinimumOrder === 1 ? ' unit' : ' units') + '</strong><small>' + (customerMaximumOrder ? 'Maximum ' + customerMaximumOrder + (customerMaximumOrder === 1 ? ' unit' : ' units') : 'Maximum available stock') + '</small></section><section class="store-detail-fact"><span>DISPATCH LOCATION</span><strong>' + escapeHTML(dispatchLocationLabel(item)) + '</strong><small>Final dispatch location is confirmed with the stock reservation at checkout.</small></section></div>' +
    bulkPricingMarkup +
    section("Full product description", specs.fullDescription) +
    '<div class="store-details-info-grid">' +
    section("Key features", specs.keyFeatures) +
    section("Key benefits", specs.keyBenefits) +
    section("Technical specifications", specs.technicalSpecifications) +
    productAttributesMarkup +
    section("Application instructions", specs.applicationInstructions) +
    section("Safety information", specs.safetyInformation) +
    '</div>' +
    '<div class="store-details-footer"><div class="store-details-price-block"><span>PRICE</span><strong>' + (hasPrice ? "₦" + Number(item.price).toLocaleString("en-NG") : "Price on request") + '</strong></div><div class="store-details-actions"><button class="store-pay-button store-detail-order-button" type="button" data-detail-order="' + escapeHTML(item.id) + '"' + (canOrder ? '' : ' disabled aria-disabled="true"') + '>' + (canOrder ? 'Order now' : 'Unavailable') + '</button><button class="store-enquire-button store-detail-enquire-button" type="button" data-detail-enquire="' + escapeHTML(item.id) + '">Enquire <b>↗</b></button><button class="store-share-icon-button store-details-share-icon" type="button" data-detail-share="' + escapeHTML(item.id) + '" aria-label="Share ' + escapeHTML(item.name) + '" title="Share product"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"></path></svg></button></div><p class="store-details-action-note" data-detail-action-note role="status" aria-live="polite"></p></div>' +
    (item.brochureUrl ? '<a class="store-details-brochure" href="' + escapeHTML(item.brochureUrl) + '" target="_blank" rel="noopener noreferrer">View product brochure ↗</a>' : "");
  renderProductGallery();
  if (!document.querySelector("#store-product-attribute-style")) {
    const style = document.createElement("style");
    style.id = "store-product-attribute-style";
    style.textContent = ".store-product-attributes dl{margin:0;display:grid;gap:0}.store-product-attribute-row{display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-top:1px solid rgba(128,145,132,.2)}.store-product-attribute-row dt{color:var(--muted,#89958c);font-size:.88em}.store-product-attribute-row dd{margin:0;text-align:right;font-weight:600;overflow-wrap:anywhere}";
    document.head.append(style);
  }
  detailsDialog.showModal();
}


function closeMediaViewer() {
  const video=mediaViewer?.querySelector("video");
  if(video){video.pause();video.removeAttribute("src");video.load();}
  if(mediaViewer?.open) mediaViewer.close();
}
let reopenDetailsAfterVideo = false;
let activeDetailsItem = null;
mediaViewer?.addEventListener("close", () => {
  if (reopenDetailsAfterVideo && activeDetailsItem) {
    reopenDetailsAfterVideo = false;
    detailsDialog.showModal();
  }
});
function openMediaViewer(type, source, title) {
  if(!mediaViewer||!source)return;
  const stage=mediaViewer.querySelector(".store-media-stage"), isVideo=type==="video";
  stage.classList.toggle("is-video",isVideo);
  mediaViewer.querySelectorAll(".store-media-nav").forEach(button => { button.hidden = true; });
  const mediaCounter = mediaViewer.querySelector(".store-media-counter");
  if (mediaCounter) mediaCounter.textContent = "";
  if (detailsDialog?.open) {
    reopenDetailsAfterVideo = true;
    detailsDialog.close();
  }
  if (mediaViewer.open) mediaViewer.close();
  mediaViewer.showModal();
  if(isVideo){
    const driveId=googleDriveFileId(source);
    if(driveId){
      const frame=document.createElement("iframe");
      frame.title=title+" demonstration video";
      frame.src="https://drive.google.com/file/d/"+encodeURIComponent(driveId)+"/preview";
      frame.allow="encrypted-media; picture-in-picture";
      frame.allowFullscreen=true;
      frame.referrerPolicy="no-referrer";
      frame.loading="eager";
      stage.replaceChildren(frame);
    } else {
      const video=document.createElement("video");
      video.setAttribute("playsinline","");
      video.setAttribute("preload","metadata");
      video.setAttribute("controls","");
      // Playback starts only after the customer presses the native play control.
      video.setAttribute("aria-label",title+" demonstration video");
      video.src=source;
      video.addEventListener("ended",closeMediaViewer,{once:true});
      video.addEventListener("error",()=>{
        const note=document.createElement("p");note.className="store-video-error";note.textContent="This demonstration video could not be loaded.";stage.replaceChildren(note);
      },{once:true});
      stage.replaceChildren(video);
    }
  } else stage.innerHTML='<img src="'+escapeHTML(source)+'" alt="'+escapeHTML(title)+'">';
}
let activeCardViewerImages = [];
let activeCardViewerIndex = 0;
function renderCardImageViewer() {
  if (!mediaViewer?.open || !activeCardViewerImages.length) return;
  const stage = mediaViewer.querySelector(".store-media-stage");
  stage.classList.remove("is-video");
  const image = document.createElement("img");
  image.src = activeCardViewerImages[activeCardViewerIndex];
  image.alt = "Product image " + (activeCardViewerIndex + 1);
  image.draggable = false;
  stage.replaceChildren(image);
  const counter = mediaViewer.querySelector(".store-media-counter");
  if (counter) counter.textContent = (activeCardViewerIndex + 1) + " / " + activeCardViewerImages.length;
  mediaViewer.querySelectorAll(".store-media-nav").forEach(button => {
    button.hidden = activeCardViewerImages.length < 2;
  });
}
function openProductImageViewer(item, selectedIndex = 0) {
  const images = Array.isArray(item?.imageUrls)
    ? item.imageUrls.filter(url => typeof url === "string" && url.startsWith("https://")).map(displayImageUrl)
    : [];
  if (!images.length) { openProductDetails(item); return; }
  activeCardViewerImages = images;
  activeCardViewerIndex = Math.max(0, Math.min(images.length - 1, selectedIndex));
  mediaViewer.querySelector(".store-media-nav").hidden = images.length < 2;
  mediaViewer.showModal();
  renderCardImageViewer();
}
function moveCardViewerImage(step) {
  if (activeCardViewerImages.length < 2) return;
  activeCardViewerIndex = (activeCardViewerIndex + step + activeCardViewerImages.length) % activeCardViewerImages.length;
  renderCardImageViewer();
}
mediaViewer?.addEventListener("click", event => {
  if (event.target.closest(".store-media-prev")) moveCardViewerImage(-1);
  if (event.target.closest(".store-media-next")) moveCardViewerImage(1);
});
let mediaViewerSwipeStart = null;
mediaViewer?.addEventListener("pointerdown", event => {
  if (event.pointerType === "mouse" || !event.target.closest(".store-media-stage")) return;
  mediaViewerSwipeStart = { x: event.clientX, y: event.clientY };
}, { passive: true });
mediaViewer?.addEventListener("pointerup", event => {
  if (!mediaViewerSwipeStart) return;
  const start = mediaViewerSwipeStart; mediaViewerSwipeStart = null;
  const dx = event.clientX - start.x, dy = event.clientY - start.y;
  if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2) moveCardViewerImage(dx < 0 ? 1 : -1);
}, { passive: true });
mediaViewer?.addEventListener("pointercancel", () => { mediaViewerSwipeStart = null; }, { passive: true });
let cardImageRotationTimer = null;
function setupProductCardImageRotation() {
  if (cardImageRotationTimer) clearInterval(cardImageRotationTimer);
  cardImageRotationTimer = setInterval(() => {
    if (document.visibilityState !== "visible" || mediaViewer?.open || detailsDialog?.open) return;
    productRoot?.querySelectorAll(".store-main-media-button[data-product-images]").forEach(button => {
      if (button.matches(":hover") || button.contains(document.activeElement)) return;
      const rect = button.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) return;
      let images = [];
      try { images = JSON.parse(button.dataset.productImages || "[]"); } catch { return; }
      if (images.length < 2) return;
      const next = ((Number(button.dataset.imageIndex) || 0) + 1) % images.length;
      const image = button.querySelector(".store-product-main-image");
      if (!image) return;
      image.src = images[next];
      button.dataset.imageIndex = String(next);
      const counter = button.querySelector(".store-product-image-counter");
      if (counter) counter.textContent = (next + 1) + " / " + images.length;
    });
  }, 30000);
}
function setupProductCardImageGestures() {
  let start = null;
  productRoot?.addEventListener("pointerdown", event => {
    const button = event.target.closest(".store-main-media-button[data-product-images]");
    if (!button || event.pointerType === "mouse") return;
    start = { button, x: event.clientX, y: event.clientY };
  }, { passive: true });
  productRoot?.addEventListener("pointerup", event => {
    if (!start) return;
    const current = start; start = null;
    const dx = event.clientX - current.x, dy = event.clientY - current.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    let images = [];
    try { images = JSON.parse(current.button.dataset.productImages || "[]"); } catch { return; }
    if (images.length < 2) return;
    const next = (Number(current.button.dataset.imageIndex || 0) + (dx < 0 ? 1 : -1) + images.length) % images.length;
    const image = current.button.querySelector(".store-product-main-image");
    if (!image) return;
    image.src = images[next];
    current.button.dataset.imageIndex = String(next);
    const counter = current.button.querySelector(".store-product-image-counter");
    if (counter) counter.textContent = (next + 1) + " / " + images.length;
    current.button.dataset.swipedUntil = String(Date.now() + 500);
  }, { passive: true });
  productRoot?.addEventListener("pointercancel", () => { start = null; }, { passive: true });
}
setupProductCardImageGestures();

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
      const stockQuantity = Number.isInteger(Number(item.stockQuantity)) && Number(item.stockQuantity) >= 0 ? Number(item.stockQuantity) : 0;
      const customerMinimumOrder = Number.isInteger(Number(item.customerMinimumOrder ?? item.specifications?.customerMinimumOrder)) && Number(item.customerMinimumOrder ?? item.specifications.customerMinimumOrder) >= 1 ? Number(item.customerMinimumOrder ?? item.specifications.customerMinimumOrder) : 1;
      const customerMaximumOrder = item.customerMaximumOrder == null ? null : Number(item.customerMaximumOrder);
      const hasBulkPricing = item.quantityPricingEnabled === true && Array.isArray(item.pricingTiers) && item.pricingTiers.length > 0;
      const paymentEnabled = item.paymentEnabled === true;
      const hasDispatchLocation = Array.isArray(item.dispatchLocations) && item.dispatchLocations.some(location => location && location.state && location.city && Number(location.stockQuantity) > 0);
      const canCheckout = hasPrice && stockQuantity >= customerMinimumOrder && paymentEnabled && hasDispatchLocation;
      const hasStockData = item.stockQuantity != null && Number.isInteger(Number(item.stockQuantity)) && Number(item.stockQuantity) >= 0;
      const canAddToBasket = Boolean(item.id) && canCheckout && hasStockData;
      const stockLabel = hasStockData
        ? { quantity: `${stockQuantity} available`, status: stockQuantity > 0 ? "In stock" : "Out of stock" }
        : { quantity: "Stock confirmation pending", status: "Check availability" };
      const freeDeliveryLocations = (Array.isArray(item.dispatchLocations) ? item.dispatchLocations : [])
        .filter(location => location && location.freeShipping === true && ["country","states","lgas"].includes(location.freeShippingScope));
      const freeDelivery = freeDeliveryLocations.length > 0;
      const freeDeliveryCoverage = [...new Set(freeDeliveryLocations.map(location => {
        if (location.freeShippingScope === "country") return "Entire " + (location.freeShippingCountry || "Nigeria");
        if (location.freeShippingScope === "states") return (location.freeShippingStates || []).join(", ");
        if (location.freeShippingScope === "lgas") return Object.entries(location.freeShippingLgas || {}).map(([state, lgas]) => state + ": " + lgas.join(", ")).join("; ");
        return "";
      }).filter(Boolean))];
      const freeDeliveryBadgeText = !freeDelivery ? "" : freeDeliveryCoverage.length === 1
        ? "FREE DELIVERY · " + (freeDeliveryCoverage[0].length > 24 ? "SEE AREAS" : freeDeliveryCoverage[0].toUpperCase())
        : "FREE DELIVERY · SEE AREAS";
      const freeDeliveryDescription = freeDeliveryCoverage.length
        ? "Free delivery coverage: " + freeDeliveryCoverage.join("; ")
        : "Free delivery coverage must be confirmed at checkout.";
      const images = Array.isArray(item.imageUrls) ? item.imageUrls.filter(url => typeof url === "string" && url.startsWith("https://")).map(displayImageUrl) : [];
      const initialImageIndex = images.length > 1 ? Math.floor(Date.now() / 30000) % images.length : 0;
      const image = images[initialImageIndex] || "";
      return `<article class="store-product-card">
        <button class="store-product-image store-main-media-button" type="button" data-open-product-id="${escapeHTML(item.id)}" data-product-images="${escapeHTML(JSON.stringify(images))}" data-image-index="${initialImageIndex}" aria-label="View ${escapeHTML(item.name)} photos">
          ${image ? '<img class="store-product-main-image" src="' + escapeHTML(image) + '" alt="' + escapeHTML(item.name) + '" loading="lazy" referrerpolicy="no-referrer">' : '<span class="store-product-image-placeholder">ARFTECH</span>'}
          ${images.length > 1 ? '<span class="store-product-image-counter" aria-live="polite">' + (initialImageIndex + 1) + ' / ' + images.length + '</span>' : ''}
          <span class="store-product-category">${escapeHTML(item.category)}</span>
          ${isNewProduct(item) ? '<span class="store-product-new-badge">NEW</span>' : ""}
        </button>

        <div class="store-product-copy">
        <div class="store-product-title-row">
          <h3>${escapeHTML(item.name)}</h3>
          ${item.id ? '<button class="store-share-icon-button store-product-share-button store-product-share-inline" type="button" data-share-id="' + escapeHTML(item.id) + '" aria-label="Share ' + escapeHTML(item.name) + '" title="Share product"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"></path></svg></button>' : ""}
        </div>
          <div class="store-card-origin">Order quantity: ${customerMinimumOrder} min · ${customerMaximumOrder ? customerMaximumOrder + ' max' : 'up to available stock'}</div>
          <div class="store-card-origin store-card-origin--dispatch"><span class="store-dispatch-preview">Dispatch: ${escapeHTML(dispatchLocationLabel(item))}</span><button class="store-dispatch-read-more" type="button" data-store-dispatch-toggle aria-expanded="false">Read more</button></div>
          ${hasBulkPricing ? '<div class="store-card-origin">Automatic bulk pricing available</div>' : ''}
          <div class="store-card-stock-row"><div class="store-card-stock" data-stock-status="${escapeHTML(item.availability || "unknown")}" data-stock-state="${hasStockData && stockQuantity > 0 ? "in-stock" : hasStockData ? "out-of-stock" : "unknown"}" role="status" aria-label="Stock: ${escapeHTML(stockLabel.quantity + ", " + stockLabel.status)}"><span class="store-card-stock-quantity">${escapeHTML(stockLabel.quantity)}</span><span class="store-card-stock-availability">${escapeHTML(stockLabel.status)}</span></div><button class="store-cart-icon-button" type="button" data-checkout-id="${escapeHTML(item.id)}" data-checkout-name="${escapeHTML(item.name)}" data-checkout-price="${hasPrice ? Number(item.price) : ""}" data-checkout-stock="${stockQuantity}" data-checkout-minimum="${customerMinimumOrder}" data-checkout-maximum="${customerMaximumOrder || ""}" data-checkout-tiers="${escapeHTML(JSON.stringify(item.quantityPricingEnabled ? (item.pricingTiers || []) : []))}" aria-label="${canAddToBasket ? "Add " + escapeHTML(item.name) + " to basket" : "Basket unavailable for " + escapeHTML(item.name)}" title="${canAddToBasket ? "Add to basket" : "Currently unavailable"}" ${canAddToBasket ? "" : "disabled"}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 1.9-1.4L22 8H6"></path><circle cx="10" cy="20" r="1.4"></circle><circle cx="18" cy="20" r="1.4"></circle></svg></button></div>
          <p class="store-card-description">${escapeHTML(item.description || "")}</p>
          ${item.originState ? '<div class="store-card-origin">Product origin: ' + escapeHTML(item.originState) + '</div>' : ""}
          ${item.sellerType === "b2b_partner" && item.supplierBusinessName ? '<div class="store-card-origin">Supplier: ' + escapeHTML(item.supplierBusinessName) + '</div>' : ""}
          <div class="store-product-inline-links">
            <button class="store-details-button" type="button" data-details-id="${escapeHTML(item.id)}" aria-label="View full product details for ${escapeHTML(item.name)}">Read more <span>↗</span></button>
            <button class="store-enquire-button" type="button" data-item-id="${escapeHTML(item.id)}">Make an enquiry <span>↗</span></button>
          </div>
          <div class="store-product-contact-row">
            <a class="store-product-whatsapp" href="${escapeHTML(productWhatsAppSupportUrl(item))}" target="_blank" rel="noopener noreferrer" aria-label="Ask ARFTECH about ${escapeHTML(item.name)} on WhatsApp" title="Ask ARFTECH about this product on WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 11.8a8.2 8.2 0 0 1-12.1 7.1L4 20l1.1-4A8.2 8.2 0 1 1 20.2 11.8Z"/><path d="M9 8.3c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.7 1.7c.1.2 0 .4-.1.6l-.5.6c-.2.2-.2.4 0 .7.5.9 1.2 1.5 2.1 1.9.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.6.8c.2.1.3.3.3.5 0 .4-.2 1-.6 1.3-.4.4-1 .6-1.6.5-1-.1-2.2-.6-3.5-1.7-1.4-1.2-2.3-2.7-2.5-3.7-.2-.9.1-1.7.5-2.2Z"/></svg></a>
            ${freeDelivery ? '<span class="store-free-delivery" aria-label="' + escapeHTML(freeDeliveryDescription) + '" title="' + escapeHTML(freeDeliveryDescription) + '">' + escapeHTML(freeDeliveryBadgeText) + '</span>' : ""}
          </div>
          <div class="store-product-bottom">
            <div class="store-product-price-delivery">
              <span class="store-product-price">${hasPrice ? "₦" + Number(item.price).toLocaleString("en-NG") : "Price on request"}</span>
              ${canCheckout ? '<button class="store-pay-button store-direct-pay-button" type="button" data-checkout-direct-id="' + escapeHTML(item.id) + '" data-checkout-name="' + escapeHTML(item.name) + '" data-checkout-price="' + Number(item.price) + '" data-checkout-stock="' + stockQuantity + '" data-checkout-minimum="' + customerMinimumOrder + '" data-checkout-maximum="' + (customerMaximumOrder || "") + '" data-checkout-tiers="' + escapeHTML(JSON.stringify(item.quantityPricingEnabled ? (item.pricingTiers || []) : [])) + '" title="Go straight to checkout with this product.">Checkout</button>' : ""}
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
let catalogueRefreshInFlight = false;
let lastCatalogueRefreshAt = 0;
async function loadPublicCatalogue(options = {}) {
  if (!productRoot || catalogueRefreshInFlight) return;
  const silentRefresh = options.silent === true;
  if (silentRefresh && document.querySelector("dialog[open]")) return;
  catalogueRefreshInFlight = true;
  lastCatalogueRefreshAt = Date.now();
  const isStorePreview = window.location.hostname === "arftech-store-ui-review.pages.dev" ||
    window.location.hostname.endsWith(".arftech-store-ui-review.pages.dev");
  const previewCatalogueBase = isStorePreview ? window.location.origin : "";
  const catalogueBase = previewCatalogueBase ||
    document.querySelector('meta[name="arftech-catalogue-api-base"]')?.content?.trim().replace(/\/$/, "") || "";
  const platformBase = isStorePreview
    ? "https://arftech-store-saved-address-preview-api.arftechlimited.workers.dev"
    : document.querySelector('meta[name="arftech-platform-api-base"]')?.content?.trim().replace(/\/$/, "");

  // Show progress immediately; do not make the catalogue wait for checkout capability.
  productRoot.setAttribute("aria-live", "polite");
  if (!silentRefresh) productRoot.innerHTML = '<div class="store-empty-state" role="status"><h3>Loading the ARFTECH collection…</h3><p>Connecting to the live product catalogue. This should only take a moment.</p></div>';

  const availabilityPromise = (async () => {
    if (!platformBase) return false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(platformBase + "/api/store/checkout/status", {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal
      });
      const availability = await response.json().catch(() => ({}));
      const guestEnabled = availability.guestEnabled === true;
      const walletEnabled = availability.walletEnabled === true;
      return response.ok && availability.available === true && (guestEnabled || walletEnabled);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  })();

  if (!catalogueBase) {
    if (!silentRefresh) productRoot.innerHTML = '<div class="store-empty-state" role="status"><h3>Catalogue temporarily unavailable.</h3><p>Please contact info@arftech.com.ng for product information.</p></div>';
    catalogueRefreshInFlight = false;
    return;
  }

  const requestCatalogue = async (base) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(base + "/public/catalogue/products", {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal
      });
      if (!response.ok) throw new Error("Catalogue returned HTTP " + response.status);
      const data = await response.json();
      if (!Array.isArray(data.products)) throw new Error("Catalogue response format was invalid");
      if (data.products.length === 0) throw new Error("Catalogue currently returned no published products");
      return data.products;
    } finally {
      clearTimeout(timer);
    }
  };

  let products;
  try {
    // Catalogue reads use only the dedicated public catalogue service.
    // The platform API is reserved for checkout, wallet and customer operations.
    products = await requestCatalogue(catalogueBase);
  } catch (error) {
    console.warn("ARFTECH catalogue could not be loaded from configured production endpoints.", error);
    productRoot.innerHTML = '<div class="store-empty-state" role="status"><h3>The product catalogue is temporarily unavailable.</h3><p>The page is still working. Please try again shortly, or contact <a href="mailto:info@arftech.com.ng">info@arftech.com.ng</a> for the current product list.</p><button class="store-enquire-button" type="button" id="store-retry">Retry catalogue</button></div>';
    return;
  }

  // Product purchase eligibility comes from the verified catalogue record.
  // A temporary checkout-status network failure must not erase eligible product
  // actions; the checkout controller and API still enforce live availability.
  storeItems = products.map(item => ({ ...item, paymentEnabled: item.paymentEnabled === true }));
  const activeCategory = categoryRoot?.querySelector(".store-category.active")?.dataset.category || "All categories";
  renderStore(activeCategory);
  setupProductCardImageRotation();

  await availabilityPromise;
  renderStore(activeCategory);
  setupProductCardImageRotation();
  const sharedProductId=new URLSearchParams(window.location.search).get("product");
  if(sharedProductId && !silentRefresh){const sharedProduct=storeItems.find(item=>String(item.id)===sharedProductId);if(sharedProduct){renderStore("All categories");openProductDetails(sharedProduct);}}
  catalogueRefreshInFlight = false;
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
  return;
}, true);

detailsDialog?.addEventListener("click", event => {
  if (event.target.closest("[data-product-media-prev]")) { moveProductGallery(-1); return; }
  if (event.target.closest("[data-product-media-next]")) { moveProductGallery(1); return; }
  const mediaButton = event.target.closest("[data-product-media-index]");
  if(mediaButton){
    const index=Number(mediaButton.dataset.productMediaIndex);
    if(Number.isInteger(index)&&index>=0&&index<activeProductMedia.length){
      activeProductMediaIndex=index;renderProductGallery();
      if(activeProductMedia[index]?.type==="video")openMediaViewer("video",activeProductMedia[index].source,activeProductMedia[index].title);
    }return;
  }
  if(event.target.closest("[data-open-product-video]")){const media=activeProductMedia[activeProductMediaIndex];if(media?.type==="video")openMediaViewer("video",media.source,media.title);return;}
  const detailShare=event.target.closest("[data-detail-share]");
  if(detailShare){const item=storeItems.find(entry=>entry.id===detailShare.dataset.detailShare);if(item)shareProduct(item);return;}
  const detailOrder=event.target.closest("[data-detail-order]");
  if(detailOrder){
    const item=storeItems.find(entry=>entry.id===detailOrder.dataset.detailOrder);
    if(item){
      const checkoutButton=productRoot.querySelector('[data-checkout-direct-id="'+CSS.escape(String(item.id))+'"]');
      if(checkoutButton&&!checkoutButton.disabled){detailsDialog.close();checkoutButton.click();}
      else {
        const note=detailsDialog.querySelector("[data-detail-action-note]");
        if(note)note.textContent="Direct checkout is currently unavailable for this product. Please use Enquire and our team will assist you.";
      }
    }
    return;
  }
  const enquireButton = event.target.closest("[data-detail-enquire]");
  if (enquireButton) {
    const item = storeItems.find(entry => entry.id === enquireButton.dataset.detailEnquire);
    if (item) { detailsDialog.close(); openEnquiry(item); }
  }
});
detailsDialog?.addEventListener("keydown", event => {
  if (event.key === "ArrowLeft") { event.preventDefault(); moveProductGallery(-1); }
  if (event.key === "ArrowRight") { event.preventDefault(); moveProductGallery(1); }
});
let galleryTouchStartX = 0;
detailsDialog?.addEventListener("touchstart", event => {
  if (event.target.closest(".store-detail-gallery-stage")) galleryTouchStartX = event.changedTouches[0]?.clientX || 0;
}, { passive: true });
detailsDialog?.addEventListener("touchend", event => {
  if (!event.target.closest(".store-detail-gallery-stage") || !galleryTouchStartX) return;
  const delta = (event.changedTouches[0]?.clientX || 0) - galleryTouchStartX;
  galleryTouchStartX = 0;
  if (Math.abs(delta) > 45) moveProductGallery(delta < 0 ? 1 : -1);
}, { passive: true });

productRoot?.addEventListener("click", (event) => {
  const dispatchToggle = event.target.closest("[data-store-dispatch-toggle]");
  if (dispatchToggle) {
    const dispatchRow = dispatchToggle.closest(".store-card-origin--dispatch");
    const expanded = dispatchRow?.classList.toggle("is-expanded") === true;
    dispatchToggle.setAttribute("aria-expanded", String(expanded));
    dispatchToggle.textContent = expanded ? "Read less" : "Read more";
    return;
  }
  const detailsButton = event.target.closest("[data-details-id]");
  if (detailsButton) {
    const item = storeItems.find(entry => entry.id === detailsButton.dataset.detailsId);
    if (item) openProductDetails(item);
    return;
  }
  const shareButton=event.target.closest("[data-share-id]");
  if(shareButton){const item=storeItems.find(entry=>entry.id===shareButton.dataset.shareId);if(item)shareProduct(item);return;}
  const detailEnquire = event.target.closest("[data-detail-enquire]");
  if (detailEnquire) {
    const item = storeItems.find(entry => entry.id === detailEnquire.dataset.detailEnquire);
    if (item) { detailsDialog.close(); openEnquiry(item); }
    return;
  }
  const mainImageButton = event.target.closest("[data-open-product-id]");
  if (mainImageButton) {
    if (Number(mainImageButton.dataset.swipedUntil) > Date.now()) return;
    const item = storeItems.find(entry => entry.id === mainImageButton.dataset.openProductId);
    if (item) openProductImageViewer(item, Number(mainImageButton.dataset.imageIndex) || 0);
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
  const emailField = enquiryForm.querySelector("#store-email");
  emailField?.setCustomValidity("");
  if (!emailField?.value.trim()) {
    emailField?.setCustomValidity("Please enter an email address so we can send your acknowledgement.");
    emailField?.reportValidity();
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
  const isStorePreview = window.location.hostname === "arftech-store-ui-review.pages.dev" ||
    window.location.hostname.endsWith(".arftech-store-ui-review.pages.dev");
  const apiBase = isStorePreview
    ? window.location.origin
    : document.querySelector('meta[name="arftech-api-base"]')?.content?.trim().replace(/\/$/, "");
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

// Keep catalogue prices, stock and product eligibility current without forcing
// a page reload. Refresh on return/focus and periodically while the Store is visible.
function refreshCatalogueWhenReady() {
  if (document.visibilityState !== "visible" || document.querySelector("dialog[open]")) return;
  if (Date.now() - lastCatalogueRefreshAt < 10000) return;
  void loadPublicCatalogue({ silent: true });
}
window.addEventListener("focus", refreshCatalogueWhenReady);
window.addEventListener("pageshow", refreshCatalogueWhenReady);
window.addEventListener("arftech:catalogue-refresh", () => {
  lastCatalogueRefreshAt = 0;
  refreshCatalogueWhenReady();
});
document.addEventListener("visibilitychange", refreshCatalogueWhenReady);
setInterval(refreshCatalogueWhenReady, 45000);

})();
