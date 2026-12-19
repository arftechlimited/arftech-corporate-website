/* ARFTECH Product Catalogue — richer product information fields.
 * Existing product records and media URLs remain compatible.
 * Detailed text is stored in the existing JSONB specifications field.
 */
(() => {
  "use strict";
  const SHORT_LIMIT = 150;
  const LIMITS = { fullDescription: 1000, applicationInstructions: 500, safetyInformation: 500 };
  const countWords = value => String(value || "").trim().split(/\s+/u).filter(Boolean).length;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const fields = [
    ["fullDescription", "Full product description", "Explain the product, its purpose, composition and intended use.", 1000],
    ["keyFeatures", "Key features", "Enter one feature per line (maximum 15).", 0],
    ["keyBenefits", "Key benefits", "Enter one verified benefit per line (maximum 15).", 0],
    ["applicationInstructions", "Application instructions", "Include preparation, dosage, timing and method only when verified by the manufacturer.", 500],
    ["safetyInformation", "Safety information", "Include precautions, handling, storage and warnings from the official product guidance.", 500],
    ["technicalSpecifications", "Technical specifications", "Composition, formulation, pack size, origin, model or other verified details.", 0]
  ];
  function makeCounter(name, limit, isList) {
    return '<small class="catalogue-word-counter" data-counter="' + name + '">0' + (limit ? " / " + limit : "") + " " + (isList ? "items" : "words") + "</small>";
  }
  function enhanceForm(form) {
    if (!form || form.dataset.richCatalogueReady === "true") return;
    form.dataset.richCatalogueReady = "true";
    const short = form.elements.description;
    if (short) short.insertAdjacentHTML("afterend", '<small class="catalogue-field-help">Maximum 150 words. Keep this customer-facing summary concise.</small>' + makeCounter("description", SHORT_LIMIT, false));
    const section = document.createElement("details");
    section.className = "catalogue-details-section";
    section.innerHTML = '<summary>Detailed product information (recommended)</summary><p class="catalogue-field-help">These fields are optional for draft creation. Add verified manufacturer information where available.</p>' +
      fields.map(([name, label, hint, limit]) => {
        const list = name === "keyFeatures" || name === "keyBenefits";
        return '<label class="wide-field">' + label + '<textarea name="rich_' + name + '" rows="' + (name === "fullDescription" ? 6 : 3) + '" maxlength="' + (limit ? limit * 40 : 12000) + '" placeholder="' + esc(hint) + '"></textarea><small class="catalogue-field-help">' + esc(hint) + '</small>' + makeCounter(name, list ? 15 : limit, list) + '</label>';
      }).join("") +
      '<div class="catalogue-moq-fields"><label>Supplier minimum order quantity<input type="number" name="supplierMinimumOrder" min="1" max="100000000" step="1" value="1" required></label><small class="catalogue-field-help">Minimum quantity ARFTECH must order from the supplier.</small><label>Customer minimum order quantity<input type="number" name="customerMinimumOrder" min="1" max="100" step="1" value="1" required></label><small class="catalogue-field-help">Minimum quantity a customer must purchase in one order.</small></div>';
    form.querySelector(".media-entry")?.before(section);
    form.querySelectorAll("textarea[name^='rich_'], textarea[name='description']").forEach(input => {
      input.addEventListener("input", () => updateCounter(input));
      updateCounter(input);
    });
  }
  function updateCounter(input) {
    const name = input.name === "description" ? "description" : input.name.replace(/^rich_/, "");
    const counter = input.form?.querySelector('[data-counter="' + name + '"]');
    if (!counter) return;
    const isList = name === "keyFeatures" || name === "keyBenefits";
    const count = isList ? input.value.split(/\n/).map(x => x.trim()).filter(Boolean).length : countWords(input.value);
    const limit = name === "description" ? SHORT_LIMIT : (isList ? 15 : (LIMITS[name] || 0));
    counter.textContent = count + (limit ? " / " + limit : "") + (isList ? " items" : " words");
    counter.classList.toggle("over-limit", limit > 0 && count > limit);
  }
  function collectSpecifications(form, existing = {}) {
    const result = { ...(existing && typeof existing === "object" ? existing : {}) };
    for (const name of ["supplierMinimumOrder", "customerMinimumOrder"]) {
      const input = form.elements[name];
      result[name] = Math.max(1, Math.trunc(Number(input?.value || 1)));
    }
    for (const [name] of fields) {
      const input = form.elements["rich_" + name];
      if (!input) continue;
      const value = String(input.value || "").trim();
      if (name === "keyFeatures" || name === "keyBenefits") result[name] = value.split(/\n/).map(x => x.trim()).filter(Boolean);
      else if (value) result[name] = value;
      else delete result[name];
    }
    return result;
  }
  function validate(form) {
    const short = form.elements.description;
    if (countWords(short.value) > SHORT_LIMIT) {
      updateCounter(short); short.setCustomValidity("Short description must not exceed 150 words."); short.reportValidity(); short.setCustomValidity(""); return false;
    }
    for (const name of ["supplierMinimumOrder", "customerMinimumOrder"]) {
      const input = form.elements[name], value = Number(input?.value);
      if (!Number.isInteger(value) || value < 1 || value > (name === "customerMinimumOrder" ? 100 : 100000000)) {
        input?.setCustomValidity("Enter a whole-number minimum quantity within the allowed range."); input?.reportValidity(); input?.setCustomValidity(""); return false;
      }
    }
    for (const [name, , , limit] of fields) {
      const input = form.elements["rich_" + name];
      if (!input) continue;
      const count = name === "keyFeatures" || name === "keyBenefits" ? input.value.split(/\n/).map(x => x.trim()).filter(Boolean).length : countWords(input.value);
      const max = name === "keyFeatures" || name === "keyBenefits" ? 15 : limit;
      if (max && count > max) {
        updateCounter(input); input.setCustomValidity(name + " must not exceed " + max + (name.startsWith("key") ? " items." : " words.")); input.reportValidity(); input.setCustomValidity(""); return false;
      }
    }
    return true;
  }
  async function saveForm(form) {
    const feedback = document.querySelector("#catalogueFeedback"), button = document.querySelector("#catalogueSaveButton");
    if (!validate(form)) return;
    const v = Object.fromEntries(new FormData(form));
    const productId = form.dataset.richProductId;
    const payload = {
      category: v.category, name: String(v.name).trim(), description: String(v.description).trim(),
      specifications: collectSpecifications(form, form._catalogueExistingSpecifications),
      imageUrls: [v.image1, v.image2, v.image3].map(x => String(x || "").trim()).filter(Boolean),
      videoUrl: String(v.videoUrl || "").trim(), brochureUrl: String(v.brochureUrl || "").trim(),
      sellerType: String(v.sellerType || "arftech_direct"), supplierBusinessName: String(v.supplierBusinessName || "").trim(),
      originState: String(v.originState || "").trim(),
      stockQuantity: Number(productId ? form.dataset.richStockQuantity : v.stockQuantity)
    };
    if (v.price) payload.price = String(v.price).trim();
    if (feedback) feedback.textContent = "Saving product information…";
    if (button) button.disabled = true;
    try {
      if (productId) {
        await api("/api/catalogue/products/" + encodeURIComponent(productId), { method: "PATCH", body: JSON.stringify(payload) });
        if (feedback) feedback.textContent = "Product draft updated. Submit it for review when ready.";
      } else {
        const created = await api("/api/catalogue/products", { method: "POST", body: JSON.stringify(payload) });
        const id = created.product?.id;
        if (currentUser?.roles?.includes("super_admin") && id) {
          try {
            await api("/api/catalogue/products/" + encodeURIComponent(id) + "/submit", { method: "POST", body: JSON.stringify({}) });
            await api("/api/catalogue/products/" + encodeURIComponent(id) + "/approve", { method: "POST", body: JSON.stringify({}) });
            await api("/api/catalogue/products/" + encodeURIComponent(id) + "/publish", { method: "POST", body: JSON.stringify({}) });
            if (feedback) feedback.textContent = "Product published successfully.";
          } catch (error) { if (feedback) feedback.textContent = "Draft saved, but review or publishing remains incomplete: " + error.message; }
        } else if (feedback) feedback.textContent = "Product draft saved. Submit it for review when ready.";
      }
      form.reset(); form.elements.stockQuantity.disabled = false; delete form.dataset.richStockQuantity; form.dataset.richProductId = ""; form._catalogueExistingSpecifications = {};
      form.querySelectorAll("textarea[name^='rich_'], textarea[name='description']").forEach(updateCounter);
      document.querySelector("#catalogueSaveButton").textContent = "Save product draft";
      document.querySelector("#cancelCatalogueEdit").hidden = true;
      document.querySelector("#catalogueImagePreviews").innerHTML = '<span class="media-empty">Image previews will appear here.</span>';
      document.querySelector("#catalogueVideoPreview").textContent = "Video link preview will appear here.";
      await loadCatalogue();
    } catch (error) { if (feedback) feedback.textContent = error.message || "Could not save product."; }
    finally { if (button) button.disabled = false; }
  }
  async function loadExtendedFields(button) {
    const form = document.querySelector("#catalogueProductForm"), id = button?.dataset?.catalogueEdit;
    if (!form || !id) return;
    form.dataset.richProductId = id;
    try {
      const data = await api("/api/catalogue/products"), product = (data.products || []).find(item => item.id === id), specs = product?.specifications || {};
      form._catalogueExistingSpecifications = specs;
      form.dataset.richStockQuantity = String(product?.stockQuantity ?? 0);
      if (form.elements.stockQuantity) form.elements.stockQuantity.disabled = true;
      for (const name of ["supplierMinimumOrder", "customerMinimumOrder"]) {
        if (form.elements[name]) form.elements[name].value = String(specs[name] ?? 1);
      }
      for (const [name] of fields) {
        const input = form.elements["rich_" + name]; if (!input) continue;
        const value = specs[name]; input.value = Array.isArray(value) ? value.join("\n") : (value || ""); updateCounter(input);
      }
      const section = form.querySelector(".catalogue-details-section");
      if (section) section.open = true;
    } catch (error) { const feedback = document.querySelector("#catalogueFeedback"); if (feedback) feedback.textContent = "Could not load extended product information: " + error.message; }
  }
  document.addEventListener("click", event => {
    const edit = event.target.closest("[data-catalogue-edit]");
    if (edit) setTimeout(() => loadExtendedFields(edit), 250);
    if (event.target.closest("#cancelCatalogueEdit")) {
      const form = document.querySelector("#catalogueProductForm");
      if (form) { form.dataset.richProductId = ""; delete form.dataset.richStockQuantity; form.elements.stockQuantity.disabled = false; form._catalogueExistingSpecifications = {}; form.querySelectorAll("textarea[name^='rich_']").forEach(input => { input.value = ""; updateCounter(input); }); }
    }
  }, true);
  document.addEventListener("submit", event => {
    const form = event.target;
    if (form?.id !== "catalogueProductForm") return;
    event.preventDefault(); event.stopImmediatePropagation(); void saveForm(form);
  }, true);
  new MutationObserver(() => { const form = document.querySelector("#catalogueProductForm"); if (form) enhanceForm(form); }).observe(document.body, { childList: true, subtree: true });
  const style = document.createElement("style");
  style.textContent = '.catalogue-word-counter{display:block;margin-top:5px;color:#9eaaa1;font-size:11px}.catalogue-word-counter.over-limit{color:#ff9b86}.catalogue-field-help{display:block;margin-top:5px;color:#9eaaa1;font-size:11px}.catalogue-details-section{grid-column:1/-1;border:1px solid #354238;border-radius:9px;padding:13px;margin:4px 0}.catalogue-details-section summary{cursor:pointer;font-weight:700;color:#e9f0ea}.catalogue-details-section textarea{width:100%;min-height:82px;resize:vertical;background:#101612;border:1px solid #3a473e;border-radius:6px;padding:10px;color:#e9f0ea;font:inherit;font-size:11px}.catalogue-details-section label{display:block;margin-top:12px}.catalogue-details-section .catalogue-field-help{font-weight:400}';
  document.head.append(style);
})();