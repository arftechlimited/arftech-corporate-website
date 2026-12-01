// Unique Store brochure catalogue.
// Product names describe genuine product types; no brand, model, price or stock claims are made.
const storeItems = [
  {name:"Solar Water Pumping Systems",category:"Agriculture",description:"Solar-powered pumping options for farm irrigation and water supply. Ask us about capacity and installation requirements.",image:"https://images.unsplash.com/photo-1466611653911-95081537e5b7?auto=format&fit=crop&w=900&q=80"},
  {name:"Knapsack Sprayers",category:"Agriculture",description:"Manual and motorised agricultural sprayers for crop care and farm operations.",image:"https://images.unsplash.com/photo-1499529112087-3cb3b737588?auto=format&fit=crop&w=900&q=80"},
  {name:"Irrigation Equipment",category:"Agriculture",description:"Drip irrigation, hoses, fittings and water-distribution equipment for farms and gardens.",image:"https://images.unsplash.com/photo-1523348837708-15d4a09cfac2?auto=format&fit=crop&w=900&q=80"},
  {name:"Digital Blood Pressure Monitors",category:"Health and wellness",description:"Digital blood pressure monitoring devices for home and professional wellness settings.",image:"https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=900&q=80"},
  {name:"Digital Thermometers",category:"Health and wellness",description:"Digital temperature measurement devices for personal and care settings.",image:"https://images.unsplash.com/photo-1584362917165-526a968579e8?auto=format&fit=crop&w=900&q=80"},
  {name:"Pulse Oximeters",category:"Health and wellness",description:"Compact fingertip devices for spot-checking blood oxygen saturation and pulse rate.",image:"https://images.unsplash.com/photo-1615486511484-92e172cc4fe0?auto=format&fit=crop&w=900&q=80"},
  {name:"Smartphones",category:"Phones and accessories",description:"Android and other smartphone options across different sizes, storage capacities and budgets. Confirm available models with our team.",image:"https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80"},
  {name:"Power Banks",category:"Phones and accessories",description:"Portable charging options for smartphones and compatible mobile devices.",image:"https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?auto=format&fit=crop&w=900&q=80"},
  {name:"Phone Chargers and Cables",category:"Phones and accessories",description:"Charging adapters, USB cables and compatible mobile-device accessories.",image:"https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=900&q=80"},
  {name:"Routers and Network Switches",category:"ICT infrastructure",description:"Wired and wireless networking equipment for homes, offices and enterprise environments.",image:"https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=900&q=80"},
  {name:"Servers and Storage",category:"ICT infrastructure",description:"Server, network-attached storage and data infrastructure options for organisations.",image:"https://images.unsplash.com/photo-1591405351990-4726e331f141?auto=format&fit=crop&w=900&q=80"},
  {name:"Uninterruptible Power Supplies (UPS)",category:"ICT infrastructure",description:"Backup power and power-protection equipment for computers, networking and critical IT systems.",image:"https://images.unsplash.com/photo-1621905251918-48416bd8575a?auto=format&fit=crop&w=900&q=80"}
];

const categoryRoot = document.querySelector("#store-categories");
const productRoot = document.querySelector("#store-products");
const resultTitle = document.querySelector("#store-result-title");
const resultCount = document.querySelector("#store-result-count");
const enquiryItem = document.querySelector("#store-item");

function renderStore(selectedCategory = "All categories") {
  if (!categoryRoot || !productRoot) return;
  const categories = ["All categories", ...new Set(storeItems.map((item) => item.category))];
  categoryRoot.innerHTML = categories.map((category) =>
    `<button class="store-category${category === selectedCategory ? " active" : ""}" type="button" data-category="${category}" aria-pressed="${category === selectedCategory}">${category}</button>`
  ).join("");

  const visibleItems = selectedCategory === "All categories"
    ? storeItems
    : storeItems.filter((item) => item.category === selectedCategory);

  productRoot.innerHTML = visibleItems.map((item) => `
    <article class="store-product-card">
      <div class="store-product-image"><img src="${item.image}" alt="${item.name}" loading="lazy"><span class="store-product-category">${item.category}</span></div>
      <div class="store-product-copy">
        <h3>${item.name}</h3><p>${item.description}</p>
        <div class="store-product-bottom"><span class="store-product-price">Price on request</span><button class="store-enquire-button" type="button" data-item="${item.name}">Make an enquiry <span>↗</span></button></div>
      </div>
    </article>`
  ).join("");

  if (resultTitle) resultTitle.textContent = selectedCategory;
  if (resultCount) resultCount.textContent = `${visibleItems.length} ${visibleItems.length === 1 ? "item" : "items"}`;
}

categoryRoot?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (button) renderStore(button.dataset.category);
});

productRoot?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-item]");
  if (!button || !enquiryItem) return;
  enquiryItem.value = button.dataset.item;
  document.querySelector("#store-enquiry")?.scrollIntoView({ behavior: "smooth" });
  enquiryItem.focus({ preventScroll: true });
});

const storeForm = document.querySelector("#store-enquiry-form");
storeForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!storeForm.reportValidity()) return;
  const fields = new FormData(storeForm);
  const subject = `Unique Store enquiry — ${fields.get("item")}`;
  const body = [
    "UNIQUE STORE ENQUIRY",
    "",
    "Customer name: " + fields.get("name"),
    "Phone number: " + fields.get("phone"),
    "Email address: " + fields.get("email"),
    "Product or service: " + fields.get("item"),
    "Enquiry type: " + fields.get("request"),
    "",
    "Additional details:",
    fields.get("message") || "Not provided"
  ].join("\\n");
  const mailto = "mailto:info@arftech.com.ng?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  const note = document.querySelector("#store-form-note");
  if (note) note.textContent = "Your email application is opening with the enquiry addressed to info@arftech.com.ng. Review and send the message to complete your enquiry.";
  window.location.href = mailto;
});

renderStore();
