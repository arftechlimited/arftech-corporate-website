(() => {
  const categories = [
    ["airtime", "Airtime"],
    ["data", "Regular Data"],
    ["sme_data", "SME Data"],
    ["other_services", "Other digital services"]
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
        <label>Category markup (%)<select id="adpMarkupCategory"><option value="airtime">Airtime</option><option value="data">Regular Data</option><option value="sme_data">SME Data</option><option value="other_services">Other digital services</option></select></label>
        <label>Markup percentage<input id="adpMarkupPercent" type="number" min="0" max="1000" step="0.01" placeholder="e.g. 5"></label>
        <div class="form-actions"><button class="primary-button" id="saveAirtimeDataMarkup" type="button">Save category markup</button><span id="adpMarkupFeedback" class="form-feedback" role="status"></span></div>
      </div>
      <div class="admin-form" style="margin-bottom:18px">
        <label>Price category<select id="adpProposalCategory"><option value="airtime">Airtime</option><option value="data">Regular Data</option><option value="sme_data">SME Data</option><option value="other_services">Other digital services</option></select></label>
        <label>Canonical item key<input id="adpItemKey" maxlength="160" placeholder="e.g. sme-data:mtn:bundle-code" required></label>
        <label>Supplier cost (NGN)<input id="adpSupplierCost" type="number" min="0.01" max="1000000" step="0.01" required></label>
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
            <div class="panel-sub">Supplier ${naira(item.provider_cost_kobo)} · Customer ${naira(item.customer_price_kobo)}</div></div>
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
    root.querySelector("#saveAirtimeDataMarkup").onclick = async () => {
      markupFeedback.textContent = "";
      try {
        const settings = categories.map(([category]) => ({category, markupPercent: Number(root.querySelector("#adpMarkupPercent").value)}));
        const selected = root.querySelector("#adpMarkupCategory").value;
        const current = await request("/api/admin/airtime-data-pricing/markup-settings");
        const map = new Map((current.settings || []).map(x => [x.category, x.markupPercent]));
        map.set(selected, Number(root.querySelector("#adpMarkupPercent").value));
        const payload = categories.map(([category]) => ({category, markupPercent: map.get(category) ?? (category === selected ? Number(root.querySelector("#adpMarkupPercent").value) : 0)}));
        await request("/api/admin/airtime-data-pricing/markup-settings", {method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify({settings:payload})});
        markupFeedback.textContent = "Saved. Applies to future proposals.";
        await refresh();
      } catch (error) { markupFeedback.textContent = error.message; }
    };
    root.querySelector("#submitAirtimeDataProposal").onclick = async () => {
      proposalFeedback.textContent = "";
      const category = root.querySelector("#adpProposalCategory").value;
      const itemKey = root.querySelector("#adpItemKey").value.trim();
      const cost = Number(root.querySelector("#adpSupplierCost").value);
      if (!itemKey || !Number.isFinite(cost) || cost <= 0) { proposalFeedback.textContent = "Enter an item key and supplier cost."; return; }
      try {
        await request("/api/admin/airtime-data-pricing", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({category,itemKey,providerCostKobo:Math.round(cost*100)})});
        proposalFeedback.textContent = "Proposal submitted for independent approval.";
        root.querySelector("#adpItemKey").value = "";
        root.querySelector("#adpSupplierCost").value = "";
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