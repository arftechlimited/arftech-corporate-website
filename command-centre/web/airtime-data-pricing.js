(() => {
  const categories = [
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
      <div class="panel-sub" style="margin:14px 0 8px">Network and bundle overrides take priority over category markup for future proposals. Individual bundle keys must use the canonical key format.</div>
      <div class="admin-form" style="margin-bottom:18px">
        <label>Override category<select id="adpOverrideCategory"><option value="data">Regular Data</option><option value="sme_data">SME Data</option></select></label>
        <label>Override scope<select id="adpOverrideScope"><option value="network">Network</option><option value="item">Individual bundle</option></select></label>
        <label id="adpOverrideNetworkWrap">Network<select id="adpOverrideNetwork"><option value="mtn-data">MTN</option><option value="airtel-data">Airtel</option><option value="glo-data">Glo</option><option value="etisalat-data">9mobile</option></select></label>
        <label id="adpOverrideItemWrap" hidden>Canonical bundle key<input id="adpOverrideItemKey" maxlength="160" placeholder="data:mtn-data:bundle-code"></label>
        <label>Override markup (%)<input id="adpOverridePercent" type="number" min="0" max="1000" step="0.01" placeholder="e.g. 7.5"></label>
        <div class="form-actions"><button class="primary-button" id="saveAirtimeDataOverride" type="button">Save markup override</button><span id="adpOverrideFeedback" class="form-feedback" role="status"></span></div>
      </div>
      <div id="airtimeDataOverrideRows" class="directory-wrap"><div class="empty-state">Loading markup overrides…</div></div>
      <div class="admin-form" style="margin-bottom:18px">
        <label>Data price category<select id="adpProposalCategory"><option value="data">Regular Data</option><option value="sme_data">SME Data</option></select></label>
        <label>Canonical item key<input id="adpItemKey" maxlength="160" placeholder="e.g. sme-data:mtn:bundle-code" required></label>
        <label>Supplier cost (NGN)<input id="adpSupplierCost" type="number" min="0.01" max="1000000" step="0.01" required></label>
        <div class="form-actions"><button class="primary-button" id="submitAirtimeDataProposal" type="button">Submit data price proposal</button><span id="adpProposalFeedback" class="form-feedback" role="status"></span></div>
      </div>
      <div class="panel-sub" style="margin:14px 0 8px"><strong>Price status guide:</strong> Pending = proposal only; not an active customer price. Approved = independently approved version eligible for the central approved-price feed, subject to provider and service readiness. Superseded = historical version replaced by a newer approval. Saving a markup or proposal alone never publishes a customer price.</div>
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
    const overrideFeedback = root.querySelector("#adpOverrideFeedback");
    const overrideRows = root.querySelector("#airtimeDataOverrideRows");
    const refresh = async () => {
      rows.innerHTML = '<div class="empty-state">Loading price versions…</div>';
      try {
        const [prices, settings, overrides] = await Promise.all([
          request("/api/admin/airtime-data-pricing"),
          request("/api/admin/airtime-data-pricing/markup-settings"),
          request("/api/admin/airtime-data-pricing/markup-overrides")
        ]);
        rows.innerHTML = (prices.prices || []).map(item => `
          <div class="directory-row">
            <div><strong>${escapeHtml(item.item_key)}</strong><div class="panel-sub">${escapeHtml(item.category)} · ${escapeHtml(item.status === "pending" ? "PROPOSAL ONLY — NOT ACTIVE" : item.status === "approved" ? "APPROVED PRICE VERSION" : String(item.status || "unknown").toUpperCase())} · version ${escapeHtml(item.version ?? "pending")}</div>
            <div class="panel-sub">Supplier ${naira(item.provider_cost_kobo)} · Proposed / approved customer price ${naira(item.customer_price_kobo)}</div>
            <div class="panel-sub">Proposed by ${escapeHtml(item.created_by || "not recorded")}${item.created_at ? " · " + escapeHtml(new Date(item.created_at).toISOString()) : ""}</div>
            ${item.approved_by ? `<div class="panel-sub">Approved by ${escapeHtml(item.approved_by)}${item.approved_at ? " · " + escapeHtml(new Date(item.approved_at).toISOString()) : ""}</div>` : item.status === "pending" ? '<div class="panel-sub">Independent approval not yet recorded.</div>' : ""}</div>
            ${item.status === "pending" ? `<button class="small-button" data-adp-approve="${escapeHtml(item.id)}" type="button">Approve</button>` : ""}
          </div>`).join("") || '<div class="empty-state">No price proposals yet.</div>';
        overrideRows.innerHTML = (overrides.overrides || []).map(item => "<div class=\"directory-row\"><div><strong>" + escapeHtml(item.category) + " · " + escapeHtml(item.scopeType) + "</strong><div class=\"panel-sub\">" + escapeHtml(item.scopeKey) + " · " + escapeHtml(item.markupPercent) + "% markup</div></div><button class=\"small-button\" data-adp-delete-override=\"1\" data-category=\"" + escapeHtml(item.category) + "\" data-scope=\"" + escapeHtml(item.scopeType) + "\" data-key=\"" + escapeHtml(item.scopeKey) + "\" type=\"button\">Remove</button></div>").join("") || '<div class="empty-state">No network or bundle overrides configured.</div>';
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
    const overrideNetworks = {data:[["mtn-data","MTN"],["airtel-data","Airtel"],["glo-data","Glo"],["etisalat-data","9mobile"]],sme_data:[["mtn","MTN"],["airtel","Airtel"],["glo","Glo"],["9mobile","9mobile"]]};
    root.querySelector("#adpOverrideCategory").onchange = () => { const category=root.querySelector("#adpOverrideCategory").value; root.querySelector("#adpOverrideNetwork").innerHTML=overrideNetworks[category].map(([value,label])=>"<option value=\"" + value + "\">" + label + "</option>").join(""); root.querySelector("#adpOverrideItemKey").placeholder=category==="data"?"data:mtn-data:bundle-code":"sme-data:mtn:bundle-code"; };
    root.querySelector("#adpOverrideScope").onchange = () => { const item=root.querySelector("#adpOverrideScope").value==="item"; root.querySelector("#adpOverrideNetworkWrap").hidden=item; root.querySelector("#adpOverrideItemWrap").hidden=!item; };
    root.querySelector("#saveAirtimeDataOverride").onclick = async () => {
      overrideFeedback.textContent="";
      const category=root.querySelector("#adpOverrideCategory").value;
      const scopeType=root.querySelector("#adpOverrideScope").value;
      const scopeKey=scopeType==="network"?root.querySelector("#adpOverrideNetwork").value:root.querySelector("#adpOverrideItemKey").value.trim();
      const markupInput=root.querySelector("#adpOverridePercent").value.trim();
      const markupPercent=Number(markupInput);
      const validNetwork=category==="data"?["mtn-data","airtel-data","glo-data","etisalat-data"].includes(scopeKey):["mtn","airtel","glo","9mobile"].includes(scopeKey);
      const validItem=category==="data"?/^data:(mtn-data|airtel-data|glo-data|etisalat-data):[a-z0-9][a-z0-9._-]{0,79}$/.test(scopeKey):/^sme-data:(mtn|airtel|glo|9mobile):[a-z0-9][a-z0-9._-]{0,79}$/.test(scopeKey);
      const validScope=scopeType==="network"?validNetwork:validItem;
      if(!scopeKey||!validScope||markupInput===""||!Number.isFinite(markupPercent)||markupPercent<0||markupPercent>1000){overrideFeedback.textContent=scopeType==="network"?"Choose a valid network for the selected category.":"Enter a canonical bundle key for the selected category and network.";return;}
      try { await request("/api/admin/airtime-data-pricing/markup-overrides",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({category,scopeType,scopeKey,markupPercent})}); overrideFeedback.textContent="Override saved for future proposals."; root.querySelector("#adpOverrideItemKey").value=""; root.querySelector("#adpOverridePercent").value=""; await refresh(); }
      catch(error){overrideFeedback.textContent=error.message;}
    };
    overrideRows.onclick = async event => { const button=event.target.closest("[data-adp-delete-override]"); if(!button)return; if(!window.confirm("Remove this markup override? Future proposals will use the next applicable pricing level. Approved historical prices will not change."))return; button.disabled=true; const query=new URLSearchParams({category:button.dataset.category,scopeType:button.dataset.scope,scopeKey:button.dataset.key}); try { await request("/api/admin/airtime-data-pricing/markup-overrides?"+query.toString(),{method:"DELETE"}); await refresh(); } catch(error){overrideFeedback.textContent=error.message;button.disabled=false;} };
    root.querySelector("#saveAirtimeDataMarkup").onclick = async () => {
      markupFeedback.textContent = "";
      try {
        const selected = root.querySelector("#adpMarkupCategory").value;
        const markupInput = root.querySelector("#adpMarkupPercent").value.trim();
        const percent = Number(markupInput);
        if (markupInput === "" || !Number.isFinite(percent) || percent < 0 || percent > 1000) throw new Error("Enter a markup from 0 to 1000 percent.");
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