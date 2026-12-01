(() => {
  "use strict";
  const search = document.querySelector("#store-product-search");
  const clear = document.querySelector("#store-search-clear");
  const categoryRoot = document.querySelector("#store-categories");
  const productRoot = document.querySelector("#store-products");
  const resultTitle = document.querySelector("#store-result-title");
  const resultCount = document.querySelector("#store-result-count");
  if (!search || !productRoot) return;

  let activeCategory = "All categories";
  const normalize = value => String(value || "").toLocaleLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").trim();

  function applySearch() {
    const query = normalize(search.value);
    const cards = Array.from(productRoot.querySelectorAll(".store-product-card"));
    if (!cards.length) return;

    let matches = 0;
    cards.forEach(card => {
      const matched = !query || normalize(card.textContent).includes(query);
      card.hidden = !matched;
      if (matched) matches += 1;
    });

    let empty = productRoot.querySelector(".store-search-empty");
    if (!empty) {
      empty = document.createElement("div");
      empty.className = "store-search-empty";
      empty.hidden = true;
      empty.innerHTML = "<strong>No products found</strong><p>Try another product name, brand or keyword.</p>";
      productRoot.append(empty);
    }
    empty.hidden = !query || matches > 0;
    if (resultTitle) resultTitle.textContent = query ? "Search results" : activeCategory;
    if (resultCount) resultCount.textContent = query
      ? matches + " " + (matches === 1 ? "matching product" : "matching products")
      : cards.length + " " + (cards.length === 1 ? "product" : "products");
  }

  search.addEventListener("input", () => {
    if (search.value.trim()) {
      const allButton = categoryRoot?.querySelector('[data-category="All categories"]');
      if (allButton && !allButton.classList.contains("active")) allButton.click();
    }
    if (clear) clear.hidden = !search.value;
    applySearch();
  });

  clear?.addEventListener("click", () => {
    search.value = "";
    clear.hidden = true;
    applySearch();
    search.focus();
  });

  categoryRoot?.addEventListener("click", event => {
    const button = event.target.closest("[data-category]");
    if (button) activeCategory = button.dataset.category || "All categories";
  });

  const observer = new MutationObserver(applySearch);
  observer.observe(productRoot, { childList: true, subtree: true });
  applySearch();
})();
