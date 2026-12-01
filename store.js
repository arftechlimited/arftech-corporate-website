const storeItems = [
  {name:"Business Laptops",category:"Computers & Electronics",description:"Portable computers for business, productivity, education and professional work.",image:"https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=900&q=80"},
  {name:"Desktop & Workstations",category:"Computers & Electronics",description:"Desktop computing options for offices, teams and specialist workloads.",image:"https://images.unsplash.com/photo-1587831990711-23ca6441447b?auto=format&fit=crop&w=900&q=80"},
  {name:"Printers & Scanners",category:"Office Equipment",description:"Document printing and scanning equipment for everyday business operations.",image:"https://images.unsplash.com/photo-1612815154858-60aa4c59eaa6?auto=format&fit=crop&w=900&q=80"},
  {name:"Office Technology",category:"Office Equipment",description:"Practical technology and equipment to support modern workspaces.",image:"https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=80"},
  {name:"Network Equipment",category:"Networking & Connectivity",description:"Routers, switches, wireless access and structured connectivity solutions.",image:"https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=900&q=80"},
  {name:"Servers & Storage",category:"ICT Infrastructure",description:"Server, storage and infrastructure options for dependable IT environments.",image:"https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=900&q=80"},
  {name:"CCTV & Access Control",category:"Security Systems",description:"Security cameras and access-control solutions for homes and organisations.",image:"https://images.unsplash.com/photo-1558008258-3256797b43f3?auto=format&fit=crop&w=900&q=80"},
  {name:"Software & Digital Solutions",category:"Software & Digital Solutions",description:"Websites, mobile applications, business platforms and tailored software services.",image:"https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=900&q=80"},
  {name:"Cloud & IT Services",category:"Software & Digital Solutions",description:"Cloud applications, hosting, integration and technology support services.",image:"https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=900&q=80"}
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
  ].join("\n");
  const mailto = "mailto:info@arftech.com.ng?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  const note = document.querySelector("#store-form-note");
  if (note) note.textContent = "Your email application is opening with the enquiry addressed to info@arftech.com.ng. Review and send the message to complete your enquiry.";
  window.location.href = mailto;
});

renderStore();
