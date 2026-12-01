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
  // SPW-001: deterministic offline copy cleanup; never invents product claims.
  const spellingFixes = [
    [/\bteh\b/gi, "the"], [/\brecieve\b/gi, "receive"],
    [/\bmanufaturer\b/gi, "manufacturer"], [/\binstrutions\b/gi, "instructions"],
    [/\bprodcut\b/gi, "product"], [/\bbenifits?\b/gi, "benefits"],
    [/\bavailble\b/gi, "available"], [/\baplication\b/gi, "application"],
    [/\bspecifcations?\b/gi, "specifications"], [/\bequipement\b/gi, "equipment"],
    [/\bagricuture\b/gi, "agriculture"], [/\bwich\b/gi, "which"],
    [/\bthier\b/gi, "their"], [/\bwiht\b/gi, "with"],
    [/\bis good product\b/gi, "is a good product"],
    [/\bfor farmer\b/gi, "for farmers"], [/\bon crop\b/gi, "on crops"]
  ];
  function cleanCopy(value, sentence = true) {
    return String(value || "").replace(/\r\n?/g, "\n").split("\n").map(line => {
      let item = line.replace(/[\t ]+/g, " ").trim();
      for (const [pattern, replacement] of spellingFixes) item = item.replace(pattern, replacement);
      item = item.replace(/\bi\b/g, "I").replace(/\s+([,.;!?])/g, "$1").replace(/([,;])(?=\S)/g, "$1 ");
      item = item.replace(/([.!?]){2,}/g, "$1");
      if (sentence && item && !/[-:;.!?]$/.test(item)) item += ".";
      if (sentence && item) item = item.charAt(0).toLocaleUpperCase() + item.slice(1);
      return item;
    }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  // Move only explicitly labelled facts into their matching existing fields.
  // Unlabelled text stays in the overview; no product claims are generated.
  function distributeLabeledDetails(form) {
    const description = form.elements.description;
    if (!description) return;
    const routes = {
      overview: "fullDescription", "product overview": "fullDescription", description: "fullDescription",
      features: "keyFeatures", "key features": "keyFeatures",
      benefits: "keyBenefits", "key benefits": "keyBenefits",
      specifications: "technicalSpecifications", "technical specifications": "technicalSpecifications",
      application: "applicationInstructions", usage: "applicationInstructions", instructions: "applicationInstructions",
      "application instructions": "applicationInstructions",
      safety: "safetyInformation", precautions: "safetyInformation", "safety information": "safetyInformation"
    };
    const lines = String(description.value || "").split(/\\r?\\n/);
    const extracted = {};
    let active = null, overview = [];
    for ( (const line of lines) ) {
      const match = line.trim().match(/^([A-Za-z][A-Za-z ]{1,35})\\s*:\\s*(.*)$/);
      const key = match && routes[match[1].trim().toLocaleLowerCase()];
      if (key) { active = key; if (!extracted[key]) extracted[key] = []; if (match[2]) extracted[key].push(match[2]); continue; }
      if (active) extracted[active].push(line);
      else overview.push(line);
    }
    const fieldsByKey = { fullDescription: "rich_fullDescription", keyFeatures: "rich_keyFeatures", keyBenefits: "rich_keyBenefits", technicalSpecifications: "rich_technicalSpecifications", applicationInstructions: "rich_applicationInstructions", safetyInformation: "rich_safetyInformation" };
    for (const [key, fieldName] of Object.entries(fieldsByKey)) {
      const input = form.elements[fieldName];
      const value = (extracted[key] || []).join("\\n").trim();
      if (input && value && !input.value.trim()) input.value = value;
    }
    if (Object.keys(extracted).length) description.value = overview.join("\\n").trim();
  }
  function prepareSmartProduct(form) {
    const name = form.elements.name, description = form.elements.description;
    const before = [name?.value, description?.value, ...fields.map(([key]) => form.elements["rich_" + key]?.value)].join("\u241f");
    if (name) name.value = cleanCopy(name.value, false);
    if (description) description.value = cleanCopy(description.value);
    distributeLabeledDetails(form);
    for (const [key] of fields) {
      const input = form.elements["rich_" + key];
      if (!input) continue;
      const isList = key === "keyFeatures" || key === "keyBenefits";
      input.value = isList
        ? input.value.split("\n").map(line => cleanCopy(line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, ""), false)).filter(Boolean).join("\n")
        : cleanCopy(input.value);
      updateCounter(input);
    }
    if (description && form.elements.rich_fullDescription && !form.elements.rich_fullDescription.value.trim()) {
      form.elements.rich_fullDescription.value = description.value;
      updateCounter(form.elements.rich_fullDescription);
    }
    const after = [name?.value, description?.value, ...fields.map(([key]) => form.elements["rich_" + key]?.value)].join("\u241f");
    return before !== after;
  }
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
    if (form.dataset.spwReviewPending !== "true") {
      prepareSmartProduct(form);
      form.dataset.spwReviewPending = "true";
      if (button) button.textContent = "Confirm & save product draft";
      if (feedback) feedback.textContent = "SPW-001 checked spelling, punctuation and formatting. Review the updated fields, make any edits, then select Confirm & save.";
      form.querySelector(".catalogue-details-section")?.setAttribute("open", "");
      return;
    }
    form.dataset.spwReviewPending = "false";
    const v = Object.fromEntries(new FormData(form));
    const payload = {
      category: v.category, name: String(v.name).trim(), description: String(v.description).trim(),
      specifications: collectSpecifications(form, form._catalogueExistingSpecifications),
      imageUrls: [v.image1, v.image2, v.image3].map(x => String(x || "").trim()).filter(Boolean),
      videoUrl: String(v.videoUrl || "").trim(), brochureUrl: String(v.brochureUrl || "").trim(), availability: v.availability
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
          } catch (error) { if (feedback) feedback.textContent = "Draft saved, but review or publishing remains incomplete: " + error.message; }
        } else if (feedback) feedback.textContent = "Product draft saved. Submit it for review when ready.";
      }
      form.reset(); form.dataset.richProductId = ""; form.dataset.spwReviewPending = "false"; form._catalogueExistingSpecifications = {};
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
      for (const [name] of fields) {
        const input = form.elements["rich_" + name]; if (!input) continue;
        const value = specs[name]; input.value = Array.isArray(value) ? value.join("\n") : (value || ""); updateCounter(input);
      }
      const section = form.querySelector(".catalogue-details-section");
      if (section && fields.some(([name]) => form.elements["rich_" + name]?.value)) section.open = true;
    } catch (error) { const feedback = document.querySelector("#catalogueFeedback"); if (feedback) feedback.textContent = "Could not load extended product information: " + error.message; }
  }
  document.addEventListener("click", event => {
    const edit = event.target.closest("[data-catalogue-edit]");
    if (edit) setTimeout(() => loadExtendedFields(edit), 250);
    if (event.target.closest("#cancelCatalogueEdit")) {
      const form = document.querySelector("#catalogueProductForm");
      if (form) { form.dataset.richProductId = ""; form.dataset.spwReviewPending = "false"; form._catalogueExistingSpecifications = {}; form.querySelectorAll("textarea[name^='rich_']").forEach(input => { input.value = ""; updateCounter(input); }); const save = document.querySelector("#catalogueSaveButton"); if (save) save.textContent = "Save product draft"; }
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