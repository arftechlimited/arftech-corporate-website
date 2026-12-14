(() => {
  const categories = [
    ["airtime", "Airtime"],
    ["data", "Regular Data"],
    ["sme_data", "SME Data"],
  ];
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const naira = kobo => "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", {minimumFractionDigits:2,maximumFractionDigits:2});
  const request = async (path, options={}) => {
    const response = await fetch(path, {credentials:"same-origin", cache:"no-store", ...options, headers:{"Accept":"application/json",...(options.headers||{})}});
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Pricing request could not be completed.");
    return body;
  };
  window.airtimeDataPricingPanel = () => `
    <section class="panel" id="airtimeDataPricingPanel">
      <div class="admin-toolbar"><div><div class="eyebrow">AIRTIME · REGULAR DATA · SME DATA</div><h3>Central airtime & data pricing</h3><p class="panel-sub">Supplier costs stay internal. Only independently approved ARFTECH selling prices are published to the customer platform.</p></div><button class="small-button" id="refreshAirtimeDataPricing" type="button">Refresh</button></div>
      <div class="admin-form" style="margin-bottom:18px">
        <label>Category markup (%)<select id="adpMarkupCategory"><option value="airtime">Airtime</option><option value="data">Regular Data</option><option value="sme_data">SME Data</option></select></label>
        <label>Markup percentage<input id="adpMarkupPercent" type="number" min="0" max="1000" step="0.01" placeholder="e.g. 5"></label>
        <div class="form-actions"><button class="primary-button" id="saveAirtimeDataMarkup" type="button">Save category markup</button><span id="adpMarkupFeedback" class="form-feedback" role="status"></span></div>
      </div>
      <div class="admin-form" style="margin-bottom:18px">
        <label>Price category<select id="adpProposalCategory"><option value="airtime">Airtime</option><option value="data">Regular Data</option><option value="sme_data">SME Data</option></select></label>
        <div id="adpAirtimeFields" class="admin-form">
          <label>Mobile network<select id="adpAirtimeNetwork"><option value="101">MTN</option><option value="100">Airtel</option><option value="102">Glo</option><option value="103">9mobile</option></select></label>
          <label>Airtime face value (NGN)<input id="adpAirtimeFaceValue" type="number" min="50" max="5000" step="1" inputmode="numeric" placeholder="e.g. 500"></label>
          <p class="panel-sub" style="grid-column:1/-1">Customer pays exactly this face value at the approved 0% Airtime markup. This is the customer pricing base, not a statement of Arewa supplier settlement cost; any supplier commission is reconciled separately.</p>
          <p class="panel-sub" id="adpGeneratedAirtimeKey" style="grid-column:1/-1">Generated item key: airtime:101:500</p>
        </div>
        <div id="adpOtherPriceFields" class="admin-form" style="display:none">
          <label>Canonical item key<input id="adpItemKey" maxlength="160" placeholder="e.g. sme-data:mtn:bundle-code"></label>
          <label>Supplier cost (NGN)<input id="adpSupplierCost" type="number" min="0.01" max="1000000" step="0.01"></label>
        </div>
        <div class="form-actions"><button class="primary-button" id="submitAirtimeDataProposal" type="button">Submit price proposal</button><span id="adpProposalFeedback" class="form-feedback" role="status"></span></div>
      </div>
      <div id="airtimeDataPriceRows" class="directory-wrap"><div class="empty-state">Loading price versions…</div></div>
      <p class="panel-sub">Approval requires a different super administrator from the person who submitted the proposal. Changes here do not make supplier purchases or customer wallet deductions.</p>
    </section>`;
  window.loadAirtimeDataPricing = async () => {
    const root = document.getElementById("airtimeDataPricingPanel");
    if (!root) return;
    const rows = root.querySelector("#airtimeDataPriceRows");
    const markupFeedback = root.querySelector("#adpMarkupFeedback");
    const proposalFeedback = root.querySelector("#adpProposalFeedback");
    const refresh = async () => {
      rows.innerHTML = '<div class="empty-state">Loading price versions…</div>';
      try {
        const [prices, settings] = await Promise.all([
          request("/api/admin/airtime-data-pricing"),
          request("/api/admin/airtime-data-pricing/markup-settings")
        ]);
        rows.innerHTML = (prices.prices || []).map(item => `
          <div class="directory-row">
            <div><strong>${escapeHtml(item.item_key)}</strong><div class="panel-sub">${escapeHtml(item.category)} · ${escapeHtml(item.status)} · version ${escapeHtml(item.version ?? "pending")}</div>
            <div class="panel-sub">${item.category === "airtime" ? "Airtime face value" : "Supplier cost"} ${naira(item.provider_cost_kobo)} · Customer ${naira(item.customer_price_kobo)}</div></div>
            ${item.status === "pending" ? `<button class="small-button" data-adp-approve="${escapeHtml(item.id)}" type="button">Approve</button>` : ""}
          </div>`).join("") || '<div class="empty-state">No price proposals yet.</div>';
        const saved = new Map((settings.settings || []).map(x => [x.category, x.markupPercent]));
        const category = root.querySelector("#adpMarkupCategory").value;
        root.querySelector("#adpMarkupPercent").value = saved.has(category) ? saved.get(category) : "";
      } catch (error) {
        rows.innerHTML = '<div class="empty-state">Central pricing is unavailable. No prices were changed.</div>';
        proposalFeedback.textContent = error.message;
      }
    };
    root.querySelector("#refreshAirtimeDataPricing").onclick = refresh;
    root.querySelector("#adpMarkupCategory").onchange = refresh;
    const proposalCategory = root.querySelector("#adpProposalCategory");
    const syncProposalFields = () => {
      const airtime = proposalCategory.value === "airtime";
      root.querySelector("#adpAirtimeFields").style.display = airtime ? "" : "none";
      root.querySelector("#adpOtherPriceFields").style.display = airtime ? "none" : "";
    };
    const updateAirtimeKey = () => {
      const network = root.querySelector("#adpAirtimeNetwork").value;
      const amount = root.querySelector("#adpAirtimeFaceValue").value;
      root.querySelector("#adpGeneratedAirtimeKey").textContent =
        "Generated item key: " + (amount ? "airtime:" + network + ":" + amount : "enter a whole-naira face value");
    };
    proposalCategory.onchange = syncProposalFields;
    root.querySelector("#adpAirtimeNetwork").onchange = updateAirtimeKey;
    root.querySelector("#adpAirtimeFaceValue").oninput = updateAirtimeKey;
    syncProposalFields();
    updateAirtimeKey();
    root.querySelector("#saveAirtimeDataMarkup").onclick = async () => {
      markupFeedback.textContent = "";
      try {
        const selected = root.querySelector("#adpMarkupCategory").value;
        const percent = Number(root.querySelector("#adpMarkupPercent").value);
        if (!Number.isFinite(percent) || percent < 0 || percent > 1000) throw new Error("Enter a markup from 0 to 1000 percent.");
        await request("/api/admin/airtime-data-pricing/markup-settings", {method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify({settings:[{category:selected,markupPercent:percent}]})});
        markupFeedback.textContent = "Saved. Applies to future proposals.";
        await refresh();
      } catch (error) { markupFeedback.textContent = error.message; }
    };
    root.querySelector("#submitAirtimeDataProposal").onclick = async () => {
      proposalFeedback.textContent = "";
      const category = root.querySelector("#adpProposalCategory").value;
      let itemKey;
      let pricingBase;
      if (category === "airtime") {
        const network = root.querySelector("#adpAirtimeNetwork").value;
        const rawAmount = root.querySelector("#adpAirtimeFaceValue").value;
        const amount = Number(rawAmount);
        if (!/^(100|101|102|103)$/.test(network) || !Number.isInteger(amount) || amount < 50 || amount > 5000) {
          proposalFeedback.textContent = "Choose a network and enter a whole-naira Airtime face value from ₦50 to ₦5,000.";
          return;
        }
        itemKey = "airtime:" + network + ":" + amount;
        pricingBase = amount;
      } else {
        itemKey = root.querySelector("#adpItemKey").value.trim();
        pricingBase = Number(root.querySelector("#adpSupplierCost").value);
        if (!itemKey || !Number.isFinite(pricingBase) || pricingBase <= 0) {
          proposalFeedback.textContent = "Enter an item key and supplier cost.";
          return;
        }
      }
      try {
        await request("/api/admin/airtime-data-pricing", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({category,itemKey,providerCostKobo:Math.round(pricingBase*100)})});
        proposalFeedback.textContent = "Proposal submitted for independent approval.";
        if (category === "airtime") root.querySelector("#adpAirtimeFaceValue").value = "";
        else {
          root.querySelector("#adpItemKey").value = "";
          root.querySelector("#adpSupplierCost").value = "";
        }
        await refresh();
      } catch (error) { proposalFeedback.textContent = error.message; }
    };
    rows.onclick = async event => {
      const button = event.target.closest("[data-adp-approve]");
      if (!button) return;
      button.disabled = true;
      try { await request("/api/admin/airtime-data-pricing/" + encodeURIComponent(button.dataset.adpApprove) + "/approve", {method:"POST"}); await refresh(); }
      catch (error) { proposalFeedback.textContent = error.message; button.disabled = false; }
    };
    await refresh();
  };
})();