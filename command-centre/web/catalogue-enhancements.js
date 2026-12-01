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
    ["fullDescription", "Full product description", "Explain the product, its purpose, composition and intended use.", 1000, true],
    ["keyFeatures", "Key features", "Enter one feature per line (maximum 15).", 0, false],
    ["keyBenefits", "Key benefits", "Enter one verified benefit per line (maximum 15).", 0, false],
    ["applicationInstructions", "Application instructions", "Include preparation, dosage, timing and method only when verified by the manufacturer.", 500, false],
    ["safetyInformation", "Safety information", "Include precautions, handling, storage and warnings from the official product guidance.", 500, false],
    ["technicalSpecifications", "Technical specifications", "Composition, formulation, pack size, origin, model or other verified details.", 0, false]
  ];

  function makeCounter(name, limit, isList) {
    const suffix = isList ? "items" : "words";
    return '<small class="catalogue-word-counter" data-counter="' + name + '">0' + (limit ? " / " + limit : "") + " " + suffix + "</small>";
  }
  function enhanceForm(form) {
    if (!form || form.dataset.richCatalogueReady === "true") return;
    form.dataset.richCatalogueReady = "true";
    const short = form.elements.description;
    if (short) {
      short.setAttribute("maxlength", "4000");
      short.insertAdjacentHTML("afterend", '<small class="catalogue-field-help">Keep this customer-facing summary concise. Maximum 150 words.</small>' + makeCounter("description", SHORT_LIMIT, false));
    }
    const section = document.createElement("details");
    section.className = "catalogue-details-section";
    section.open = false;
    section.innerHTML = '<summary>Detailed product information (recommended)</summary><p class="catalogue-field-help">Add verified manufacturer information. These details are saved with the product record.</p>' +
      fields.map(([name, label, hint, limit, required]) => {
        const list = name === "keyFeatures" || name === "keyBenefits";
        const type = list ? "textarea" : "textarea";
        return '<label class="wide-field">' + label + (required ? ' <span aria-hidden="true">*</span>' : '') +
          '<textarea name="rich_' + name + '" rows="' + (name === "fullDescription" ? 6 : 3) + '" ' +
          (limit ? 'maxlength="' + (limit * 40) + '"' : 'maxlength="12000"') +
          (required ? ' required' : '') + ' placeholder="' + esc(hint) + '"></textarea>' +
          '<small class="catalogue-field-help">' + esc(hint) + '</small>' +
          makeCounter(name, list ? 15 : limit, list) + '</label>';
      }).join("");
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
    for (const [name] of fields) {
      const input = form.elements["rich_" + name];
      if (!input) continue;
      const value = String(input.value || "").trim();
      if (name === "keyFeatures" || name === "keyBenefits") {
        result[name] = value.split(/\n/).map(x => x.trim()).filter(Boolean);
      } else if (value) result[name] = value;
      else delete result[name];
    }
    return result;
  }
  function validate(form) {
    let valid = true;
    const short = form.elements.description;
    if (countWords(short.value) > SHORT_LIMIT) {
      updateCounter(short);
      short.setCustomValidity("Short description must not exceed 150 words.");
      short.reportValidity();
      short.setCustomValidity("");
      valid = false;
    }
    for (const [name, , , limit] of fields) {
      const input = form.elements["rich_" + name];
      if (!input) continue;
      if (limit && countWords(input.value) > limit) {
        updateCounter(input);
        input.setCustomValidity(name + " must not exceed " + limit + " words.");
        input.reportValidity();
        input.setCustomValidity("");
        valid = false;
        break;
      }
      if ((name === "keyFeatures" || name === "keyBenefits") &&
          input.value.split(/\n/).map(x => x.trim()).filter(Boolean).length > 15) {
        input.setCustomValidity("Enter no more than 15 items, one per line.");
        input.reportValidity();
        input.setCustomValidity("");
        valid = false;
        break;
      }
    }
    return valid;
  }
  async function saveForm(form) {
    const feedback = document.querySelector("#catalogueFeedback");
    const button = document.querySelector("#catalogueSaveButton");
    if (!validate(form)) return;
    const v = Object.fromEntries(new FormData(form));
    const imageUrls = [v.image1, v.image2, v.image3].map(x => String(x || "").trim()).filter(Boolean);
    const payload = {
      category: v.category,
      name: String(v.name).trim(),
      description: String(v.description).trim(),
      specifications: collectSpecifications(form, form._catalogueExistingSpecifications),
      imageUrls,
      videoUrl: String(v.videoUrl || "").trim(),
      brochureUrl: String(v.brochureUrl || "").trim(),
      availability: v.availability
    };
    if (v.price) payload.price = String(v.price).trim();
    if (feedback) feedback.textContent = "Saving product information…";
    if (button) button.disabled = true;
    try {
      const productId = form.dataset.richProductId;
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
          } catch (error) {
            if (feedback) feedback.textContent = "Draft saved, but review or publishing remains incomplete: " + error.message;
          }
        } else if (feedback) feedback.textContent = "Product draft saved. Submit it for review when ready.";
      }
      form.reset();
      form.dataset.richProductId = "";
      form._catalogueExistingSpecifications = {};
      form.querySelectorAll("textarea[name^='rich_'], textarea[name='description']").forEach(updateCounter);
      document.querySelector("#catalogueSaveButton").textContent = "Save product draft";
      document.querySelector("#cancelCatalogueEdit").hidden = true;
      document.querySelector("#catalogueImagePreviews").innerHTML = '<span class="media-empty">Image previews will appear here.</span>';
      document.querySelector("#catalogueVideoPreview").textContent = "Video link preview will appear here.";
      await loadCatalogue();
    } catch (error) {
      if (feedback) feedback.textContent = error.message || "Could not save product.";
    } finally {
      if (button) button.disabled = false;
    }
  }
  async function loadExtendedFields(button) {
    const form = document.querySelector("#catalogueProductForm");
    const id = button?.dataset?.catalogueEdit;
    if (!form || !id) return;
    form.dataset.richProductId = id;
    try {
      const data = await api("/api/catalogue/products");
      const product = (data.products || []).find(item => item.id === id);
      const specs = product?.specifications || {};
      form._catalogueExistingSpecifications = specs;
      for (const [name] of fields) {
        const input = form.elements["rich_" + name];
        if (!input) continue;
        const value = specs[name];
        input.value = Array.isArray(value) ? value.join("\n") : (value || "");
        updateCounter(input);
      }
      const section = form.querySelector(".catalogue-details-section");
      if (section && fields.some(([name]) => form.elements["rich_" + name]?.value)) section.open = true;
    } catch (error) {
      const feedback = document.querySelector("#catalogueFeedback");
      if (feedback) feedback.textContent = "Could not load extended product information: " + error.message;
    }
  }
  document.addEventListener("click", event => {
    const edit = event.target.closest("[data-catalogue-edit]");
    if (edit) setTimeout(() => loadExtendedFields(edit), 250);
    if (event.target.closest("#cancelCatalogueEdit")) {
      const form = document.querySelector("#catalogueProductForm");
      if (form) {
        form.dataset.richProductId = "";
        form._catalogueExistingSpecifications = {};
        form.querySelectorAll("textarea[name^='rich_']").forEach(input => { input.value = ""; updateCounter(input); });
      }
    }
  }, true);
  document.addEventListener("submit", event => {
    const form = event.target;
    if (form?.id !== "catalogueProductForm") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void saveForm(form);
  }, true);
  const observer = new MutationObserver(() => {
    const form = document.querySelector("#catalogueProductForm");
    if (form) enhanceForm(form);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  const style = document.createElement("style");
  style.textContent = '.catalogue-word-counter{display:block;margin-top:5px;color:#9eaaa1;font-size:11px}.catalogue-word-counter.over-limit{color:#ff9b86}.catalogue-field-help{display:block;margin-top:5px;color:#9eaaa1;font-size:11px}.catalogue-details-section{grid-column:1/-1;border:1px solid #354238;border-radius:9px;padding:13px;margin:4px 0}.catalogue-details-section summary{cursor:pointer;font-weight:700;color:#e9f0ea}.catalogue-details-section textarea{width:100%;min-height:82px;resize:vertical;background:#101612;border:1px solid #3a473e;border-radius:6px;padding:10px;color:#e9f0ea;font:inherit;font-size:11px}.catalogue-details-section label{display:block;margin-top:12px}.catalogue-details-section .catalogue-field-help{font-weight:400}';
  document.head.append(style);
})();