let storeItems = [];
const categoryRoot = document.querySelector("#store-categories");
const productRoot = document.querySelector("#store-products");
const resultTitle = document.querySelector("#store-result-title");
const resultCount = document.querySelector("#store-result-count");
const enquirySection = document.querySelector("#store-enquiry");
const enquiryPanel = enquirySection?.querySelector(".store-form-panel");
const enquiryForm = document.querySelector("#store-enquiry-form");
const enquiryItem = document.querySelector("#store-item");

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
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
  const note = document.querySelector("#store-form-note");
  if (note) note.textContent = "";
  enquiryDialog.showModal();
  enquiryItem.focus();
}

function renderStore(selectedCategory = "All categories") {
 if (!categoryRoot || !productRoot) return;
 const categories=["All categories","Agriculture","Health and wellness","Phones and accessories","ICT infrastructure","General Products & Supplies"];
 categoryRoot.innerHTML=categories.map(category=>{const count=category==="All categories"?storeItems.length:storeItems.filter(x=>x.category===category).length;return `<button class="store-category${category===selectedCategory?" active":""}" type="button" data-category="${escapeHTML(category)}" aria-pressed="${category===selectedCategory}">${escapeHTML(category)} <span class="store-category-count">${count}</span></button>`;}).join("");
 const visible=selectedCategory==="All categories"?storeItems:storeItems.filter(x=>x.category===selectedCategory);
 if(!visible.length){productRoot.innerHTML='<div class="store-empty-state"><h3>Our catalogue is being updated.</h3><p>There are no published products in this category yet. Contact our team if you need help sourcing a product.</p><a href="mailto:info@arftech.com.ng">Contact ARFTECH ↗</a></div>';}
 else productRoot.innerHTML=visible.map(item=>{const hasPrice=Number.isFinite(Number(item.price))&&Number(item.price)>0;const checkoutReady=false;const canPay=item.verified===true&&item.paymentEnabled===true&&hasPrice&&checkoutReady;const images=Array.isArray(item.imageUrls)?item.imageUrls.slice(0,3).filter(url=>typeof url==="string"&&url.startsWith("https://")):[];const image=images[0]||"";const gallery=images.length>1?`<div class="store-product-thumbnails" aria-label="More product images">${images.map((url,index)=>`<button class="store-product-thumb${index===0?" active":""}" type="button" data-gallery-image="${index}" data-gallery-src="${escapeHTML(url)}" aria-label="View image ${index+1}" aria-pressed="${index===0}"><img src="${escapeHTML(url)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join("")}</div>`:"";return `<article class="store-product-card"><div class="store-product-image">${image?'<img class="store-product-main-image" src="'+escapeHTML(image)+'" alt="'+escapeHTML(item.name)+'" loading="lazy" referrerpolicy="no-referrer">':'<div class="store-product-image-placeholder">ARFTECH</div>'}<span class="store-product-category">${escapeHTML(item.category)}</span></div>${gallery}<div class="store-product-copy"><h3>${escapeHTML(item.name)}</h3><p>${escapeHTML(item.description)}</p><div class="store-product-bottom"><span class="store-product-price">${hasPrice?"₦"+Number(item.price).toLocaleString("en-NG"):"Price on request"}</span><div class="store-product-actions"><button class="store-enquire-button" type="button" data-item-id="${escapeHTML(item.id)}">Make an enquiry <span>↗</span></button><button class="store-pay-button" type="button" disabled title="${canPay?"Checkout will be available soon.":"Online checkout is not yet configured. Please enquire to order."}">Pay Now</button></div></div>${item.brochureUrl?'<a class="store-brochure-link" href="'+escapeHTML(item.brochureUrl)+'" target="_blank" rel="noopener noreferrer">View brochure ↗</a>':""}${item.videoUrl?'<a class="store-brochure-link" href="'+escapeHTML(item.videoUrl)+'" target="_blank" rel="noopener noreferrer">Watch product video ↗</a>':""}</div></article>`;}).join("");
 if(resultTitle)resultTitle.textContent=selectedCategory;if(resultCount)resultCount.textContent=`${visible.length} ${visible.length===1?"product":"products"}`;
}
async function loadPublicCatalogue(){
 const apiBase=document.querySelector('meta[name="arftech-api-base"]')?.content?.trim().replace(/\/$/,"");
 if(!apiBase){productRoot.innerHTML='<div class="store-empty-state"><h3>Catalogue temporarily unavailable.</h3><p>Please contact info@arftech.com.ng for product information.</p></div>';return;}
 try{const response=await fetch(apiBase+"/public/catalogue/products",{headers:{Accept:"application/json"}});if(!response.ok)throw new Error("catalogue_request_failed");const data=await response.json();storeItems=Array.isArray(data.products)?data.products:[];renderStore();}
 catch{productRoot.innerHTML='<div class="store-empty-state"><h3>We could not load the catalogue.</h3><p>Please try again shortly or contact <a href="mailto:info@arftech.com.ng">info@arftech.com.ng</a>.</p><button class="store-enquire-button" type="button" id="store-retry">Try again</button></div>';}
}
categoryRoot?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (button) renderStore(button.dataset.category);
});

productRoot?.addEventListener("click", (event) => {
  const galleryButton = event.target.closest("[data-gallery-image]");
  if (galleryButton) {
    const card = galleryButton.closest(".store-product-card");
    const mainImage = card?.querySelector(".store-product-main-image");
    if (mainImage) mainImage.src = galleryButton.dataset.gallerySrc;
    card?.querySelectorAll("[data-gallery-image]").forEach(button => {
      const active = button === galleryButton;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    return;
  }
  if (event.target.closest("#store-retry")) { loadPublicCatalogue(); return; }
  const button = event.target.closest("[data-item-id]");
  if (!button) return;
  const item = storeItems.find((entry) => entry.id === button.dataset.itemId);
  if (item) openEnquiry(item);
});

enquiryForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!enquiryForm.reportValidity()) return;
  const fields = new FormData(enquiryForm);
  const subject = `Unique Store enquiry — ${fields.get("item")}`;
  const body = [
    "UNIQUE STORE ENQUIRY", "",
    "Customer name: " + fields.get("name"),
    "Phone number: " + fields.get("phone"),
    "Email address: " + fields.get("email"),
    "Product or service: " + fields.get("item"),
    "Enquiry type: " + fields.get("request"), "",
    "Additional details:", fields.get("message") || "Not provided"
  ].join("\n");
  const mailto = "mailto:info@arftech.com.ng?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  const note = document.querySelector("#store-form-note");
  if (note) note.textContent = "Your email application is opening with the enquiry addressed to info@arftech.com.ng. Review and send the message to complete your enquiry.";
  window.location.href = mailto;
});

loadPublicCatalogue();
