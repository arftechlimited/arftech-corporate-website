(() => {
  "use strict";
  const config = window.ARFTECH_ADMIN_CONFIG || {};
  const apiBase = typeof config.apiBaseUrl === "string" ? config.apiBaseUrl.replace(/\/$/, "") : "";
  const auth = () => window.arftechAuth;
  const $ = (selector) => document.querySelector(selector);
  const state = { token: null, view: "overview", staffSearchTimer: null, organisationSearchTimer: null };
  const toast = (message) => {
    const node = $("#toast");
    node.textContent = message;
    node.classList.add("show");
    window.setTimeout(() => node.classList.remove("show"), 2800);
  };
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const formatDate = (value) => value ? new Intl.DateTimeFormat(undefined, {dateStyle:"medium"}).format(new Date(value)) : "—";
  const label = (value) => String(value || "").replaceAll("_", " ");
  const setConnected = (connected) => {
    $("#connection-state").classList.toggle("connected", connected);
    $("#connection-state").innerHTML = connected ? "<i></i> Authenticated session" : "<i></i> Not connected";
    $("#sign-in").classList.toggle("hidden", connected);
    $("#sign-out").classList.toggle("hidden", !connected);
    $("#setup-notice").classList.toggle("hidden", connected);
  };
  const showView = (name) => {
    state.view = name;
    ["overview","enquiries","projects","organisations","staff","audit"].forEach((view) => {
      $("#" + view + "-view").classList.toggle("hidden", view !== name);
      document.querySelector('[data-view="' + view + '"]').classList.toggle("active", view === name);
    });
    $("#page-title").textContent = ({overview:"Operations overview",enquiries:"Enquiry inbox",projects:"Project pipeline",organisations:"Organisation directory",staff:"Staff access management",audit:"Audit log"})[name];
    if (state.token) loadCurrentView();
  };
  const request = async (path, options = {}) => {
    if (!apiBase) throw new Error("The ARFTECH API address has not been configured.");
    if (!state.token) throw new Error("Please sign in with an authorised staff account.");
    const response = await fetch(apiBase + path, {
      ...options,
      headers: { "Content-Type":"application/json", "Authorization":"Bearer " + state.token, ...(options.headers || {}) }
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload?.error?.message || "The request could not be completed.");
    return payload.data;
  };
  const requireReady = () => {
    if (!apiBase || !config.identityProviderConfigured || !auth()) {
      toast("Secure API and identity provider setup is still required.");
      return false;
    }
    return true;
  };
  const loadOverview = async () => {
    const data = await request("/api/v1/admin/overview");
    $("#metric-enquiries").textContent = data.enquiries.total ?? 0;
    $("#metric-new").textContent = data.enquiries.new ?? 0;
    $("#metric-projects").textContent = data.projects.pipeline ?? 0;
    $("#metric-delivery").textContent = data.projects.in_delivery ?? 0;
  };
  const renderEnquiries = (rows) => {
    const body = $("#enquiry-rows");
    if (!rows.length) { body.innerHTML = '<tr><td colspan="6" class="empty-cell">No enquiries found for this filter.</td></tr>'; return; }
    const statuses = ["new","assigned","in_progress","resolved","closed","spam"];
    body.innerHTML = rows.map((row) => `<tr>
      <td><span class="contact-name">${escapeHtml(row.full_name)}</span><span class="subtext">${escapeHtml(row.email)}</span></td>
      <td><span class="subject">${escapeHtml(row.subject)}</span><span class="subtext">${escapeHtml(row.message).slice(0,105)}${String(row.message||"").length>105?"…":""}</span></td>
      <td>${escapeHtml(label(row.category))}</td><td>${escapeHtml(formatDate(row.created_at))}</td>
      <td><span class="status-pill ${escapeHtml(row.status)}">${escapeHtml(label(row.status))}</span></td>
      <td><div class="update-cell"><select class="status-select" data-status-for="${escapeHtml(row.id)}" aria-label="New status for enquiry">${statuses.map(s=>`<option value="${s}" ${s===row.status?"selected":""}>${escapeHtml(label(s))}</option>`).join("")}</select><button class="save-status" data-save-enquiry="${escapeHtml(row.id)}">Save</button></div></td>
    </tr>`).join("");
  };
  const loadEnquiries = async () => {
    const status = $("#enquiry-filter").value;
    const query = status ? "?status=" + encodeURIComponent(status) : "";
    const rows = await request("/api/v1/admin/enquiries" + query);
    renderEnquiries(rows);
    await loadOrganisationOptions();
  };
  const renderProjects = (rows) => {
    const body = $("#project-rows");
    if (!rows.length) { body.innerHTML = '<tr><td colspan="6" class="empty-cell">No projects found for this filter.</td></tr>'; return; }
    const statuses = ["received","reviewing","proposal_preparation","proposal_sent","approved","in_delivery","completed","declined","cancelled"];
    body.innerHTML = rows.map((row) => `<tr>
      <td><span class="contact-name">${escapeHtml(row.full_name)}</span><span class="subtext">${escapeHtml(row.email)}</span></td>
      <td><span class="subject">${escapeHtml(row.service_area)}</span><span class="subtext">${escapeHtml(row.project_summary).slice(0,95)}…</span></td>
      <td>${escapeHtml(row.estimated_budget_range || "Not provided")}</td><td>${escapeHtml(formatDate(row.target_start_date))}</td>
      <td><span class="status-pill ${escapeHtml(row.status)}">${escapeHtml(label(row.status))}</span></td>
      <td><div class="update-cell"><select class="status-select" data-project-status="${escapeHtml(row.id)}" aria-label="New project stage">${statuses.map(s=>`<option value="${s}" ${s===row.status?"selected":""}>${escapeHtml(label(s))}</option>`).join("")}</select><button class="save-status" data-save-project="${escapeHtml(row.id)}">Save</button><button class="save-status" data-project-activity="${escapeHtml(row.id)}">History</button></div></td>
    </tr>`).join("");
  };
  const loadProjects = async () => {
    const status = $("#project-filter").value;
    const query = status ? "?status=" + encodeURIComponent(status) : "";
    const rows = await request("/api/v1/admin/projects" + query);
    renderProjects(rows);
  };
  const loadOrganisationOptions = async () => {
    const rows = await request("/api/v1/admin/organisations?limit=100");
    const select = $("#enquiry-organisation-select");
    const current = select.value;
    select.innerHTML = '<option value="">Choose an organisation</option>' + rows.map(row => `<option value="${escapeHtml(row.id)}">${escapeHtml(row.name)}</option>`).join("");
    if (rows.some(row => row.id === current)) select.value = current;
  };
  const renderOrganisations = (rows) => {
    const body = $("#organisation-rows");
    if (!rows.length) { body.innerHTML = '<tr><td colspan="5" class="empty-cell">No organisations found.</td></tr>'; return; }
    body.innerHTML = rows.map(row => `<tr><td><span class="contact-name">${escapeHtml(row.name)}</span></td><td>${escapeHtml(label(row.organisation_type))}</td><td>${row.website ? `<a href="${escapeHtml(row.website)}" target="_blank" rel="noopener noreferrer">${escapeHtml(row.website)}</a>` : "—"}</td><td>${escapeHtml(row.enquiry_count ?? 0)}</td><td>${escapeHtml(formatDate(row.created_at))}</td></tr>`).join("");
  };
  const loadOrganisations = async () => {
    const search = $("#organisation-search").value.trim();
    const query = search ? "?search=" + encodeURIComponent(search) : "";
    const rows = await request("/api/v1/admin/organisations" + query);
    renderOrganisations(rows);
  };
  const renderStaff = (rows) => {
    const body = $("#staff-rows");
    if (!rows.length) { body.innerHTML = '<tr><td colspan="5" class="empty-cell">No staff accounts found.</td></tr>'; return; }
    body.innerHTML = rows.map(row => `<tr data-staff-row="${escapeHtml(row.id)}"><td><span class="contact-name">${escapeHtml(row.email)}</span><span class="subtext">ID: ${escapeHtml(row.id)}</span></td><td><select class="status-select" data-staff-role="${escapeHtml(row.id)}" aria-label="Staff role"><option value="viewer" ${row.role === "viewer" ? "selected" : ""}>Viewer</option><option value="staff" ${row.role === "staff" ? "selected" : ""}>Staff</option><option value="admin" ${row.role === "admin" ? "selected" : ""}>Admin</option></select></td><td><label class="staff-active"><input type="checkbox" data-staff-active="${escapeHtml(row.id)}" ${row.is_active ? "checked" : ""}> ${row.is_active ? "Active" : "Inactive"}</label></td><td>${escapeHtml(formatDate(row.created_at))}</td><td><button class="save-status" data-save-staff="${escapeHtml(row.id)}">Save changes</button></td></tr>`).join("");
  };
  const loadStaff = async () => {
    const search = $("#staff-search").value.trim();
    const query = search ? "?search=" + encodeURIComponent(search) : "";
    const rows = await request("/api/v1/admin/staff" + query);
    renderStaff(rows);
  };
  const loadAudit = async () => {
    const eventType = $("#audit-event-filter").value;
    const query = eventType ? "?eventType=" + encodeURIComponent(eventType) + "&limit=100" : "?limit=100";
    const rows = await request("/api/v1/admin/audit" + query);
    const body = $("#audit-rows");
    if (!rows.length) { body.innerHTML = '<tr><td colspan="5" class="empty-cell">No audit events recorded.</td></tr>'; return; }
    body.innerHTML = rows.map(row => `<tr><td><span class="contact-name">${escapeHtml(label(row.event_type))}</span></td><td>${escapeHtml(row.actor_email)}<span class="subtext">${escapeHtml(row.actor_role)}</span></td><td>${escapeHtml(row.resource_type)}<span class="subtext">${escapeHtml(row.resource_id || "—")}</span></td><td><code class="audit-metadata">${escapeHtml(JSON.stringify(row.metadata || {}))}</code></td><td>${escapeHtml(formatDate(row.created_at))}</td></tr>`).join("");
  };
  const loadActivity = async (id) => {
    const rows = await request("/api/v1/admin/projects/" + encodeURIComponent(id) + "/activity");
    $("#project-activity").innerHTML = rows.length ? rows.map(item => `<div class="activity-item"><strong>${escapeHtml(label(item.event_type))}</strong><span class="subtext">${escapeHtml(item.note || "No note")} · ${escapeHtml(formatDate(item.created_at))}</span></div>`).join("") : "No activity recorded yet.";
  };
  const loadCurrentView = async () => {
    try {
      if (state.view === "overview") await loadOverview();
      if (state.view === "enquiries") await loadEnquiries();
      if (state.view === "projects") await loadProjects();
      if (state.view === "organisations") await loadOrganisations();
      if (state.view === "staff") await loadStaff();
      if (state.view === "audit") await loadAudit();
    } catch (error) { toast(error.message); }
  };
  $("#sign-in").addEventListener("click", async () => {
    if (!requireReady()) return;
    try {
      await auth().signIn();
      const token = await auth().getAccessToken();
      if (!token) throw new Error("The identity provider did not return an access token.");
      state.token = token;
      setConnected(true);
      await loadCurrentView();
    } catch (error) { state.token = null; setConnected(false); toast(error.message || "Staff sign-in was not completed."); }
  });
  $("#sign-out").addEventListener("click", async () => {
    state.token = null;
    setConnected(false);
    try { await auth()?.signOut?.(); } catch { /* local dashboard session is already cleared */ }
    toast("You have signed out.");
  });
  document.querySelectorAll("[data-view]").forEach((link) => link.addEventListener("click", (event) => {
    event.preventDefault();
    showView(link.dataset.view);
  }));
  document.querySelectorAll('a[href="#enquiries"],a[href="#projects"],a[href="#organisations"],a[href="#staff"],a[href="#audit"]').forEach((link) => link.addEventListener("click", (event) => {
    event.preventDefault(); showView(link.getAttribute("href").slice(1));
  }));
  $("#refresh-overview").addEventListener("click", loadCurrentView);
  $("#refresh-enquiries").addEventListener("click", loadCurrentView);
  $("#refresh-projects").addEventListener("click", loadCurrentView);
  $("#refresh-organisations").addEventListener("click", loadCurrentView);
  $("#refresh-staff").addEventListener("click", loadCurrentView);
  $("#refresh-audit").addEventListener("click", loadCurrentView);
  $("#staff-search").addEventListener("input", () => {
    window.clearTimeout(state.staffSearchTimer);
    state.staffSearchTimer = window.setTimeout(() => { if (state.view === "staff") loadCurrentView(); }, 250);
  });
  $("#organisation-search").addEventListener("input", () => {
    window.clearTimeout(state.organisationSearchTimer);
    state.organisationSearchTimer = window.setTimeout(() => { if (state.view === "organisations") loadCurrentView(); }, 250);
  });
  $("#audit-event-filter").addEventListener("change", () => { if (state.view === "audit") loadCurrentView(); });
  $("#organisation-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = { name: String(form.get("name") || "").trim(), organisationType: String(form.get("organisationType") || "other"), website: String(form.get("website") || "").trim() || null };
    try {
      await request("/api/v1/admin/organisations", { method: "POST", body: JSON.stringify(payload) });
      event.currentTarget.reset();
      toast("Organisation created.");
      await loadOrganisations();
    } catch (error) { toast(error.message); }
  });
  $("#staff-rows").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-save-staff]");
    if (!button) return;
    const id = button.dataset.saveStaff;
    const role = document.querySelector('[data-staff-role="' + CSS.escape(id) + '"]').value;
    const isActive = document.querySelector('[data-staff-active="' + CSS.escape(id) + '"]').checked;
    try {
      await request("/api/v1/admin/staff/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ role, isActive }) });
      toast("Staff access updated and audited.");
      await loadStaff();
    } catch (error) { toast(error.message); }
  });
  $("#enquiry-filter").addEventListener("change", loadCurrentView);
  $("#project-filter").addEventListener("change", loadCurrentView);
  $("#enquiry-organisation-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const enquiryId = String(form.get("enquiryId") || "").trim();
    const organisationId = String(form.get("organisationId") || "");
    try {
      await request("/api/v1/admin/enquiries/" + encodeURIComponent(enquiryId) + "/organisation", { method: "PATCH", body: JSON.stringify({ organisationId }) });
      event.currentTarget.reset();
      toast("Enquiry linked to organisation.");
      await loadEnquiries();
    } catch (error) { toast(error.message); }
  });
  $("#enquiry-rows").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-save-enquiry]");
    if (!button) return;
    try {
      const id = button.dataset.saveEnquiry;
      const status = document.querySelector('[data-status-for="' + CSS.escape(id) + '"]').value;
      await request("/api/v1/admin/enquiries/" + encodeURIComponent(id) + "/status", {method:"PATCH",body:JSON.stringify({status})});
      toast("Enquiry status updated."); await loadEnquiries();
    } catch (error) { toast(error.message); }
  });
  $("#project-create-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = { enquiryId: String(form.get("enquiryId") || "").trim(), serviceArea: String(form.get("serviceArea") || "").trim(), projectSummary: String(form.get("projectSummary") || "").trim(), estimatedBudgetRange: String(form.get("estimatedBudgetRange") || "").trim() || null, targetStartDate: String(form.get("targetStartDate") || "").trim() || null };
    try {
      await request("/api/v1/admin/projects", { method: "POST", body: JSON.stringify(payload) });
      event.currentTarget.reset();
      toast("Project created from enquiry.");
      await loadProjects();
    } catch (error) { toast(error.message); }
  });
  $("#project-rows").addEventListener("click", async (event) => {
    const history = event.target.closest("[data-project-activity]");
    const save = event.target.closest("[data-save-project]");
    try {
      if (history) { await loadActivity(history.dataset.projectActivity); return; }
      if (save) {
        const id = save.dataset.saveProject;
        const status = document.querySelector('[data-project-status="' + CSS.escape(id) + '"]').value;
        await request("/api/v1/admin/projects/" + encodeURIComponent(id) + "/status", {method:"PATCH",body:JSON.stringify({status})});
        toast("Project stage updated."); await loadProjects();
      }
    } catch (error) { toast(error.message); }
  });
  if (apiBase && config.identityProviderConfigured && auth()) {
    $("#setup-notice").classList.remove("hidden");
    $("#setup-notice strong").textContent = "Staff access is ready to initialise";
    $("#setup-notice p").textContent = "Sign in with your approved ARFTECH staff account to load operational information.";
  }
  setConnected(false);
  showView("overview");
})();