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
      '<div class="catalogue-moq-fields"><label>Supplier minimum order quantity <span class="catalogue-required-star" aria-hidden="true">*</span><input type="number" name="supplierMinimumOrder" min="1" max="100000000" step="1" value="1" required inputmode="numeric"></label><small class="catalogue-field-help">Minimum quantity ARFTECH must order from the supplier.</small><label>Customer minimum order quantity <span class="catalogue-required-star" aria-hidden="true">*</span><input type="number" name="customerMinimumOrder" min="1" max="100000000" step="1" value="1" required inputmode="numeric"></label><small class="catalogue-field-help">Minimum quantity a customer must purchase in one order.</small><label>Customer maximum order quantity<input type="number" name="customerMaximumOrder" min="1" max="100000000" step="1" placeholder="No fixed maximum"></label><small class="catalogue-field-help">Leave blank to limit orders only by available stock.</small></div>' +
      '<div class="catalogue-pricing-policy"><h4>Automatic bulk pricing</h4><label>Minimum selling price (₦)<input type="number" name="minimumSellingPrice" min="0.01" step="0.01" placeholder="Must not be below verified product cost"></label><small class="catalogue-field-help">The system will never accept a bulk price below this floor. Verify the cost and margin before setting it.</small><label class="catalogue-policy-toggle"><input type="checkbox" name="quantityPricingEnabled"> Enable automatic quantity pricing for all customers</label><label>Bulk price tiers<textarea name="bulkPriceTiers" rows="4" placeholder="10-49:9500&#10;50+:9000"></textarea></label><small class="catalogue-field-help">One tier per line: minimum-maximum:unit price. Use + for an open-ended final tier. Example: 10-49:9500 and 50+:9000.</small><label>Reason for pricing policy change <span class="catalogue-required-star" aria-hidden="true">*</span><textarea name="pricingPolicyReason" rows="2" maxlength="500" required placeholder="Explain the business reason for this change."></textarea></label><button type="button" class="catalogue-policy-save" data-save-product-pricing>Save pricing policy</button></div>' +
      '<div class="catalogue-cost-profile"><h4>Private verified landed cost — Super Admin only</h4><p class="catalogue-field-help">Internal financial data. Never shown to customers or sent through the public catalogue.</p><label>Supplier unit cost (₦)<input type="number" name="supplierUnitCost" min="0" step="0.01"></label><label>Inbound freight per unit (₦)<input type="number" name="inboundFreightPerUnit" min="0" step="0.01" value="0"></label><label>Import charges per unit (₦)<input type="number" name="importChargesPerUnit" min="0" step="0.01" value="0"></label><label>Other landed cost per unit (₦)<input type="number" name="otherLandedCostPerUnit" min="0" step="0.01" value="0"></label><label>Cost evidence / reference<textarea name="costReferenceNote" rows="2" maxlength="500" placeholder="Supplier invoice, quote or verified cost reference"></textarea></label><label>Reason for cost verification<textarea name="costProfileReason" rows="2" maxlength="500" placeholder="Explain the verification or update"></textarea></label><p class="catalogue-field-help" data-landed-cost-total>Total landed cost: not yet recorded</p><button type="button" class="catalogue-policy-save" data-save-product-cost>Save verified landed cost</button></div>' +
            '<div class="catalogue-product-attributes"><h4>Product identity, size and packaging</h4><p class="catalogue-field-help">Enter the exact details printed by the manufacturer or confirmed by the supplier. Leave unknown fields blank.</p>' +
      '<div class="catalogue-attribute-grid">' +
      '<label>Brand<input name="attr_brand" maxlength="120" placeholder="e.g. Nivea Men"></label>' +
      '<label>Product type<input name="attr_productType" maxlength="120" placeholder="e.g. Roll-on deodorant"></label>' +
      '<label>Variant / model<input name="attr_variant" maxlength="120" placeholder="e.g. Dry Impact"></label>' +
      '<label>Net weight value<input name="attr_netWeightValue" type="number" min="0.001" step="0.001" placeholder="e.g. 25"></label>' +
      '<label>Net weight unit<select name="attr_netWeightUnit"><option value="">Not applicable</option><option value="mg">mg</option><option value="g">g</option><option value="kg">kg</option><option value="tonne">tonne</option></select></label>' +
      '<label>Net volume value<input name="attr_netVolumeValue" type="number" min="0.001" step="0.001" placeholder="e.g. 50"></label>' +
      '<label>Net volume unit<select name="attr_netVolumeUnit"><option value="">Not applicable</option><option value="ml">ml</option><option value="L">L</option></select></label>' +
      '<label>Pack quantity<input name="attr_packQuantity" type="number" min="1" step="1" placeholder="e.g. 12"></label>' +
      '<label>Pack unit<input name="attr_packUnit" maxlength="60" placeholder="e.g. bottles, sachets, pieces"></label>' +
      '<label>Material / composition<input name="attr_material" maxlength="240" placeholder="e.g. ceramic"></label>' +
      '<label>Colour<input name="attr_colour" maxlength="80"></label>' +
      '<label>Manufacturer<input name="attr_manufacturer" maxlength="160" placeholder="Official manufacturer name"></label>' +
      '<label>Country manufactured<input name="attr_countryManufactured" maxlength="100" placeholder="Where it was made"></label>' +
      '<label>Country of origin<input name="attr_countryOfOrigin" maxlength="100" placeholder="If different from manufacturing country"></label>' +
      '<label>Distributed by<input name="attr_distributedBy" maxlength="180" placeholder="Distributor or local representative"></label>' +
      '<label>Ingredients / composition<input name="attr_ingredients" maxlength="2000" placeholder="As stated on the official label; if applicable"></label>' +
      '<label>Age suitability<select name="attr_ageSuitability"><option value="">Not specified / not applicable</option><option value="Adults">Adults</option><option value="Children">Children</option><option value="Adults and children">Adults and children</option><option value="All ages">All ages</option><option value="Age-restricted — see label">Age-restricted — see label</option></select></label>' +
      '<label>Age details<input name="attr_ageDetails" maxlength="160" placeholder="e.g. 12 years and above, if stated"></label>' +
      '<label>Expiry / shelf life<input name="attr_expiryOrShelfLife" maxlength="160" placeholder="If applicable and confirmed"></label>' +
      '<label>Storage instructions<input name="attr_storageInstructions" maxlength="500" placeholder="Follow the product label"></label>' +
      '<label>Warnings / precautions<input name="attr_warnings" maxlength="1000" placeholder="If applicable; use verified label wording"></label>' +
      '<label>Registration / certification<input name="attr_certification" maxlength="300" placeholder="Only verified registration or certification details"></label>' +
      '<label>Capacity / dimensions<input name="attr_capacityOrDimensions" maxlength="160" placeholder="e.g. 330 ml capacity or 20 × 10 cm"></label>' +
      '<label>Barcode / GTIN<input name="attr_gtin" maxlength="32" placeholder="If available"></label>' +
      '</div><small class="catalogue-field-help">Weight and volume are separate. For example, a 50 ml roll-on uses net volume; a 25 kg bag uses net weight. Pack quantity describes how many individual units are included.</small></div>';
    form.querySelector(".media-entry")?.before(section);
    if(!currentUser?.roles?.includes("super_admin")){
      section.querySelector(".catalogue-pricing-policy")?.remove();
      section.querySelector(".catalogue-cost-profile")?.remove();
      if(form.elements.customerMinimumOrder)form.elements.customerMinimumOrder.disabled=true;
      if(form.elements.customerMaximumOrder)form.elements.customerMaximumOrder.disabled=true;
    }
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
    const maxOrder=String(form.elements.customerMaximumOrder?.value||"").trim();
    if(maxOrder) result.customerMaximumOrder=Math.max(1,Math.trunc(Number(maxOrder))); else delete result.customerMaximumOrder;
     const attributeNames = ["brand","productType","variant","netWeightValue","netWeightUnit","netVolumeValue","netVolumeUnit","packQuantity","packUnit","material","colour","manufacturer","countryManufactured","countryOfOrigin","distributedBy","ingredients","ageSuitability","ageDetails","expiryOrShelfLife","storageInstructions","warnings","certification","capacityOrDimensions","gtin"];
    for (const name of attributeNames) {
      const input = form.elements["attr_" + name];
      if (!input) continue;
      const raw = String(input.value || "").trim();
      if (!raw) { delete result[name]; continue; }
      if (name === "netWeightValue" || name === "netVolumeValue") {
        const value = Number(raw);
        if (!Number.isFinite(value) || value <= 0) throw new Error(name + " must be a positive number.");
        result[name] = value;
      } else if (name === "packQuantity") {
        const value = Number(raw);
        if (!Number.isInteger(value) || value < 1) throw new Error("Pack quantity must be a whole number greater than zero.");
        result[name] = value;
      } else result[name] = raw;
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
    for (const name of ["supplierMinimumOrder", "customerMinimumOrder", "customerMaximumOrder"]) {
      const input = form.elements[name], value = Number(input?.value);
      if (name==="customerMaximumOrder" && !String(input?.value||"").trim()) continue;
      if (!Number.isInteger(value) || value < 1 || value > 100000000) {
        input?.setCustomValidity("Enter a whole-number quantity within the allowed range."); input?.reportValidity(); input?.setCustomValidity(""); return false;
      }
    }
    const minimum=Number(form.elements.customerMinimumOrder?.value||1);
    const maximum=String(form.elements.customerMaximumOrder?.value||"").trim();
    if(maximum&&Number(maximum)<minimum){form.elements.customerMaximumOrder.setCustomValidity("Maximum must be at least the minimum.");form.elements.customerMaximumOrder.reportValidity();form.elements.customerMaximumOrder.setCustomValidity("");return false;}
    const floor=String(form.elements.minimumSellingPrice?.value||"").trim(), retail=String(form.elements.price?.value||"").trim();
    if(floor&&retail&&Number(floor)>Number(retail)){form.elements.minimumSellingPrice.setCustomValidity("Minimum selling price cannot exceed the standard price.");form.elements.minimumSellingPrice.reportValidity();form.elements.minimumSellingPrice.setCustomValidity("");return false;}
    if(currentUser?.roles?.includes("super_admin")&&!String(form.elements.pricingPolicyReason?.value||"").trim()){
      form.elements.pricingPolicyReason.setCustomValidity("Enter the reason for this pricing policy change.");
      form.elements.pricingPolicyReason.reportValidity();form.elements.pricingPolicyReason.setCustomValidity("");return false;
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
  async function savePricingPolicy(form) {
    const feedback=document.querySelector("#catalogueFeedback"),button=form.querySelector("[data-save-product-pricing]");
    const productId=form.dataset.richProductId;
    if(!productId){if(feedback)feedback.textContent="Save the product first, then edit its pricing policy.";return;}
    const reason=String(form.elements.pricingPolicyReason?.value||"").trim();
    if(reason.length<3){form.elements.pricingPolicyReason.setCustomValidity("Enter the reason for this pricing policy change.");form.elements.pricingPolicyReason.reportValidity();form.elements.pricingPolicyReason.setCustomValidity("");return;}
    const existing=await api("/api/catalogue/products/"+encodeURIComponent(productId)+"/pricing-policy");
    const standardPrice=Number(String(form.elements.price?.value||existing.policy?.standardUnitPrice||"").trim());
    if(!Number.isFinite(standardPrice)||standardPrice<=0){if(feedback)feedback.textContent="Set a valid standard product price before configuring bulk pricing.";return;}
    const minimum=Number(form.elements.customerMinimumOrder?.value||1);
    const maximumText=String(form.elements.customerMaximumOrder?.value||"").trim();
    const maximum=maximumText?Number(maximumText):null;
    const floorText=String(form.elements.minimumSellingPrice?.value||"").trim();
    const floor=floorText?Number(floorText):standardPrice;
    if(!Number.isInteger(minimum)||minimum<1||(maximum!==null&&(!Number.isInteger(maximum)||maximum<minimum))||!Number.isFinite(floor)||floor<=0||floor>standardPrice){
      if(feedback)feedback.textContent="Check the product minimum, maximum and minimum selling price.";return;
    }
    const tiers=String(form.elements.bulkPriceTiers?.value||"").split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
      const match=line.match(/^(\d+)(?:-(\d+)|\+)\s*:\s*(\d+(?:\.\d{1,2})?)$/);
      if(!match)throw new Error("Use minimum-maximum:price or minimum+:price for each bulk tier.");
      return {minimumQuantity:Number(match[1]),maximumQuantity:match[2]?Number(match[2]):null,unitPrice:Number(match[3])};
    });
    if(form.elements.quantityPricingEnabled?.checked&&!tiers.length){if(feedback)feedback.textContent="Add at least one bulk tier before enabling automatic pricing.";return;}
    if(button)button.disabled=true;
    try{
      await api("/api/catalogue/products/"+encodeURIComponent(productId)+"/pricing-policy",{
        method:"PUT",body:JSON.stringify({customerMinimumOrder:minimum,customerMaximumOrder:maximum,
          minimumSellingPrice:floor,quantityPricingEnabled:form.elements.quantityPricingEnabled?.checked===true,
          reason,tiers})
      });
      if(feedback)feedback.textContent="Product pricing policy saved. Existing orders remain unchanged.";
      await loadCatalogue();
    }catch(error){if(feedback)feedback.textContent=error.message||"Could not save product pricing policy.";}
    finally{if(button)button.disabled=false;}
  }
  async function saveProductCostProfile(form) {
    const feedback=document.querySelector("#catalogueFeedback"),button=form.querySelector("[data-save-product-cost]");
    const productId=form.dataset.richProductId;
    if(!productId){if(feedback)feedback.textContent="Save the product first, then record its verified landed cost.";return;}
    const names=["supplierUnitCost","inboundFreightPerUnit","importChargesPerUnit","otherLandedCostPerUnit"];
    const values={};
    for(const name of names){const raw=String(form.elements[name]?.value??"").trim();const n=raw===""?0:Number(raw);if(!Number.isFinite(n)||n<0){if(feedback)feedback.textContent="Enter valid non-negative cost amounts.";return;}values[name]=n;}
    if(!String(form.elements.supplierUnitCost?.value||"").trim()){if(feedback)feedback.textContent="Enter the supplier unit cost.";return;}
    const referenceNote=String(form.elements.costReferenceNote?.value||"").trim(),reason=String(form.elements.costProfileReason?.value||"").trim();
    if(referenceNote.length<3||reason.length<3){if(feedback)feedback.textContent="Add a cost evidence reference and a reason for verification.";return;}
    if(button)button.disabled=true;
    try{
      const result=await api("/api/catalogue/products/"+encodeURIComponent(productId)+"/cost-profile",{method:"PUT",body:JSON.stringify({...values,referenceNote,reason})});
      const total=Number(result.costProfile?.totalLandedCost);
      const label=form.querySelector("[data-landed-cost-total]");
      if(label)label.textContent="Verified total landed cost: ₦"+total.toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
      if(feedback)feedback.textContent="Verified landed cost saved privately. Bulk tiers below this cost are blocked.";
    }catch(error){if(feedback)feedback.textContent=error.message||"Could not save verified landed cost.";}
    finally{if(button)button.disabled=false;}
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
      let savedProductId=productId;
      if (productId) {
        await api("/api/catalogue/products/" + encodeURIComponent(productId), { method: "PATCH", body: JSON.stringify(payload) });
        if (feedback) feedback.textContent = "Product draft updated. Submit it for review when ready.";
      } else {
        const created = await api("/api/catalogue/products", { method: "POST", body: JSON.stringify(payload) });
        savedProductId = created.product?.id || "";
        const id = savedProductId;
        if (currentUser?.roles?.includes("super_admin") && id) {
          try {
            await api("/api/catalogue/products/" + encodeURIComponent(id) + "/submit", { method: "POST", body: JSON.stringify({}) });
            await api("/api/catalogue/products/" + encodeURIComponent(id) + "/approve", { method: "POST", body: JSON.stringify({}) });
            await api("/api/catalogue/products/" + encodeURIComponent(id) + "/publish", { method: "POST", body: JSON.stringify({}) });
            if (feedback) feedback.textContent = "Product published successfully.";
          } catch (error) { if (feedback) feedback.textContent = "Draft saved, but review or publishing remains incomplete: " + error.message; }
        } else if (feedback) feedback.textContent = "Product draft saved. Submit it for review when ready.";
      }
      if(savedProductId&&v.price&&currentUser?.roles?.includes("super_admin")){
        const tiers=String(v.bulkPriceTiers||"").split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
          const match=line.match(/^(\d+)(?:-(\d+)|\+)\s*:\s*(\d+(?:\.\d{1,2})?)$/);
          if(!match) throw new Error("Bulk tiers must use minimum-maximum:price or minimum+:price.");
          return {minimumQuantity:Number(match[1]),maximumQuantity:match[2]?Number(match[2]):null,unitPrice:Number(match[3])};
        });
        const floor=String(v.minimumSellingPrice||v.price).trim();
        await api("/api/catalogue/products/"+encodeURIComponent(savedProductId)+"/pricing-policy",{
          method:"PUT",body:JSON.stringify({
            customerMinimumOrder:Number(v.customerMinimumOrder||1),
            customerMaximumOrder:String(v.customerMaximumOrder||"").trim()?Number(v.customerMaximumOrder):null,
            minimumSellingPrice:Number(floor),quantityPricingEnabled:Boolean(v.quantityPricingEnabled),reason:String(v.pricingPolicyReason||"").trim(),tiers
          })
        });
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
        if (form.elements[name]) form.elements[name].value = String(specs[name] ?? product?.customerMinimumOrder ?? 1);
      }
      if(form.elements.customerMaximumOrder) form.elements.customerMaximumOrder.value=product?.customerMaximumOrder==null?"":String(product.customerMaximumOrder);
      if(form.elements.minimumSellingPrice) form.elements.minimumSellingPrice.value=product?.minimumSellingPrice||"";
      if(form.elements.quantityPricingEnabled) form.elements.quantityPricingEnabled.checked=product?.quantityPricingEnabled===true;
      if(form.elements.bulkPriceTiers) form.elements.bulkPriceTiers.value=(product?.pricingTiers||[]).map(t=>Number(t.minimumQuantity)+(t.maximumQuantity==null?"+":"-"+Number(t.maximumQuantity))+":"+t.unitPrice).join("\n");
      if(currentUser?.roles?.includes("super_admin")){
        try{
          const cost=await api("/api/catalogue/products/"+encodeURIComponent(id)+"/cost-profile");
          const profile=cost.costProfile;
          for(const name of ["supplierUnitCost","inboundFreightPerUnit","importChargesPerUnit"])
            if(form.elements[name])form.elements[name].value=profile?.[name]??"";
          if(form.elements.otherLandedCostPerUnit)form.elements.otherLandedCostPerUnit.value=profile?.otherLandedCostPerUnit??"";
          if(form.elements.costReferenceNote)form.elements.costReferenceNote.value=profile?.referenceNote??"";
          const total=form.querySelector("[data-landed-cost-total]");
          if(total)total.textContent=profile?"Verified total landed cost: ₦"+Number(profile.totalLandedCost).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2}):"Total landed cost: not yet recorded";
        }catch(error){const feedback=document.querySelector("#catalogueFeedback");if(feedback)feedback.textContent="Could not load private landed-cost details: "+error.message;}
      }
      for (const name of ["brand","productType","variant","netWeightValue","netWeightUnit","netVolumeValue","netVolumeUnit","packQuantity","packUnit","material","colour","manufacturer","countryManufactured","countryOfOrigin","distributedBy","ingredients","ageSuitability","ageDetails","expiryOrShelfLife","storageInstructions","warnings","certification","capacityOrDimensions","gtin"]) {
        const input = form.elements["attr_" + name];
        if (input) input.value = specs[name] == null ? "" : String(specs[name]);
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
  document.addEventListener("click",event=>{
    const button=event.target.closest("[data-save-product-pricing]");
    if(button){event.preventDefault();event.stopPropagation();const form=button.closest("form");if(form)void savePricingPolicy(form);}
  },true);
  document.addEventListener("click",event=>{
    const button=event.target.closest("[data-save-product-cost]");
    if(button){event.preventDefault();event.stopPropagation();const form=button.closest("form");if(form)void saveProductCostProfile(form);}
  },true);
  document.addEventListener("submit", event => {
    const form = event.target;
    if (form?.id !== "catalogueProductForm") return;
    event.preventDefault(); event.stopImmediatePropagation(); void saveForm(form);
  }, true);
  new MutationObserver(() => { const form = document.querySelector("#catalogueProductForm"); if (form) enhanceForm(form); }).observe(document.body, { childList: true, subtree: true });
  const style = document.createElement("style");
  style.textContent = '.catalogue-attribute-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.catalogue-attribute-grid label{display:block;margin-top:8px}.catalogue-attribute-grid input,.catalogue-attribute-grid select{width:100%;margin-top:5px;background:#101612;border:1px solid #3a473e;border-radius:6px;padding:9px;color:#e9f0ea;font:inherit;font-size:12px}.catalogue-product-attributes{margin-top:14px;padding:12px;border:1px solid #405246;border-radius:8px}.catalogue-product-attributes h4{margin:0 0 8px;color:#e9f0ea}.catalogue-attribute-grid select{min-height:36px}' +
    '.catalogue-word-counter{display:block;margin-top:5px;color:#9eaaa1;font-size:11px}.catalogue-word-counter.over-limit{color:#ff9b86}.catalogue-field-help{display:block;margin-top:5px;color:#9eaaa1;font-size:11px}.catalogue-details-section{grid-column:1/-1;border:1px solid #354238;border-radius:9px;padding:13px;margin:4px 0}.catalogue-details-section summary{cursor:pointer;font-weight:700;color:#e9f0ea}.catalogue-details-section textarea{width:100%;min-height:82px;resize:vertical;background:#101612;border:1px solid #3a473e;border-radius:6px;padding:10px;color:#e9f0ea;font:inherit;font-size:11px}.catalogue-details-section label{display:block;margin-top:12px}.catalogue-pricing-policy{margin-top:16px;padding:12px;border:1px solid #405246;border-radius:8px}.catalogue-pricing-policy h4{margin:0 0 8px;color:#e9f0ea}.catalogue-pricing-policy input[type=number],.catalogue-pricing-policy textarea{width:100%;margin-top:5px}.catalogue-pricing-policy .catalogue-policy-toggle{display:flex;align-items:center;gap:8px}.catalogue-pricing-policy .catalogue-policy-toggle input{width:auto}.catalogue-details-section .catalogue-field-help{font-weight:400}.catalogue-cost-profile{margin-top:14px;padding:12px;border:1px solid #66553a;border-radius:8px}.catalogue-cost-profile h4{margin:0 0 8px;color:#e9f0ea}.catalogue-cost-profile label{display:block;margin-top:10px}.catalogue-cost-profile input,.catalogue-cost-profile textarea{width:100%;margin-top:5px}';
  document.head.append(style);
})();