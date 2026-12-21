(function () {
  const categoryOptions = [
    ['local','Local / same state'],
    ['neighbouring','Neighbouring state'],
    ['other','Other / non-neighbour'],
    ['far_distance','Far-distance'],
    ['unconfigured','Unconfigured — hold checkout'],
  ];
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[char]);
  const naira = kobo => (Number(kobo || 0) / 100).toFixed(2);
  const profileNames = { FCT:'Abuja / FCT dispatch centre', KANO:'Kano dispatch centre', LAGOS:'Lagos dispatch centre' };
  const panelMarkup = () => `
    <section class="panel national-delivery-panel" id="nationalDeliveryPricingPanel">
      <div class="panel-heading">
        <div><h2>National delivery pricing engine</h2>
        <p>Manage dispatch-centre fees, destination-state categories and the audit trail. Unconfigured routes are held before payment.</p></div>
      </div>
      <div id="nationalDeliveryProfiles"><p>Loading national pricing profiles…</p></div>
      <div class="national-delivery-audit"><h3>Pricing change audit</h3><div id="nationalDeliveryAudit"><p>Loading audit history…</p></div></div>
    </section>`;
  function auditSummary(value) {
    if (!value || value === 'null') return '—';
    if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return value.slice(0,120); } }
    if (value.local_fee_kobo != null) return 'Local ₦' + naira(value.local_fee_kobo) + ' · Neighbour ₦' + naira(value.neighbouring_fee_kobo) + ' · Other ₦' + naira(value.other_fee_kobo) + ' · Far ₦' + naira(value.far_distance_fee_kobo);
    if (value.category) return String(value.category);
    if (value.amount_kobo != null) return '₦' + naira(value.amount_kobo) + (value.is_active === false ? ' · inactive' : '');
    return JSON.stringify(value).slice(0,160);
  }
  function render(data) {
    const host = document.getElementById('nationalDeliveryProfiles');
    const auditHost = document.getElementById('nationalDeliveryAudit');
    if (!host || !auditHost) return;
    const profiles = Array.isArray(data.profiles) ? data.profiles : [];
    const classifications = Array.isArray(data.classifications) ? data.classifications : [];
    host.innerHTML = profiles.map(profile => {
      const dispatchState = String(profile.dispatch_state || '').toUpperCase();
      const states = classifications.filter(item => String(item.dispatch_state).toUpperCase() === dispatchState);
      const selects = states.map(item => `
        <tr><td>${escapeHtml(item.destination_state)}</td><td>
          <select data-destination-state="${escapeHtml(item.destination_state)}" aria-label="Delivery category for ${escapeHtml(item.destination_state)}">
            ${categoryOptions.map(([value,label]) => `<option value="${value}" ${item.category===value?'selected':''}>${label}</option>`).join('')}
          </select>
        </td></tr>`).join('');
      return `
        <details class="national-delivery-centre" open>
          <summary>${escapeHtml(profileNames[dispatchState] || dispatchState)}</summary>
          <form data-national-profile-form data-dispatch-state="${escapeHtml(dispatchState)}" class="national-delivery-profile-form">
            <div class="national-delivery-fees">
              <label>Local fee (₦)<input name="localFeeNaira" inputmode="decimal" required value="${naira(profile.local_fee_kobo)}"></label>
              <label>Neighbouring-state fee (₦)<input name="neighbouringFeeNaira" inputmode="decimal" required value="${naira(profile.neighbouring_fee_kobo)}"></label>
              <label>Other-state fee (₦)<input name="otherFeeNaira" inputmode="decimal" required value="${naira(profile.other_fee_kobo)}"></label>
              <label>Far-distance fee (₦)<input name="farDistanceFeeNaira" inputmode="decimal" required value="${naira(profile.far_distance_fee_kobo)}"></label>
            </div>
            <label class="national-delivery-reason">Reason for price change<input name="reason" maxlength="500" required placeholder="Explain why these delivery prices are changing"></label>
            <button type="submit" class="primary-button">Save ${escapeHtml(dispatchState)} pricing</button>
          </form>
          <form data-national-classifications-form data-dispatch-state="${escapeHtml(dispatchState)}" class="national-delivery-classifications-form">
            <h4>Destination-state classifications</h4>
            <p>Assign every destination to Local, Neighbouring, Other or Far-distance. Leave a state Unconfigured to hold checkout until it is reviewed.</p>
            <div class="national-delivery-table-wrap"><table class="national-delivery-table">
              <thead><tr><th>Destination state</th><th>Pricing category</th></tr></thead>
              <tbody>${selects}</tbody>
            </table></div>
            <label class="national-delivery-reason">Reason for category changes<input name="reason" maxlength="500" required placeholder="Explain why these route categories are changing"></label>
            <button type="submit" class="secondary-button">Save ${escapeHtml(dispatchState)} destination categories</button>
          </form>
        </details>`;
    }).join('') || '<p>No national delivery profiles are configured.</p>';
    const audit = Array.isArray(data.audit) ? data.audit : [];
    auditHost.innerHTML = audit.length ? `
      <div class="national-delivery-table-wrap"><table class="national-delivery-table">
        <thead><tr><th>Date</th><th>Change</th><th>Dispatch</th><th>Destination</th><th>Before</th><th>After</th><th>Reason</th><th>Administrator</th></tr></thead>
        <tbody>${audit.map(item => `<tr>
          <td>${escapeHtml(item.created_at ? new Date(item.created_at).toLocaleString('en-NG') : '')}</td>
          <td>${escapeHtml(item.entity_type)}</td>
          <td>${escapeHtml(item.dispatch_state)}</td>
          <td>${escapeHtml(item.destination_state || 'All destinations')}</td>
          <td>${escapeHtml(auditSummary(item.before_value))}</td>
          <td>${escapeHtml(auditSummary(item.after_value))}</td>
          <td>${escapeHtml(item.reason)}</td>
          <td>${escapeHtml(item.actor)}</td>
        </tr>`).join('')}</tbody>
      </table></div>` : '<p>No pricing changes have been recorded yet.</p>';
  }
  async function loadNationalDeliveryPricing() {
    const view = document.getElementById('viewContent');
    if (!view || !view.querySelector('#deliveryRateManager')) return;
    let panel = document.getElementById('nationalDeliveryPricingPanel');
    if (!panel) {
      const anchor = view.querySelector('#deliveryRateManager');
      if (anchor) anchor.insertAdjacentHTML('afterend', panelMarkup());
      else view.insertAdjacentHTML('afterbegin', panelMarkup());
      panel = document.getElementById('nationalDeliveryPricingPanel');
    }
    try {
      const data = await api('/api/store-fulfilment/national-pricing');
      render(data || {});
    } catch (error) {
      const host = document.getElementById('nationalDeliveryProfiles');
      if (host) host.innerHTML = '<p class="error-text">' + escapeHtml(error.message || 'Unable to load national delivery pricing.') + '</p>';
    }
  }
  document.addEventListener('submit', async event => {
    const profileForm = event.target.closest('[data-national-profile-form]');
    if (profileForm) {
      event.preventDefault();
      const dispatchState = profileForm.dataset.dispatchState;
      const values = Object.fromEntries(new FormData(profileForm));
      const button = profileForm.querySelector('button[type="submit"]');
      if (button) { button.disabled = true; button.textContent = 'Saving…'; }
      try {
        await api('/api/store-fulfilment/national-pricing/profiles/' + encodeURIComponent(dispatchState), {
          method: 'PATCH', body: JSON.stringify(values),
        });
        await loadNationalDeliveryPricing();
      } catch (error) {
        if (button) { button.disabled = false; button.textContent = 'Save ' + dispatchState + ' pricing'; }
        const status = document.getElementById('nationalDeliveryProfiles');
        if (status) status.insertAdjacentHTML('afterbegin', '<p class="error-text">' + escapeHtml(error.message) + '</p>');
      }
      return;
    }
    const classificationForm = event.target.closest('[data-national-classifications-form]');
    if (classificationForm) {
      event.preventDefault();
      const dispatchState = classificationForm.dataset.dispatchState;
      const assignments = [...classificationForm.querySelectorAll('[data-destination-state]')].map(select => ({
        destinationState: select.dataset.destinationState, category: select.value,
      }));
      const reason = String(new FormData(classificationForm).get('reason') || '').trim();
      const button = classificationForm.querySelector('button[type="submit"]');
      if (button) { button.disabled = true; button.textContent = 'Saving…'; }
      try {
        await api('/api/store-fulfilment/national-pricing/classifications/' + encodeURIComponent(dispatchState), {
          method: 'PUT', body: JSON.stringify({ assignments, reason }),
        });
        await loadNationalDeliveryPricing();
      } catch (error) {
        if (button) { button.disabled = false; button.textContent = 'Save ' + dispatchState + ' destination categories'; }
        const status = document.getElementById('nationalDeliveryProfiles');
        if (status) status.insertAdjacentHTML('afterbegin', '<p class="error-text">' + escapeHtml(error.message) + '</p>');
      }
    }
  });
  window.loadNationalDeliveryPricing = loadNationalDeliveryPricing;
})();