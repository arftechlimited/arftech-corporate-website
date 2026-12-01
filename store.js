// Unique Store catalogue and enquiry experience.
// Payments remain unavailable until a product's price/stock are verified AND a secure checkout is configured.
const storeItems = [
  {name:"Solar Water Pumping Systems",category:"Agriculture",description:"Solar-powered pumping options for farm irrigation and water supply. Ask us about capacity and installation requirements.",image:"https://images.unsplash.com/photo-1466611653911-95081537e5b7?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Knapsack Sprayers",category:"Agriculture",description:"Manual and motorised agricultural sprayers for crop care and farm operations.",image:"https://images.unsplash.com/photo-1499529112087-3cb3b737588?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Irrigation Equipment",category:"Agriculture",description:"Drip irrigation, hoses, fittings and water-distribution equipment for farms and gardens.",image:"https://images.unsplash.com/photo-1523348837708-15d4a09cfac2?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Digital Blood Pressure Monitors",category:"Health and wellness",description:"Digital blood pressure monitoring devices for home and professional wellness settings.",image:"https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Digital Thermometers",category:"Health and wellness",description:"Digital temperature measurement devices for personal and care settings.",image:"https://images.unsplash.com/photo-1584362917165-526a968579e8?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Pulse Oximeters",category:"Health and wellness",description:"Compact fingertip devices for spot-checking blood oxygen saturation and pulse rate.",image:"https://images.unsplash.com/photo-1615486511484-92e172cc4fe0?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Smartphones",category:"Phones and accessories",description:"Android and other smartphone options across different sizes, storage capacities and budgets. Confirm available models with our team.",image:"https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Power Banks",category:"Phones and accessories",description:"Portable charging options for smartphones and compatible mobile devices.",image:"https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Phone Chargers and Cables",category:"Phones and accessories",description:"Charging adapters, USB cables and compatible mobile-device accessories.",image:"https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Routers and Network Switches",category:"ICT infrastructure",description:"Wired and wireless networking equipment for homes, offices and enterprise environments.",image:"https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Servers and Storage",category:"ICT infrastructure",description:"Server, network-attached storage and data infrastructure options for organisations.",image:"https://images.unsplash.com/photo-1591405351990-4726e331f141?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false},
  {name:"Uninterruptible Power Supplies (UPS)",category:"ICT infrastructure",description:"Backup power and power-protection equipment for computers, networking and critical IT systems.",image:"https://images.unsplash.com/photo-1621905251918-48416bd8575a?auto=format&fit=crop&w=900&q=80",verified:false,paymentEnabled:false}
];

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
  const categories = ["All categories", ...new Set(storeItems.map((item) => item.category))];
  categoryRoot.innerHTML = categories.map((category) => {
    const count = category === "All categories" ? storeItems.length : storeItems.filter((item) => item.category === category).length;
    return `<button class="store-category${category === selectedCategory ? " active" : ""}" type="button" data-category="${escapeHTML(category)}" aria-pressed="${category === selectedCategory}">${escapeHTML(category)} <span class="store-category-count">${count}</span></button>`;
  }).join("");

  const visibleItems = selectedCategory === "All categories" ? storeItems : storeItems.filter((item) => item.category === selectedCategory);
  productRoot.innerHTML = visibleItems.map((item) => {
    const canPay = item.verified === true && item.paymentEnabled === true && Number.isFinite(item.price) && item.price > 0;
    return `
    <article class="store-product-card">
      <div class="store-product-image"><img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.name)}" loading="lazy"><span class="store-product-category">${escapeHTML(item.category)}</span></div>
      <div class="store-product-copy">
        <h3>${escapeHTML(item.name)}</h3><p>${escapeHTML(item.description)}</p>
        <div class="store-product-bottom"><span class="store-product-price">${canPay ? "₦" + item.price.toLocaleString("en-NG") : "Price on request"}</span>
          <div class="store-product-actions">
            <button class="store-enquire-button" type="button" data-item="${escapeHTML(item.name)}">Make an enquiry <span>↗</span></button>
            <button class="store-pay-button" type="button" ${canPay ? "" : "disabled"} title="${canPay ? "Proceed to secure checkout" : "Payment will be enabled after price, stock and secure checkout are verified."}">Pay Now</button>
          </div>
        </div>
      </div>
    </article>`;
  }).join("");

  if (resultTitle) resultTitle.textContent = selectedCategory;
  if (resultCount) resultCount.textContent = `${visibleItems.length} ${visibleItems.length === 1 ? "item" : "items"}`;
}

categoryRoot?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (button) renderStore(button.dataset.category);
});

productRoot?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-item]");
  if (!button) return;
  const item = storeItems.find((entry) => entry.name === button.dataset.item);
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
  ].join("\\n");
  const mailto = "mailto:info@arftech.com.ng?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  const note = document.querySelector("#store-form-note");
  if (note) note.textContent = "Your email application is opening with the enquiry addressed to info@arftech.com.ng. Review and send the message to complete your enquiry.";
  window.location.href = mailto;
});

renderStore();
