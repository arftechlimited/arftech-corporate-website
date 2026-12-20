(() => {
  const categories = [
    ["data", "Regular Data"],
    ["sme_data", "SME Data"],
  ];
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const naira = kobo => "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", {minimumFractionDigits:2,maximumFractionDigits:2});
  const csrfToken = () => {
    const cookie = document.cookie.split(";").map(value => value.trim()).find(value => value.startsWith("__Host-arftech_csrf="));
    return cookie ? decodeURIComponent(cookie.slice(cookie.indexOf("=") + 1)) : "";
  };
  const request = async (path, options={}) => {
    const method = (options.method || "GET").toUpperCase();
    const headers = {"Accept":"application/json",...(options.headers||{})};
    if (!["GET","HEAD","OPTIONS"].includes(method)) {
      const token = csrfToken();
      if (!token) throw new Error("Secure session token missing. Sign in again.");
      headers["X-CSRF-Token"] = token;
    }
    const response = await fetch(path, {credentials:"same-origin", cache:"no-store", ...options, headers});
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Pricing request could not be completed.");
    return body;
  };
  window.airtimeDataPricingPanel = () => `
    <section class="panel" id="airtimeDataPricingPanel">
      <div class="admin-toolbar"><div><div class="eyebrow">AIRTIME · DATA</div><h3>Digital services pricing</h3><p class="panel-sub">Airtime is permanently fixed at 0% markup. Its approved customer price equals the selected face value.</p></div><button class="small-button" id="refreshAirtimeDataPricing" type="button">Refresh</button></div>
      <div class="admin-form" style="margin-bottom:18px">
        <label>Airtime network<select id="adpAirtimeNetwork"><option value="101">MTN</option><option value="100">Airtel</option><option value="102">Glo</option><option value="103">9mobile</option></select></label>
        <label>Airtime face value (NGN)<input id="adpAirtimeFaceValue" type="number" min="50" max="5000" step="1" placeholder="e.g. 500"></label>
        <div class="form-actions"><button class="primary-button" id="submitAirtimeFaceValue" type="button">Save Airtime price</button><span id="adpAirtimeFeedback" class="form-feedback" role="status"></span></div>
      </div>
      <div class="panel-sub" style="margin-bottom:18px">Airtime price approval is automatic. This does not activate a network supplier or bypass provider-readiness checks. Unverified networks remain unavailable for customer purchases.</div>
      <div class="admin-form" style="margin-bottom:18px">
        <label>Data category markup (%)<select id="adpMarkupCategory"><option value="data">Regular Data</option><option value="sme_data">SME Data</option></select></label>
        <label>Markup percentage<input id="adpMarkupPercent" type="number" min="0" max="1000" step="0.01" placeholder="e.g. 5"></label>
        <div class="form-actions"><button class="primary-button" id="saveAirtimeDataMarkup" type="button">Save data markup</button><span id="adpMarkupFeedback" class="form-feedback" role="status"></span></div>
      </div>
      <div class="admin-form" style="margin-bottom:18px">
        <label>Data price category<select id="adpProposalCategory"><option value="data">Regular Data</option><option value="sme_data">SME Data</option></select></label>
        <label>Canonical item key<input id="adpItemKey" maxlength="160" placeholder="e.g. sme-data:mtn:bundle-code" required></label>
        <label>Supplier cost (NGN)<input id="adpSupplierCost" type="number" min="0.01" max="1000000" step="0.01" required></label>
        <div class="form-actions"><button class="primary-button" id="submitAirtimeDataProposal" type="button">Submit data price proposal</button><span id="adpProposalFeedback" class="form-feedback" role="status"></span></div>
      </div>
      <div class="admin-form" style="margin-bottom:18px">
        <div><strong>SME Data supplier catalogue sync</strong><p class="panel-sub">Fetch the authenticated Arewa Smart SME Data catalogue and create pending ARFTECH price proposals. This does not approve prices or enable customer purchases.</p></div>
        <div class="form-actions"><button class="primary-button" id="syncSmeDataProposals" type="button">Sync SME Data pricing proposals</button><span id="smeDataSyncFeedback" class="form-feedback" role="status" aria-live="polite"></span></div>
      </div>
      <div id="airtimeDataPriceRows" class="directory-wrap"><div class="empty-state">Loading price versions…</div></div>
      <p class="panel-sub">Data and SME Data continue to require independent approval. Supplier costs stay internal. No supplier purchases or customer wallet deductions are triggered here.</p>
    </section>`;
  window.loadAirtimeDataPricing = async () => {
    const root = document.getElementById("airtimeDataPricingPanel");
    if (!root) return;
    const rows = root.querySelector("#airtimeDataPriceRows");
    const markupFeedback = root.querySelector("#adpMarkupFeedback");
    const proposalFeedback = root.querySelector("#adpProposalFeedback");
    const airtimeFeedback = root.querySelector("#adpAirtimeFeedback");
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
    const syncButton = root.querySelector("#syncSmeDataProposals");
    const syncFeedback = root.querySelector("#smeDataSyncFeedback");
    syncButton.onclick = async () => {
      if (syncButton.disabled) return;
      if (!window.confirm("Run the one-time SMEAPI catalogue sync? It creates pending pricing proposals only. No purchases, wallet debits, or automatic approvals will occur.")) return;
      syncButton.disabled = true;
      syncFeedback.textContent = "Syncing authenticated Arewa Smart SME catalogue…";
      try {
        const result = await request("/api/admin/airtime-data-pricing/sme-data-proposals/sync", {method:"POST"});
        syncFeedback.textContent = "Completed · " + result.received + " plans received · " + result.proposals_created + " pending proposals created · " + result.unchanged + " unchanged. Prices remain unapproved.";
        syncButton.textContent = "Catalogue sync completed";
        await refresh();
      } catch (error) {
        syncFeedback.textContent = error.message + " Do not retry if the result is unknown; check pricing records first.";
        syncButton.disabled = true;
      }
    };
    root.querySelector("#refreshAirtimeDataPricing").onclick = refresh;
    root.querySelector("#adpMarkupCategory").onchange = refresh;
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
    root.querySelector("#submitAirtimeFaceValue").onclick = async () => {
      airtimeFeedback.textContent = "";
      const network = root.querySelector("#adpAirtimeNetwork").value;
      const faceValue = Number(root.querySelector("#adpAirtimeFaceValue").value);
      if (!Number.isInteger(faceValue) || faceValue < 50 || faceValue > 5000) { airtimeFeedback.textContent = "Enter a whole-number face value from ₦50 to ₦5,000."; return; }
      const itemKey = "airtime:" + network + ":" + faceValue;
      try {
        const result = await request("/api/admin/airtime-data-pricing", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({category:"airtime",itemKey,providerCostKobo:faceValue*100,customerPriceKobo:faceValue*100})});
        airtimeFeedback.textContent = "Automatically approved at 0% markup · version " + result.version + ".";
        root.querySelector("#adpAirtimeFaceValue").value = "";
        await refresh();
      } catch (error) { airtimeFeedback.textContent = error.message; }
    };
    root.querySelector("#submitAirtimeDataProposal").onclick = async () => {
      proposalFeedback.textContent = "";
      const category = root.querySelector("#adpProposalCategory").value;
      const itemKey = root.querySelector("#adpItemKey").value.trim();
      const cost = Number(root.querySelector("#adpSupplierCost").value);
      if (!itemKey || !Number.isFinite(cost) || cost <= 0) { proposalFeedback.textContent = "Enter an item key and supplier cost."; return; }
      try {
        await request("/api/admin/airtime-data-pricing", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({category,itemKey,providerCostKobo:Math.round(cost*100)})});
        proposalFeedback.textContent = "Data proposal submitted for independent approval.";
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