const divisions=[
["01","Software Engineering & Digital Platforms","Web and mobile applications, custom software, APIs and digital product engineering."],
["02","Artificial Intelligence & Automation","AI-enabled applications, assistants, workflow automation and intelligent information tools."],
["03","Cloud & Enterprise Technology","SaaS, PaaS, cloud applications, hosting, integrations and enterprise workflows."],
["04","ICT Infrastructure & Technology Supply","ICT sourcing, procurement, installation, configuration and technical support."],
["05","Digital Commerce & Business Solutions","E-commerce, marketplaces, booking platforms and digital business tools."],
["06","Technology Consulting & Project Delivery","Technology strategy, transformation advisory, project management and implementation."],
["07","Digital Mobility, Logistics & Connected Services","Logistics, transportation, mobility, travel and hospitality technology."],
["08","Technology Hubs & Digital Enablement","Technology and business hubs, digital enablement, retail, education and healthcare solutions."]
];
const pages={
 overview:["Executive overview","A consolidated view of delivery, people and business operations."],
 "action-centre":["Action centre","Your authorised queue of approvals, customer enquiries, follow-ups and tasks."],
 "promotional-posts":["Promotional Posts","Create, preview and manage homepage announcements and campaigns."],
 divisions:["Division workspaces","Eight operating divisions aligned to ARFTECH's approved business architecture."],
 projects:["Projects","Project portfolio, ownership, milestones and delivery health."],
 tasks:["Tasks","Work allocation, priorities, blockers and completion tracking."],
 catalogue:["Product catalogue","Manage product listings, media links and review submissions."],
 crm:["CRM & enquiries","Enquiry pipeline, prospective clients and relationship follow-up."],
 "customer-addresses":["Customer Saved Addresses","Read-only view of current guest and registered Unique Store delivery addresses."],
 partnerships:["Partnerships","Partner directory, opportunities and proposal management."],
 contracts:["Contracts & delivery","Contract obligations, renewal windows and delivery milestones."],
 finance:["Finance & procurement","Budgets, suppliers, requisitions, expenses and financial controls."],
 people:["People & HR","Staff records, leave, attendance and internal communications."],
 approvals:["Approvals","Controlled review and decision workflows."],
 reports:["Reports","Management reporting and operational performance."],
 security:["Security audit centre","Review organisation-scoped administrative and security activity."],
 readiness:["Production readiness","Leadership view of identity, database and communications activation requirements."],
 "store-fulfilment":["Store fulfilment","Review customer orders and issue delivery quotations for acceptance."],
 "identity-printing-prices":["NIN & BVN Printing Prices","Staff proposals and independent Admin approval for NIN and BVN slip printing."],
 "digital-pricing":["Digital Services Price List","Published category markup and calculated service prices; provider verification and activation remain separate."],
 "digital-activation":["Digital Services Activation","Submit eligible airtime and data services for Admin activation approval."],
 "arewa-readiness":["Arewa provider readiness","Read-only provider checks for authentication, pricing and network catalogues."]
};
const $=s=>document.querySelector(s);
let executiveOverviewData = null;
let executiveReportExportData = null;
let editingCatalogueProductId = null;
let digitalServiceCategories = [];
const inviteToken=new URLSearchParams(location.hash.slice(1)).get("invite");
if(inviteToken){
 history.replaceState(null,"",location.pathname+location.search);
 const shell=document.querySelector(".app-shell");if(shell)shell.classList.add("invitation-shell-hidden");
 const panel=document.createElement("main");panel.className="invitation-landing";
 panel.innerHTML='<section class="invitation-card"><div class="invitation-eyebrow">ARFTECH LIMITED · SECURE ONBOARDING</div><h1>Accept your invitation</h1><p>Continue to the configured identity provider. Your account will be activated only if the provider confirms the email address invited by ARFTECH.</p><button id="acceptInvite" class="primary-button">Continue with secure sign-in</button><p id="inviteStatus" role="status" class="invitation-status"></p></section>';
 document.body.append(panel);
 document.querySelector("#acceptInvite").addEventListener("click",async()=>{
  const button=document.querySelector("#acceptInvite"),status=document.querySelector("#inviteStatus");button.disabled=true;status.textContent="Connecting to identity provider…";
  try{const response=await fetch("/auth/oidc/invitation-login",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},credentials:"same-origin",cache:"no-store",body:JSON.stringify({invitationToken:inviteToken})});const data=await response.json().catch(()=>({}));if(!response.ok||typeof data.authorizationUrl!=="string")throw new Error(data.error||"Invitation sign-in is unavailable.");location.assign(data.authorizationUrl);}
  catch(error){status.textContent=error.message;button.disabled=false;}
 });
}

function setView(key){
 if(key==="promotional-posts"&&!(currentUser&&currentUser.roles.includes("super_admin"))){ $("#pageTitle").textContent="Restricted access";$("#pageDescription").textContent="Promotional publishing is restricted to super administrators.";$("#crumbCurrent").textContent="Restricted";$("#viewContent").innerHTML='<section class="panel"><h2>Restricted access</h2><p class="panel-sub">Only authorised super administrators can manage homepage promotional posts.</p></section>';return;}
 if(key==="identity-printing-prices"&&!(currentUser&&currentUser.roles.some(role=>["staff","super_admin"].includes(role)))){ $("#pageTitle").textContent="Restricted access";$("#pageDescription").textContent="Staff access is required to propose printing prices.";$("#viewContent").innerHTML='<section class="panel"><h2>Restricted access</h2></section>';return;}
 if(key==="digital-activation"&&!(currentUser&&currentUser.roles.includes("staff"))){$("#pageTitle").textContent="Restricted access";$("#pageDescription").textContent="Digital service activation requests are available to authorised staff.";$("#crumbCurrent").textContent="Restricted";$("#viewContent").innerHTML='<section class="panel"><h2>Restricted access</h2><p class="panel-sub">Sign in with an authorised staff account to submit an activation request.</p></section>';return;}
 if(key==="arewa-readiness"&&!(currentUser&&currentUser.roles.includes("super_admin"))){$("#pageTitle").textContent="Restricted access";$("#pageDescription").textContent="Arewa provider diagnostics are restricted to super administrators.";$("#crumbCurrent").textContent="Restricted";$("#viewContent").innerHTML='<section class="panel"><h2>Restricted access</h2><p class="panel-sub">Only the Super Admin can run provider readiness checks.</p></section>';return;}
 if(key==="approvals"&&!(currentUser&&currentUser.roles.includes("super_admin"))){$("#pageTitle").textContent="Restricted access";$("#pageDescription").textContent="The Approvals workspace is restricted to administrators.";$("#crumbCurrent").textContent="Restricted";document.querySelectorAll(".nav-item").forEach(b=>b.classList.remove("active"));$("#viewContent").innerHTML='<section class="panel"><h2>Restricted access</h2><p class="panel-sub">Only authorised administrators can view or decide approval requests.</p></section>';return;}
 if(key==="customer-addresses"&&!(currentUser&&currentUser.roles.includes("super_admin"))){$("#pageTitle").textContent="Restricted access";$("#pageDescription").textContent="Customer saved addresses are available only to super administrators.";$("#crumbCurrent").textContent="Restricted";$("#viewContent").innerHTML='<section class="panel"><h2>Restricted access</h2><p class="panel-sub">This customer information is limited to authorised super administrators.</p></section>';return;}
 if(key==="reports"&&!(currentUser&&(currentUser.roles.includes("super_admin")||currentUser.roles.includes("executive")))){$("#pageTitle").textContent="Restricted report access";$("#pageDescription").textContent="Executive reports require leadership authorisation." ;$("#crumbCurrent").textContent="Restricted";document.querySelectorAll(".nav-item").forEach(b=>b.classList.remove("active"));$("#viewContent").innerHTML='<section class="panel"><h2>Restricted report access</h2><p class="panel-sub">Executive reports are available only to authorised executives and super administrators. Contact your organisation administrator if you believe you need access.</p></section>';return;}
 const [title,description]=pages[key]||pages.overview;
 $("#pageTitle").textContent=title;$("#pageDescription").textContent=description;$("#crumbCurrent").textContent=title;
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===key));
 const view=$("#viewContent");
 if(key==="overview"){ view.innerHTML=overview(); if(executiveOverviewData) renderExecutiveOverview(executiveOverviewData); }
 else if(key==="notifications"){ view.innerHTML=notificationsView(); loadNotifications(false); loadNotificationPreferences(); }
 else if(key==="action-centre"){ view.innerHTML=actionCentreView(); loadActionCentre(); }
 else if(key==="divisions"){ view.innerHTML=divisionView(); loadDivisionDirectory(); }
 else if(key==="administration") { view.innerHTML=administrationView(); loadUsers(); loadInvitations(); }
 else if(key==="security") { view.innerHTML=auditView(); loadAudit(); }
 else if(key==="customer-addresses"){ view.innerHTML=customerShippingAddressesView(); loadCustomerShippingAddresses(null); }
 else if(key==="store-fulfilment"){ view.innerHTML=storeFulfilmentView(); loadDeliveryRates(); loadFreeDeliveryEntitlements(); loadStoreGovernance(); loadDeliveryAgreements(); loadStoreFulfilment(); loadPaidStoreDispatchQueue(); loadStoreReceiptStatus(); if(typeof window.loadNationalDeliveryPricing==="function") window.loadNationalDeliveryPricing(); }
 else if(key==="identity-printing-prices"){ view.innerHTML=identityPrintingPricesView(); loadIdentityPrintingPrices(); }
 else if(key==="promotional-posts"){ view.innerHTML=promotionalPostsView(); loadPromotionalPosts(); }
 else if(key==="digital-pricing"){ view.innerHTML=digitalPricingView(); loadServiceCategories(); loadSupplierCatalogue(); if(typeof window.loadAirtimeDataPricing==="function") window.loadAirtimeDataPricing(); }
 else if(key==="digital-activation"){ view.innerHTML=digitalActivationView(); loadDigitalActivationCatalog(); }
 else if(key==="readiness") { view.innerHTML=readinessView(); loadProductionReadiness(); }
 else if(key==="arewa-readiness"){view.innerHTML=arewaReadinessView();loadArewaReadiness();}
 else if(key==="approvals") { view.innerHTML=approvalGovernanceView(); loadApprovalPolicies(); loadServiceCategories(); loadServiceApprovalAudit(); loadServiceActivationRequests(); loadIdentityPrintingMarkupApprovals(); }
 else if(key==="projects"){ view.innerHTML=projectsView(); loadProjectsWorkspace(); }
 else if(key==="tasks"){ view.innerHTML=tasksView(); loadTasksWorkspace(); }
 else if(key==="catalogue"){ view.innerHTML=catalogueView(); loadCatalogue(); }
 else { view.innerHTML=moduleView(key); if(["crm","partnerships","contracts","finance","people","reports"].includes(key)) loadOperationalModule(key); }
 $("#sidebar").classList.remove("open");
}


function actionCentreView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">MY WORK · LIVE QUEUE</div><h2>Action centre</h2><p class="panel-sub">A consolidated view of work visible to your signed-in role and division permissions.</p></div><button type="button" class="primary-button" id="refreshActionCentre">Refresh queue</button></div><div id="actionCentreSummary" class="action-centre-summary"><div class="empty-state">Loading your authorised work…</div></div><div class="action-centre-grid"><section class="panel action-centre-panel"><div class="action-centre-heading"><h3>Pending approvals</h3><button class="small-button" data-action-view="approvals">Open approvals</button></div><div id="actionApprovals" class="action-centre-list"><div class="empty-state">Loading…</div></div></section><section class="panel action-centre-panel"><div class="action-centre-heading"><h3>Customer enquiries</h3><button class="small-button" data-action-view="crm">Open CRM</button></div><div id="actionEnquiries" class="action-centre-list"><div class="empty-state">Loading…</div></div></section><section class="panel action-centre-panel"><div class="action-centre-heading"><h3>CRM follow-ups</h3><button class="small-button" data-action-view="crm">Open CRM</button></div><div id="actionFollowUps" class="action-centre-list"><div class="empty-state">Loading…</div></div></section><section class="panel action-centre-panel"><div class="action-centre-heading"><h3>Open tasks in your scope</h3><button class="small-button" data-action-view="tasks">Open tasks</button></div><div id="actionTasks" class="action-centre-list"><div class="empty-state">Loading…</div></div></section></div><p class="action-centre-footnote">Records are read from existing Command Centre APIs. Updates and decisions remain in their dedicated, permission-controlled workspaces.</p>';
}
function actionCentreItem(title,meta,status,urgent=false){
 return '<article class="action-centre-item"><div><b>'+esc(title)+'</b><small>'+esc(meta)+'</small></div><span class="action-centre-status '+(urgent?'urgent':'')+'">'+esc(status)+'</span></article>';
}
async function loadActionCentre(){
 const ids=["actionApprovals","actionEnquiries","actionFollowUps","actionTasks"];
 ids.forEach(id=>{const el=$("#"+id);if(el)el.innerHTML='<div class="empty-state">Loading…</div>';});
 const summary=$("#actionCentreSummary");if(summary)summary.innerHTML='<div class="empty-state">Loading authorised records…</div>';
 const jobs=[["approvals",()=>api("/api/approvals?status=pending")],["enquiries",()=>api("/api/crm/enquiries")],["followups",()=>api("/api/crm/follow-ups")],["tasks",()=>api("/api/tasks")]];
 const results=await Promise.all(jobs.map(async([key,fn])=>{try{return [key,await fn(),null]}catch(error){return [key,null,error]}}));
 const data=Object.fromEntries(results.map(([key,value,error])=>[key,{value,error}]));
 const approvals=data.approvals.value?.approvals||[];
 const enquiries=(data.enquiries.value?.enquiries||[]).filter(e=>!["won","lost","closed"].includes(e.status));
 const followups=data.followups.value?.activities||[];
 const tasks=(data.tasks.value?.tasks||[]).filter(t=>!["done","cancelled"].includes(t.status));
 const counts={approvals:approvals.length,enquiries:enquiries.length,followups:followups.length,tasks:tasks.length};
 const labels={approvals:"Approvals",enquiries:"Open enquiries",followups:"Follow-ups",tasks:"Open tasks"};
 const total=Object.values(counts).reduce((a,b)=>a+b,0);
 if(summary)summary.innerHTML='<div class="action-centre-metric"><b>'+total+'</b><span>Open items in your authorised queue</span></div>'+Object.keys(counts).map(k=>'<div class="action-centre-mini"><b>'+counts[k]+'</b><span>'+labels[k]+'</span></div>').join("");
 const render=(id,items,fn,error)=>{const el=$("#"+id);if(!el)return;if(error){el.innerHTML='<div class="empty-state">Unavailable: '+esc(error.message)+'</div>';return;}el.innerHTML=items.length?items.slice(0,5).map(fn).join(""):'<div class="empty-state">Nothing currently requires attention.</div>';};
 render("actionApprovals",approvals,a=>actionCentreItem(a.summary,a.approvalType+" · "+new Date(a.createdAt).toLocaleDateString(),a.status,true),data.approvals.error);
 render("actionEnquiries",enquiries,e=>actionCentreItem(e.contactName||e.subject||"Customer enquiry",e.contactEmail||e.contactPhone||"Contact details available in CRM",e.status||"open",e.urgency==="urgent"),data.enquiries.error);
 render("actionFollowUps",followups,a=>actionCentreItem(a.subject||a.description||"CRM follow-up",a.dueAt?"Due "+new Date(a.dueAt).toLocaleString():"No due date",a.completedAt?"Completed":a.dueAt&&new Date(a.dueAt)<new Date()?"Overdue":"Upcoming",!!(a.dueAt&&new Date(a.dueAt)<new Date())),data.followups.error);
 render("actionTasks",tasks,t=>actionCentreItem(t.title,t.dueAt?"Due "+new Date(t.dueAt).toLocaleString():t.priority+" priority",t.status,t.priority==="urgent"||t.status==="blocked"),data.tasks.error);
}

function storeFulfilmentView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">UNIQUE STORE · ORDER OPERATIONS</div><h2>Delivery quotations & rates</h2><p class="panel-sub">Manage Normal state-pair rates and review pending customer orders. Missing routes never receive an assumed fee.</p></div><button class="primary-button" id="refreshStoreFulfilment" type="button">Refresh</button></div>'+
 '<section class="panel" id="deliveryRateManager"><h3>Normal delivery state rates</h3><p class="panel-sub">Only super administrators and executives can change rates. Enter exact amounts in naira; changes apply to new quotes.</p>'+
 (currentUser&&currentUser.roles.some(r=>["super_admin","executive"].includes(r))?'<form class="admin-form" id="deliveryRateForm"><label>Dispatch state<input name="dispatchState" maxlength="100" required placeholder="e.g. Katsina"></label><label>Destination state<input name="destinationState" maxlength="100" required placeholder="e.g. Kano"></label><label>Delivery fee (NGN)<input name="amountNaira" type="number" min="0" max="1000000" step="0.01" required></label><label class="wide-field">Reason for this route price<input name="reason" maxlength="500" required placeholder="Explain why this route override is needed"></label><label>Verified ETA (optional)<input name="etaLabel" maxlength="120" placeholder="e.g. 2–3 business days"></label><label class="wide-field">ETA evidence (required when ETA is supplied)<input name="etaEvidence" maxlength="300" placeholder="Carrier route confirmation / reference"></label><div class="form-actions"><button class="primary-button" type="submit">Save state rate</button><span class="form-feedback" id="deliveryRateFeedback" role="status"></span></div></form>':'<p class="note">Rate editing is restricted to super administrators and executives.</p>')+
 '<div id="deliveryRateList" class="store-fulfilment-orders"><div class="empty-state">Loading configured rates…</div></div></section>'+
  '<section class="panel" id="freeDeliveryEntitlementPanel"><h3>Approved free-delivery options</h3><p class="panel-sub">Free delivery is controlled per approved product and dispatch location. Only super administrators can change these entitlements. Other routes remain chargeable or require a separate approved quote.</p><div id="freeDeliveryEntitlements" class="store-fulfilment-orders"><div class="empty-state">Loading approved free-delivery options…</div></div></section>'+
 '<section class="panel"><h3>Collection points</h3><p class="panel-sub">New collection points remain unavailable to customers until approved by a super administrator or executive.</p>'+
 (currentUser&&currentUser.roles.some(r=>["super_admin","executive"].includes(r))?'<form class="admin-form" id="collectionPointForm"><label>Point name<input name="name" required maxlength="120"></label><label>State<input name="state" required maxlength="80"></label><label>City<input name="city" required maxlength="100"></label><label>Postcode<input name="postcode" maxlength="20"></label><label class="wide-field">Street address<input name="address" required maxlength="300"></label><label>Contact name<input name="contactName" maxlength="120"></label><label>Contact phone<input name="contactPhone" maxlength="40"></label><label class="wide-field">Operating hours<input name="operatingHours" maxlength="160"></label><div class="form-actions"><button class="primary-button" type="submit">Register collection point</button><span class="form-feedback" id="collectionPointFeedback" role="status"></span></div></form>':'')+
 '<div id="collectionPointList" class="store-fulfilment-orders"><div class="empty-state">Loading collection points…</div></div></section>'+
 '<section class="panel"><h3>Logistics partners</h3><p class="panel-sub">Partner registration does not authorise dispatch. Approval and documented coverage are required.</p>'+
 (currentUser&&currentUser.roles.some(r=>["super_admin","executive"].includes(r))?'<form class="admin-form" id="logisticsPartnerForm"><label>Legal name<input name="legalName" required maxlength="160"></label><label>Display name<input name="displayName" required maxlength="120"></label><label>Service areas (comma-separated states)<input name="serviceAreas" required placeholder="Kaduna, Kano"></label><label>Service levels<select name="serviceLevels" multiple><option value="normal">Normal</option><option value="fast">Fast</option><option value="free">Free</option></select></label><label>Contact name<input name="contactName" required maxlength="120"></label><label>Contact email<input name="contactEmail" type="email" maxlength="254"></label><label>Contact phone<input name="contactPhone" required maxlength="40"></label><label>Agreement reference<input name="agreementReference" maxlength="120"></label><label>Insurance reference<input name="insuranceReference" maxlength="120"></label><div class="form-actions"><button class="primary-button" type="submit">Register logistics partner</button><span class="form-feedback" id="logisticsPartnerFeedback" role="status"></span></div></form>':'')+
 '<div id="logisticsPartnerList" class="store-fulfilment-orders"><div class="empty-state">Loading logistics partners…</div></div></section>'+
 '<section class="panel"><h3>Bulk and agreement delivery</h3><p class="panel-sub">Negotiated rates are customer-, route-, service- and quantity-specific. Choose Normal, Fast or Free. Free agreements must have ₦0.00 per unit and ₦0.00 fixed fee, and require executive approval before they can be quoted.</p>'+
 (currentUser&&currentUser.roles.some(r=>["super_admin","executive"].includes(r))?'<form class="admin-form" id="deliveryAgreementForm"><label>Agreement code<input name="agreementCode" required maxlength="80"></label><label>Customer reference<input name="customerReference" required maxlength="160"></label><label>Customer name<input name="customerName" required maxlength="160"></label><label>Dispatch state<input name="dispatchState" required maxlength="80"></label><label>Destination state<input name="destinationState" required maxlength="80"></label><label>Service level<select name="serviceLevel"><option value="normal">Normal</option><option value="fast">Fast</option><option value="free">Free</option></select></label><label>Minimum units<input name="minimumUnits" type="number" min="1" max="1000000" required></label><label>Maximum units (optional)<input name="maximumUnits" type="number" min="1" max="1000000"></label><label>Rate per unit (₦)<input name="ratePerUnitNaira" inputmode="decimal" required placeholder="e.g. 250"></label><label>Fixed fee (₦)<input name="fixedFeeNaira" inputmode="decimal" value="0"></label><label>Valid from<input name="validFrom" type="date" required></label><label>Valid until<input name="validUntil" type="date" required></label><label class="wide-field">Notes<input name="notes" maxlength="500"></label><div class="form-actions"><button class="primary-button" type="submit">Register agreement</button><span class="form-feedback" id="deliveryAgreementFeedback" role="status"></span></div></form>':'')+
 '<div id="deliveryAgreementList" class="store-fulfilment-orders"><div class="empty-state">Loading delivery agreements…</div></div>'+
 '<form class="admin-form" id="bulkDeliveryQuoteForm"><label>Agreement code<input name="agreementCode" required maxlength="80"></label><label>Customer reference<input name="customerReference" required maxlength="160"></label><label>Dispatch state<input name="dispatchState" required maxlength="80"></label><label>Destination state<input name="destinationState" required maxlength="80"></label><label>Service level<select name="serviceLevel"><option value="normal">Normal</option><option value="fast">Fast</option><option value="free">Free</option></select></label><label>Quantity<input name="quantity" type="number" min="1" max="1000000" required></label><div class="form-actions"><button class="primary-button" type="submit">Calculate contract quote</button><span class="form-feedback" id="bulkDeliveryQuoteFeedback" role="status"></span></div></form></section>'+
 '<section class="panel"><h3>Pending order quotations</h3><div id="storeFulfilmentOrders" class="store-fulfilment-orders"><div class="empty-state">Loading pending Store orders…</div></div></section>' +
 '<section class="panel"><div class="admin-toolbar"><div><h3>Paid orders ready for dispatch</h3><p class="panel-sub">Select verified inventory batches for every order item. The customer platform rechecks payment, stock commitment, item quantities and dispatch location before confirmation.</p></div><button class="secondary-button" id="refreshPaidStoreDispatch" type="button">Refresh paid orders</button></div><div id="paidStoreDispatchQueue" class="store-fulfilment-orders"><div class="empty-state">Loading paid Store orders…</div></div></section>' +
 '<section class="panel"><div class="admin-toolbar"><div><h3>Customer payment receipts</h3><p class="panel-sub">Receipt delivery status from the live customer-platform order records. Failed jobs retry automatically; repeated failures require manual review.</p></div><button class="secondary-button" id="refreshStoreReceipts" type="button">Refresh receipts</button></div><div id="storeReceiptStatus" class="store-fulfilment-orders"><div class="empty-state">Loading receipt delivery status…</div></div></section><p class="note">Customers must accept delivery charges before Paystack or ARFTECH Wallet checkout. Bulk/agreement delivery remains subject to an agreed fee.</p>';
}

async function loadStoreGovernance(){
 const senior=!!(currentUser&&currentUser.roles.some(r=>["super_admin","executive"].includes(r)));
 for(const [path,targetId,key,label] of [
  ["/api/store-fulfilment/collection-points","#collectionPointList","collectionPoints","collection point"],
  ["/api/store-fulfilment/logistics-partners","#logisticsPartnerList","logisticsPartners","logistics partner"]
 ]){
  const target=$(targetId);if(!target)continue;
  try{
   const data=await api(path);const rows=Array.isArray(data[key])?data[key]:[];
   target.innerHTML=rows.length?'<div class="directory-list">'+rows.map(item=>{
    const collection=key==="collectionPoints",name=collection?item.name:item.display_name;
    const detail=collection?[item.address,item.city,item.state].filter(Boolean).join(", "):(Array.isArray(item.service_areas)?item.service_areas.join(", "):"");
    const status=String(item.status||"pending").toUpperCase();
    const path=collection?"collection-points":"logistics-partners";
    const controls=senior&&item.status!=="approved"?'<button class="small-button" type="button" data-store-governance="'+path+'" data-governance-id="'+esc(item.id)+'" data-governance-status="approved">Approve</button>':'';
    const suspend=senior&&item.status==="approved"?'<button class="small-button" type="button" data-store-governance="'+path+'" data-governance-id="'+esc(item.id)+'" data-governance-status="suspended">Suspend</button>':'';
    const remove=senior&&item.is_active===false&&item.status!=="approved"?'<button class="small-button danger-button" type="button" data-store-delete="'+path+'" data-record-id="'+esc(item.id)+'">Delete</button>':'';
    const editor=!senior?'':collection?
     '<details class="store-record-editor"><summary>Edit details</summary><form class="admin-form" data-store-record-edit="collection-points" data-record-id="'+esc(item.id)+'"><label>Name<input name="name" required value="'+esc(item.name)+'"></label><label>State<input name="state" required value="'+esc(item.state)+'"></label><label>City<input name="city" required value="'+esc(item.city)+'"></label><label>Postcode<input name="postcode" value="'+esc(item.postcode||'')+'"></label><label class="wide-field">Address<input name="address" required value="'+esc(item.address)+'"></label><label>Contact name<input name="contactName" value="'+esc(item.contact_name||'')+'"></label><label>Contact phone<input name="contactPhone" value="'+esc(item.contact_phone||'')+'"></label><label class="wide-field">Operating hours<input name="operatingHours" value="'+esc(item.operating_hours||'')+'"></label><div class="form-actions"><button class="primary-button" type="submit">Save changes</button><span class="form-feedback" role="status"></span></div></form></details>':
     '<details class="store-record-editor"><summary>Edit details</summary><form class="admin-form" data-store-record-edit="logistics-partners" data-record-id="'+esc(item.id)+'" data-service-lgas="'+esc(JSON.stringify(item.service_lgas||[]))+'"><label>Legal name<input name="legalName" required value="'+esc(item.legal_name)+'"></label><label>Display name<input name="displayName" required value="'+esc(item.display_name)+'"></label><label>Service areas<input name="serviceAreas" required value="'+esc((item.service_areas||[]).join(', '))+'"></label><label>Service levels<select name="serviceLevels" multiple><option value="normal" '+((item.service_levels||[]).includes("normal")?"selected":"")+'>Normal</option><option value="fast" '+((item.service_levels||[]).includes("fast")?"selected":"")+'>Fast</option><option value="free" '+((item.service_levels||[]).includes("free")?"selected":"")+'>Free</option></select></label><label>Contact name<input name="contactName" required value="'+esc(item.contact_name||'')+'"></label><label>Contact email<input name="contactEmail" type="email" value="'+esc(item.contact_email||'')+'"></label><label>Contact phone<input name="contactPhone" required value="'+esc(item.contact_phone||'')+'"></label><label>Agreement reference<input name="agreementReference" value="'+esc(item.agreement_reference||'')+'"></label><label>Insurance reference<input name="insuranceReference" value="'+esc(item.insurance_reference||'')+'"></label><div class="form-actions"><button class="primary-button" type="submit">Save changes</button><span class="form-feedback" role="status"></span></div></form></details>';
    return '<div class="directory-row"><div><b>'+esc(name||label)+'</b><small>'+esc(detail)+' · '+esc(status)+'</small>'+editor+'</div><div class="task-update">'+controls+suspend+remove+'</div></div>';
   }).join("")+'</div>':'<div class="empty-state">No '+label+' records registered.</div>';
  }catch(error){target.innerHTML='<div class="empty-state">'+esc(label)+' records unavailable: '+esc(error.message)+'</div>';}
 }
}


async function loadDeliveryAgreements(){
 const target=$("#deliveryAgreementList");if(!target)return;
 try{
  const data=await api("/api/store-fulfilment/delivery-agreements");
  const rows=Array.isArray(data.agreements)?data.agreements:[];
  const senior=!!(currentUser&&currentUser.roles.some(r=>["super_admin","executive"].includes(r)));
  target.innerHTML=rows.length?'<div class="directory-list">'+rows.map(a=>{
   const status=String(a.status||"pending").toUpperCase();
   const detail=[a.customer_name,a.dispatch_state+" → "+a.destination_state,a.service_level,
    a.minimum_units+"–"+(a.maximum_units??"unlimited")+" units","₦"+(Number(a.rate_per_unit_kobo)/100).toFixed(2)+"/unit",
    a.valid_from+" to "+a.valid_until].join(" · ");
   const controls=senior&&a.status!=="approved"?'<button class="small-button" type="button" data-store-governance="delivery-agreements" data-governance-id="'+esc(a.id)+'" data-governance-status="approved">Approve</button>':'';
   const suspend=senior&&a.status==="approved"?'<button class="small-button" type="button" data-store-governance="delivery-agreements" data-governance-id="'+esc(a.id)+'" data-governance-status="suspended">Suspend</button>':'';
   const remove=senior&&a.is_active===false&&a.status!=="approved"?'<button class="small-button danger-button" type="button" data-store-delete="delivery-agreements" data-record-id="'+esc(a.id)+'">Delete</button>':'';
   const editor=!senior?'':'<details class="store-record-editor"><summary>Edit agreement</summary><form class="admin-form" data-store-record-edit="delivery-agreements" data-record-id="'+esc(a.id)+'" data-dispatch-lga="'+esc(a.dispatch_lga||"")+'" data-destination-lga="'+esc(a.destination_lga||"")+'"><label>Agreement code<input name="agreementCode" required value="'+esc(a.agreement_code)+'"></label><label>Customer reference<input name="customerReference" required value="'+esc(a.customer_reference)+'"></label><label>Customer name<input name="customerName" required value="'+esc(a.customer_name)+'"></label><label>Dispatch state<input name="dispatchState" required value="'+esc(a.dispatch_state)+'"></label><label>Destination state<input name="destinationState" required value="'+esc(a.destination_state)+'"></label><label>Service level<select name="serviceLevel"><option value="normal" '+(a.service_level==="normal"?"selected":"")+'>Normal</option><option value="fast" '+(a.service_level==="fast"?"selected":"")+'>Fast</option><option value="free" '+(a.service_level==="free"?"selected":"")+'>Free</option></select></label><label>Minimum units<input name="minimumUnits" type="number" min="1" required value="'+esc(a.minimum_units)+'"></label><label>Maximum units<input name="maximumUnits" type="number" min="1" value="'+esc(a.maximum_units??"")+'"></label><label>Rate per unit (₦)<input name="ratePerUnitNaira" required value="'+(Number(a.rate_per_unit_kobo)/100).toFixed(2)+'"></label><label>Fixed fee (₦)<input name="fixedFeeNaira" required value="'+(Number(a.fixed_fee_kobo||0)/100).toFixed(2)+'"></label><label>Valid from<input name="validFrom" type="date" required value="'+esc(String(a.valid_from).slice(0,10))+'"></label><label>Valid until<input name="validUntil" type="date" required value="'+esc(String(a.valid_until).slice(0,10))+'"></label><label class="wide-field">Notes<input name="notes" value="'+esc(a.notes||"")+'"></label><div class="form-actions"><button class="primary-button" type="submit">Save changes</button><span class="form-feedback" role="status"></span></div></form></details>';
   return '<div class="directory-row"><div><b>'+esc(a.agreement_code)+' · '+esc(status)+'</b><small>'+esc(detail)+'</small>'+editor+'</div><div class="task-update">'+controls+suspend+remove+'</div></div>';
  }).join("")+'</div>':'<div class="empty-state">No delivery agreements registered.</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Delivery agreements unavailable: '+esc(error.message)+'</div>';}
}

async function loadDeliveryRates(){
 const target=$("#deliveryRateList");if(!target)return;
 if(!currentUser||!currentUser.roles.some(r=>["super_admin","executive"].includes(r))){target.innerHTML='<div class="note">Configured rate visibility is restricted to super administrators and executives.</div>';return;}
 try{const data=await api("/api/store-fulfilment/delivery-rates");const rates=Array.isArray(data.rates)?data.rates:[];
 target.innerHTML=rates.length?'<div class="directory-list">'+rates.map(rate=>{
  const remove=!rate.is_active?'<button class="small-button danger-button" type="button" data-store-delete="delivery-rates" data-record-id="'+esc(rate.id)+'">Delete</button>':'';
  const statusButton='<button class="small-button" type="button" data-store-rate-status data-record-id="'+esc(rate.id)+'" data-active="'+String(!rate.is_active)+'">'+(rate.is_active?'Deactivate':'Activate')+'</button>';
  const editor='<details class="store-record-editor"><summary>Edit rate</summary><form class="admin-form" data-store-record-edit="delivery-rates" data-record-id="'+esc(rate.id)+'" data-dispatch-lga="'+esc(rate.dispatch_lga||"")+'" data-destination-lga="'+esc(rate.destination_lga||"")+'"><label>Dispatch state<input name="dispatchState" readonly value="'+esc(rate.dispatch_state)+'"></label><label>Destination state<input name="destinationState" readonly value="'+esc(rate.destination_state)+'"></label><label>Delivery fee (₦)<input name="amountNaira" type="number" min="0" step="0.01" required value="'+(Number(rate.amount_kobo)/100).toFixed(2)+'"></label><label class="wide-field">Reason for this route price<input name="reason" maxlength="500" required placeholder="Explain why this route override is changing"></label><label>ETA label<input name="etaLabel" value="'+esc(rate.eta_label||"")+'"></label><label class="wide-field">ETA evidence<input name="etaEvidence" value="'+esc(rate.eta_evidence||"")+'"></label><div class="form-actions"><button class="primary-button" type="submit">Save changes</button><span class="form-feedback" role="status"></span></div></form></details>';
  return '<div class="directory-row"><div><b>'+esc(rate.dispatch_state)+' → '+esc(rate.destination_state)+'</b><small>'+storeFulfilmentMoney(rate.amount_kobo)+' · '+(rate.eta_verified&&rate.eta_label?esc(rate.eta_label):'ETA not verified')+' · '+(rate.is_active?'ACTIVE':'INACTIVE')+'</small>'+editor+'</div><div class="task-update">'+statusButton+remove+'</div></div>';
 }).join("")+'</div>':'<div class="empty-state">No Normal delivery state-pair rates configured yet.</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Rates unavailable: '+esc(error.message)+'</div>';}
}
async function loadFreeDeliveryEntitlements(){
 const target=$("#freeDeliveryEntitlements");if(!target)return;
 if(!currentUser||!currentUser.roles.includes("super_admin")){target.innerHTML='<div class="note">Free-delivery entitlements are visible to super administrators only.</div>';return;}
 try{
  const data=await api("/api/store-fulfilment/free-delivery-entitlements");
  const rows=Array.isArray(data.entitlements)?data.entitlements:[];
  target.innerHTML=rows.length?'<div class="directory-list">'+rows.map(x=>{
   const state=String(x.workflow_status||"").toUpperCase();
   const ready=x.verified===true&&x.is_published===true&&["approved","published"].includes(x.workflow_status)&&x.is_active===true&&Number(x.stock_quantity)>0;
   const checked=x.free_shipping===true;
   const detail=[x.stock_location,x.dispatch_point,x.city,x.state].filter(Boolean).join(" · ");
   return '<div class="directory-row"><div><b>'+esc(x.product_name)+'</b><small>'+esc(detail)+' · '+Number(x.stock_quantity)+' units · '+esc(state)+' · '+(ready?'Eligible for customer free delivery':'Not currently customer-ready')+'</small><label><input type="checkbox" data-free-delivery-entitlement data-product-id="'+esc(x.product_id)+'" data-location-id="'+esc(x.location_id)+'" '+(checked?'checked':'')+' '+(ready?'':'disabled')+'> Free delivery for this approved product/location</label></div></div>';
  }).join("")+'</div>':'<div class="empty-state">No approved free-delivery product/location options are configured.</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Free-delivery options unavailable: '+esc(error.message)+'</div>';}
}
function storeFulfilmentMoney(kobo){
 return '₦'+(Number(kobo||0)/100).toLocaleString('en-NG',{minimumFractionDigits:2,maximumFractionDigits:2});
}

async function loadStoreReceiptStatus(){
 const target=$("#storeReceiptStatus");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading receipt delivery status…</div>';
 try{
  const data=await api("/api/store-fulfilment/receipt-status");
  const receipts=Array.isArray(data.receipts)?data.receipts:[];
  if(!receipts.length){target.innerHTML='<div class="empty-state">No customer-platform receipt jobs yet. Receipts are queued after verified payment and stock commitment.</div>';return;}
  const labels={sent:"SENT",pending:"PENDING",sending:"SENDING",failed:"RETRY QUEUED",manual_review:"MANUAL REVIEW"};
  target.innerHTML=receipts.map(item=>{
   const kind=item.receiptType==="company"?"Company copy":"Customer copy";
   const status=String(item.status||"unknown");
   const sent=item.sentAt?" · Sent "+new Date(item.sentAt).toLocaleString():"";
   const error=item.lastErrorCode?" · "+item.lastErrorCode:"";
   return '<article class="directory-row"><div><b>'+esc(item.orderNumber||"Store order")+' · '+esc(kind)+'</b><small>'+esc(item.recipientEmail||"")+' · Attempts: '+Number(item.attempts||0)+esc(sent)+esc(error)+'</small></div><span class="work-status '+esc(status)+'">'+esc(labels[status]||status.toUpperCase())+'</span></article>';
  }).join("");
 }catch(error){target.innerHTML='<div class="empty-state">Receipt status unavailable: '+esc(error.message)+'</div>';}
}

async function loadStoreFulfilment(){
 const target=$("#storeFulfilmentOrders");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading pending Store orders…</div>';
 try{
  const data=await api("/api/store-fulfilment/orders");
  const orders=Array.isArray(data.orders)?data.orders:[];
  if(!orders.length){target.innerHTML='<div class="empty-state">No pending delivery quotations. New orders will appear here when checkout is enabled.</div>';return;}
  target.innerHTML=orders.map(order=>{
   const address=[order.street,order.city,order.lga,order.state,order.postcode].filter(Boolean).join(", ");
   const amount=order.delivery_quote_amount_kobo!=null?String((Number(order.delivery_quote_amount_kobo)/100).toFixed(2)):"";
   const checkoutType=order.checkout_type==="guest"?"guest":"customer";
   const isFreeQuote=order.delivery_quote_amount_kobo!=null&&Number(order.delivery_quote_amount_kobo)===0;
   return '<article class="panel store-fulfilment-order"><div class="store-fulfilment-order-head"><div><div class="eyebrow">'+(checkoutType==="guest"?"GUEST PAYSTACK":"CUSTOMER WALLET")+'</div><h3>'+esc(order.order_number)+'</h3><p class="panel-sub">'+esc(order.customer_name||"Customer")+' · '+esc(order.customer_phone||"")+' · '+esc(order.customer_email||"")+'</p><p class="panel-sub">'+esc(address||"Delivery address not supplied")+'</p></div><span class="work-status '+esc(order.delivery_quote_status)+'">'+esc(String(order.delivery_quote_status||"required").toUpperCase())+'</span></div><div class="store-fulfilment-summary"><span>Product subtotal</span><b>'+storeFulfilmentMoney(order.subtotal_kobo)+'</b>'+(order.delivery_quote_amount_kobo!=null?'<span>Current delivery quote</span><b>'+(isFreeQuote?'FREE':storeFulfilmentMoney(order.delivery_quote_amount_kobo))+'</b>':'')+'</div><form class="admin-form store-delivery-quote-form" data-order-id="'+esc(order.id)+'" data-checkout-type="'+checkoutType+'"><label>Delivery fee (NGN)<input name="amountNaira" type="number" min="0" max="1000000" step="0.01" value="'+esc(amount)+'" required '+(isFreeQuote?"readonly":"")+' inputmode="decimal"></label><label>Delivery provider<input name="provider" maxlength="80" required placeholder="e.g. ARFTECH logistics"></label><label>Delivery type<select name="service" required><option value="Normal delivery" '+(isFreeQuote?"":"selected")+' >Normal delivery</option><option value="Fast delivery">Fast delivery</option><option value="Free shipping" '+(isFreeQuote?"selected":"")+' >Free shipping</option></select></label><label>Estimated delivery (required for paid quotes)<input name="eta" maxlength="120" '+(isFreeQuote?"":"required")+' placeholder="e.g. 2–3 business days"></label><label>ETA confirmation evidence (required for paid quotes)<input name="etaEvidence" maxlength="300" '+(isFreeQuote?"":"required")+' placeholder="Carrier confirmation or tracking reference"></label><label>Quote reference (optional)<input name="reference" maxlength="120"></label><label class="wide-field">Internal/customer note (optional)<textarea name="notes" rows="2" maxlength="500"></textarea></label><label>Quote validity<select name="validForMinutes"><option value="15">15 minutes</option><option value="30" selected>30 minutes</option></select></label><div class="form-actions"><button class="primary-button" type="submit">Issue delivery quotation</button><span class="form-feedback" data-quote-feedback role="status"></span></div></form></article>';
  }).join("");
 }catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'. Confirm your secure staff session and that the Store fulfilment integration is configured.</div>';}
}
let storeDispatchBatchCache = [];

function storeDispatchDate(value){
 if(!value)return "Not recorded";
 const date=new Date(value);
 return Number.isNaN(date.getTime())?"Not recorded":date.toLocaleDateString("en-NG");
}
function storeDispatchKey(){
 const token=globalThis.crypto?.randomUUID?.()||("arfdispatch"+Date.now().toString(36)+Math.random().toString(36).slice(2));
 return "dispatch-"+String(token).replace(/[^A-Za-z0-9_-]/g,"");
}
function storeDispatchBatchOptions(batches){
 return '<option value="">Choose verified batch</option>'+batches.map(batch=>{
  const available=Number(batch.unallocated_quantity??batch.received_quantity??0);
  const details=[batch.lot_number,"MFG "+storeDispatchDate(batch.manufactured_on),"EXP "+storeDispatchDate(batch.expires_on),available+" unallocated"].join(" · ");
  return '<option value="'+esc(batch.id)+'" data-available="'+available+'">'+esc(details)+'</option>';
 }).join("");
}
function storeDispatchAllocationRow(batches,quantity){
 return '<div class="store-dispatch-allocation-row" data-batch-allocation-row><label>Verified batch<select data-batch-select required>'+storeDispatchBatchOptions(batches)+'</select></label><label>Quantity<input data-batch-quantity type="number" min="1" max="100000000" step="1" value="'+Math.max(1,Number(quantity)||1)+'" required inputmode="numeric"></label><button type="button" class="small-button" data-remove-batch-allocation>Remove</button></div>';
}
function storeDispatchItemMarkup(item,batches){
 const quantity=Math.max(1,Number(item.quantity)||1);
 const available=batches.filter(batch=>batch.status==="verified"&&batch.is_expired!==true&&Number(batch.unallocated_quantity??batch.received_quantity??0)>0);
 const location=[item.location_snapshot?.state,item.location_snapshot?.city,item.location_snapshot?.stock_location].filter(Boolean).join(" · ");
 return '<section class="store-dispatch-item" data-dispatch-item data-item-id="'+esc(item.order_item_id)+'" data-item-quantity="'+quantity+'" data-product-id="'+esc(item.product_id)+'" data-location-id="'+esc(item.location_id)+'" data-product-location="'+esc(item.product_id+"|"+item.location_id)+'"><div class="store-dispatch-item-head"><b>'+esc(item.product_name||"Store product")+'</b><span>'+quantity+' unit(s)</span></div><small>'+esc(location||"Reserved dispatch location")+' · '+esc(item.location_id||"Location reference unavailable")+'</small>'+(available.length?'<div class="store-dispatch-allocation-list">'+storeDispatchAllocationRow(available,quantity)+'</div><button type="button" class="small-button" data-add-batch-allocation '+(available.length<2?'disabled':'')+'>Add another batch</button>':'<p class="form-feedback" role="status">No verified, unexpired batch is available for this exact product and dispatch location. Register and verify the batch before dispatch.</p>')+'</section>';
}
function storeDispatchOrderMarkup(order){
 const items=Array.isArray(order.items)?order.items:[];
 const allReady=items.length>0&&items.every(item=>storeDispatchBatchCache.some(batch=>
  batch.product_id===item.product_id&&batch.location_id===item.location_id&&batch.status==="verified"&&batch.is_expired!==true&&Number(batch.unallocated_quantity??batch.received_quantity??0)>0));
 const address=typeof order.delivery_address==="string"?order.delivery_address:
  [order.delivery_address_json?.line1,order.delivery_address_json?.city,order.delivery_address_json?.state].filter(Boolean).join(", ");
 return '<article class="panel store-fulfilment-order store-paid-dispatch-order"><div class="store-fulfilment-order-head"><div><div class="eyebrow">PAID · STOCK COMMITTED · DELIVERY ACCEPTED</div><h3>'+esc(order.order_number)+'</h3><p class="panel-sub">'+esc(order.customer_name||"Customer")+' · '+esc(order.customer_phone||"")+' · '+esc(order.customer_email||"")+'</p><p class="panel-sub">'+esc(address||"Delivery address not supplied")+'</p></div><span class="work-status paid">READY FOR DISPATCH</span></div><div class="store-dispatch-items">'+items.map(item=>{
  const key=item.product_id+"|"+item.location_id;
  return storeDispatchItemMarkup(item,storeDispatchBatchCache.filter(batch=>batch.product_id+"|"+batch.location_id===key));
 }).join("")+'</div><form class="admin-form store-batch-dispatch-form" data-order-id="'+esc(order.id)+'" data-idempotency-key="'+esc(storeDispatchKey())+'"><label class="wide-field">Dispatch confirmation note<input name="reason" minlength="8" maxlength="500" required value="Order packed and actual inventory batches checked"></label><div class="form-actions"><button class="primary-button" type="submit" '+(allReady?'':'disabled')+'>Confirm dispatch and allocate batches</button><span class="form-feedback" data-dispatch-feedback role="status"></span></div><p class="note">Dispatch is recorded only after the customer platform confirms the complete order allocation. No stock quantity is decremented by this action.</p></form></article>';
}
async function loadPaidStoreDispatchQueue(){
 const target=$("#paidStoreDispatchQueue");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading paid orders and verified inventory batches…</div>';
 try{
  const [queue,batchData]=await Promise.all([
   api("/api/store-fulfilment/dispatch-queue"),
   api("/api/store-fulfilment/inventory-batches"),
  ]);
  storeDispatchBatchCache=Array.isArray(batchData.batches)?batchData.batches:[];
  const orders=Array.isArray(queue.orders)?queue.orders:[];
  if(!orders.length){target.innerHTML='<div class="empty-state">No paid, stock-committed orders are currently awaiting dispatch.</div>';return;}
  target.innerHTML=orders.map(storeDispatchOrderMarkup).join("");
 }catch(error){
  target.innerHTML='<div class="empty-state">Paid dispatch queue unavailable: '+esc(error.message||"Check the staff session and Store integrations.")+'</div>';
 }
}
function refreshStoreDispatchAllocationOptions(item){
 const selects=[...item.querySelectorAll("[data-batch-select]")];
 for(const select of selects){
  const used=new Set(selects.filter(other=>other!==select).map(other=>other.value).filter(Boolean));
  [...select.options].forEach(option=>{if(option.value)option.disabled=used.has(option.value);});
  const selected=select.selectedOptions[0],quantity=select.closest("[data-batch-allocation-row]")?.querySelector("[data-batch-quantity]");
  if(quantity&&selected?.dataset.available){
   quantity.max=selected.dataset.available;
   if(Number(quantity.value)>Number(selected.dataset.available))quantity.value=selected.dataset.available;
  }
 }
 const total=Number(item.dataset.itemQuantity||0);
 const usedQuantity=[...item.querySelectorAll("[data-batch-quantity]")].reduce((sum,input)=>sum+(Number(input.value)||0),0);
 const add=item.querySelector("[data-add-batch-allocation]");
 if(add)add.disabled=selects.length>=storeDispatchBatchCache.filter(batch=>
  batch.product_id+"|"+batch.location_id===(item.dataset.productLocation||"")&&batch.status==="verified"&&batch.is_expired!==true&&Number(batch.unallocated_quantity??batch.received_quantity??0)>0).length||usedQuantity>=total;
}

function catalogueView(){
 const allowed=currentUser&&currentUser.roles.some(r=>["super_admin","executive","division_lead","project_manager","staff"].includes(r));
 if(!allowed)return '<section class="panel"><h3>Product catalogue</h3><div class="empty-state">You do not have permission to manage catalogue records.</div></section>';
 return `<div class="admin-toolbar"><div><div class="eyebrow">PRODUCT OPERATIONS</div><h2>Product manager</h2><p class="panel-sub">Start with the essentials. You can add photos, video and a brochure later. Customers can browse and enquire without creating an account.</p></div><button class="primary-button" id="refreshCatalogue" type="button">Refresh catalogue</button></div>
 <section class="panel admin-create"><h3>Add a product</h3><p class="panel-sub">Enter the product details and the exact quantity available. Stock status is calculated automatically. Price and media are optional.</p><form class="admin-form" id="catalogueProductForm">
 <label>Category <span class="catalogue-required-star" aria-hidden="true">*</span><select name="category" required><option value="" disabled selected>Choose a category</option><option value="Agriculture">Agriculture</option><option value="Health and wellness">Health and wellness</option><option value="Phones and accessories">Phones and accessories</option><option value="ICT infrastructure">ICT infrastructure</option><option value="General Products &amp; Supplies">General Products &amp; Supplies</option></select></label>
 <label>Listing source <span class="catalogue-required-star" aria-hidden="true">*</span><select name="sellerType" required><option value="arftech_direct">ARFTECH direct supply</option><option value="b2b_partner">Approved B2B business / supplier</option></select></label>
 <label class="wide-field">B2B supplier or business name <span class="catalogue-conditional-required">(required for partner listings)</span><input name="supplierBusinessName" maxlength="180" placeholder="Registered business or approved supplier name"></label>
 <label>Product origin state (optional)<select name="originState"><option value="">Not specified</option></select></label>
 <label>Product name <span class="catalogue-required-star" aria-hidden="true">*</span><input name="name" required minlength="2" maxlength="180" placeholder="e.g. HP Laptop 15"></label>
 <label class="wide-field">Short description <span class="catalogue-required-star" aria-hidden="true">*</span><textarea name="description" required minlength="10" maxlength="4000" placeholder="What is it? Add a few useful details for customers." rows="3"></textarea></label>
 <label>Price in NGN <span class="catalogue-field-help">(required for checkout; optional for enquiry-only listings)</span><input name="price" type="number" min="0.01" max="999999999999.99" step="0.01" inputmode="decimal" placeholder="Enter a positive price to enable checkout"></label>
 <label>Stock quantity available <span class="catalogue-required-star" aria-hidden="true">*</span><input name="stockQuantity" type="number" min="0" max="100000000" step="1" value="0" required inputmode="numeric" placeholder="Enter available whole units"></label>
 <details class="media-entry"><summary>Optional product media (add now or later)</summary><p>Use public HTTPS links. No image or video files are uploaded to ARFTECH hosting.</p>
 <label>Image 1 URL<input name="image1" type="url" placeholder="https://…"></label><label>Image 2 URL<input name="image2" type="url" placeholder="https://…"></label><label>Image 3 URL<input name="image3" type="url" placeholder="https://…"></label><div class="media-preview-grid" id="catalogueImagePreviews"><span class="media-empty">Image previews will appear here.</span></div>
 <label>Product video URL (optional)<input name="videoUrl" type="url" placeholder="https://…"></label><p id="catalogueVideoPreview" class="media-empty">Video link preview will appear here.</p>
 <label>Brochure PDF URL (optional)<input name="brochureUrl" type="url" placeholder="https://…"></label></details>
 <div class="form-actions"><button class="primary-button" type="submit" id="catalogueSaveButton">Save product draft</button><button class="secondary-button" type="button" id="cancelCatalogueEdit" hidden>Cancel edit</button></div><p class="form-feedback" id="catalogueFeedback" role="status"></p>
 </form></section><section class="panel directory-panel"><div class="directory-heading"><h3>Product records</h3><span id="catalogueCount">Loading…</span></div><div id="catalogueRecords" class="catalogue-records"><div class="empty-state">Loading catalogue…</div></div></section>`;
}

let catalogueNigeriaLocationsCache=null;
async function populateNigeriaSelects(root){
 try{
  if(!catalogueNigeriaLocationsCache){const response=await fetch("nigeria-locations.json",{cache:"no-cache"});if(!response.ok)throw new Error("Nigeria location list unavailable");catalogueNigeriaLocationsCache=await response.json();}
  const states=catalogueNigeriaLocationsCache.states||[];
  [...root.querySelectorAll('select[name="state"],select[name="originState"]')].forEach(select=>{const selected=select.value;select.innerHTML=(select.name==="originState"?'<option value="">Not specified</option>':'<option value="">Choose state</option>')+states.map(x=>'<option value="'+esc(x.name)+'">'+esc(x.name)+'</option>').join("");if(selected)select.value=selected;});
  const form=root.querySelector(".catalogue-location-form");
  if(form){
   const state=form.elements.state,city=form.elements.city;
   const updateCity=()=>{const item=states.find(x=>x.name===state.value);city.innerHTML='<option value="">Choose local government area</option>'+(item?item.lgas:[]).map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join("");city.disabled=!item;};
   state.addEventListener("change",updateCity);updateCity();
   const enabled=form.elements.freeShipping,scope=form.elements.freeShippingScope,country=form.elements.freeShippingCountry;
   const coverage=form.querySelector("[data-free-delivery-coverage]"),stateWrap=form.querySelector("[data-free-delivery-states-wrap]"),lgaWrap=form.querySelector("[data-free-delivery-lgas-wrap]");
   const statesSelect=form.elements.freeShippingStates,lgasSelect=form.elements.freeShippingLgas;
   statesSelect.innerHTML=states.map(x=>'<option value="'+esc(x.name)+'">'+esc(x.name)+'</option>').join("");
   const updateCoverage=()=>{
    const on=enabled.value==="true",mode=scope.value;coverage.hidden=!on;scope.disabled=!on;country.disabled=!on;
    stateWrap.hidden=!on||!["states","lgas"].includes(mode);lgaWrap.hidden=!on||mode!=="lgas";
    statesSelect.disabled=!on||!["states","lgas"].includes(mode);lgasSelect.disabled=!on||mode!=="lgas";
    const selectedStates=[...statesSelect.selectedOptions].map(o=>o.value),selectedLgas=[...lgasSelect.selectedOptions].map(o=>o.value);
    lgasSelect.innerHTML=states.filter(x=>selectedStates.includes(x.name)).flatMap(x=>x.lgas.map(lga=>'<option value="'+esc(x.name+"::"+lga)+'">'+esc(x.name+" — "+lga)+'</option>')).join("");
    selectedLgas.forEach(value=>{const option=[...lgasSelect.options].find(o=>o.value===value);if(option)option.selected=true;});
   };
   enabled.addEventListener("change",updateCoverage);scope.addEventListener("change",updateCoverage);statesSelect.addEventListener("change",updateCoverage);updateCoverage();
  }
 }catch(error){const feedback=root.querySelector("#catalogueFeedback,.form-feedback");if(feedback)feedback.textContent=error.message;}
}
function addDeliveryOfferRow(form,level,offer={}){
 const list=form.querySelector('[data-delivery-offer-list="'+level+'"]');if(!list)return;
 const states=catalogueNigeriaLocationsCache?.states||[],selectedStates=level==="free"||level==="normal"||level==="fast"?(offer.scope==="lgas"?Object.keys(offer.lgas||{}):offer.states||[]):[];
 const stateOptions=states.map(item=>'<option value="'+esc(item.name)+'"'+(selectedStates.some(name=>name.toLowerCase()===item.name.toLowerCase())?' selected':'')+'>'+esc(item.name)+'</option>').join("");
 const row=document.createElement("div");row.className="delivery-offer-row";row.dataset.deliveryOfferRow=level;
 row.innerHTML='<label>Coverage <select data-offer-scope><option value="country">Entire Nigeria</option><option value="states">Selected states</option><option value="lgas">Selected LGAs</option></select></label><label data-offer-states-wrap>State(s) covered <select data-offer-states multiple size="4">'+stateOptions+'</select></label><label data-offer-lgas-wrap hidden>LGAs covered <select data-offer-lgas multiple size="5"></select></label><label>Delivery fee (NGN) <input data-offer-fee type="number" min="0" max="10000000" step="0.01" inputmode="decimal" value="'+(level==="free"?"0":(Number(offer.feeKobo||0)/100).toFixed(2))+'" '+(level==="free"?'readonly':'required')+'></label><label>Estimated delivery time <input data-offer-window maxlength="80" minlength="3" required placeholder="e.g. 2–4 business days" value="'+esc(offer.deliveryWindow||"")+'"></label><button type="button" class="secondary-button" data-delivery-offer-remove>Remove offer</button>';
 list.append(row);
 const scope=row.querySelector("[data-offer-scope]"),stateSelect=row.querySelector("[data-offer-states]"),lgaSelect=row.querySelector("[data-offer-lgas]"),stateWrap=row.querySelector("[data-offer-states-wrap]"),lgaWrap=row.querySelector("[data-offer-lgas-wrap]");
 if(offer.scope)scope.value=offer.scope;
 const update=()=>{
  const mode=scope.value;stateWrap.hidden=mode==="country";lgaWrap.hidden=mode!=="lgas";
  const chosen=[...stateSelect.selectedOptions].map(x=>x.value),previous=[...lgaSelect.selectedOptions].map(x=>x.value);
  lgaSelect.innerHTML=states.filter(x=>chosen.includes(x.name)).flatMap(x=>x.lgas.map(lga=>'<option value="'+esc(x.name+"::"+lga)+'">'+esc(x.name+" — "+lga)+'</option>')).join("");
  const desired=offer.scope==="lgas"?Object.entries(offer.lgas||{}).flatMap(([state,lgas])=>lgas.map(lga=>state+"::"+lga)):previous;
  [...lgaSelect.options].forEach(option=>option.selected=desired.some(value=>value.toLowerCase()===option.value.toLowerCase()));
 };
 scope.addEventListener("change",update);stateSelect.addEventListener("change",()=>{offer={};update();});
 update();
}
async function loadCatalogueInventoryBatches(productId,locationId,isActive=true){
 const panel=document.querySelector('[data-location-batches-panel="'+CSS.escape(locationId)+'"]');
 if(!panel)return;
 panel.hidden=false;panel.innerHTML='<div class="empty-state">Loading inventory batches…</div>';
 try{
  const data=await api("/api/store-fulfilment/inventory-batches?productId="+encodeURIComponent(productId)+"&locationId="+encodeURIComponent(locationId));
  const batches=Array.isArray(data.batches)?data.batches:[];
  const senior=!!(currentUser&&currentUser.roles.some(role=>["super_admin","executive"].includes(role)));
  const statusLabel={pending_verification:"PENDING VERIFICATION",verified:"VERIFIED",quarantined:"QUARANTINED",rejected:"REJECTED"};
  const rows=batches.length?batches.map(batch=>{
   const expired=batch.is_expired===true;
   const status=String(batch.status||"pending_verification");
   const actions=senior&&status!=="rejected"?
    (status!=="verified"&&!expired?'<button type="button" class="small-button" data-batch-decision="verified" data-batch-id="'+esc(batch.id)+'" data-product-id="'+esc(productId)+'" data-location-id="'+esc(locationId)+'">Verify</button>':'')+
    (["pending_verification","verified","quarantined"].includes(status)?'<button type="button" class="small-button" data-batch-decision="quarantined" data-batch-id="'+esc(batch.id)+'" data-product-id="'+esc(productId)+'" data-location-id="'+esc(locationId)+'">Quarantine</button>':'')+
    (["pending_verification","quarantined"].includes(status)?'<button type="button" class="small-button danger-button" data-batch-decision="rejected" data-batch-id="'+esc(batch.id)+'" data-product-id="'+esc(productId)+'" data-location-id="'+esc(locationId)+'">Reject</button>':''):'';
   const detail=["Supplier: "+(batch.supplier_name||"Not recorded"),"MFG: "+storeDispatchDate(batch.manufactured_on),"EXP: "+storeDispatchDate(batch.expires_on),"Received: "+Number(batch.received_quantity||0),"Allocated: "+Number(batch.allocated_quantity||0),"Unallocated batch units: "+Number(batch.unallocated_quantity??batch.received_quantity??0)].join(" · ");
   return '<div class="directory-row"><div><b>'+esc(batch.lot_number)+'</b><small>'+esc(detail)+(expired?' · EXPIRED':'')+' · '+esc(statusLabel[status]||status.toUpperCase())+'</small>'+(batch.notes?'<p>'+esc(batch.notes)+'</p>':'')+'</div><div class="task-update">'+actions+'</div></div>';
  }).join(""):'<div class="empty-state">No inventory batches are registered for this product and dispatch location.</div>';
  panel.innerHTML='<div class="store-batch-register"><div class="admin-toolbar"><div><h4>Inventory batch register</h4><p class="panel-sub">Batch quantities are traceability evidence only; catalogue location stock remains authoritative.</p></div><button type="button" class="small-button" data-location-batches-refresh="'+esc(locationId)+'" data-product-id="'+esc(productId)+'" data-location-active="'+String(isActive)+'">Refresh batches</button></div><div class="directory-list">'+rows+'</div>'+(isActive?'<details class="store-record-editor" open><summary>Register a new incoming batch</summary><form class="admin-form" data-inventory-batch-register data-product-id="'+esc(productId)+'" data-location-id="'+esc(locationId)+'"><label>Lot / batch number<input name="lotNumber" maxlength="120" required></label><label>Supplier name<input name="supplierName" maxlength="180"></label><label>Supplier reference<input name="supplierReference" maxlength="120"></label><label>Manufacturing date<input name="manufacturedOn" type="date"></label><label>Expiry date<input name="expiresOn" type="date"></label><label>Received quantity<input name="receivedQuantity" type="number" min="1" max="100000000" step="1" required></label><label class="wide-field">Batch notes<textarea name="notes" rows="2" maxlength="1000"></textarea></label><label class="wide-field">Registration reason<input name="reason" minlength="8" maxlength="500" required placeholder="Supplier delivery note, goods-received record, or other evidence"></label><div class="form-actions"><button class="primary-button" type="submit">Register batch for verification</button><span class="form-feedback" role="status"></span></div></form></details>':'<p class="note">This dispatch location is inactive. New inventory batches cannot be registered here.</p>')+'</div>';
 }catch(error){panel.innerHTML='<div class="empty-state">Inventory batch register unavailable: '+esc(error.message)+'</div>';}
}

document.addEventListener("change",event=>{
 const select=event.target.closest?.(".store-delivery-quote-form select[name=\"service\"]");
 if(!select)return;
 const form=select.form,free=select.value==="Free shipping";
 const amount=form.elements.amountNaira,eta=form.elements.eta,evidence=form.elements.etaEvidence;
 amount.readOnly=free;
 if(free){amount.value="0";eta.value="";evidence.value="";}
 else if(amount.value==="0")amount.value="";
 eta.required=!free;evidence.required=!free;
});

document.addEventListener("submit",async event=>{
 const form=event.target.closest("[data-inventory-batch-register]");if(!form)return;
 event.preventDefault();
 const feedback=form.querySelector(".form-feedback"),button=form.querySelector('button[type="submit"]');
 const values=Object.fromEntries(new FormData(form));
 const manufacturedOn=String(values.manufacturedOn||"").trim()||null;
 const expiresOn=String(values.expiresOn||"").trim()||null;
 if(manufacturedOn&&expiresOn&&expiresOn<manufacturedOn){feedback.textContent="Expiry date must not precede manufacturing date.";return;}
 const payload={
  productId:form.dataset.productId,locationId:form.dataset.locationId,
  lotNumber:String(values.lotNumber||"").trim(),supplierName:String(values.supplierName||"").trim(),
  supplierReference:String(values.supplierReference||"").trim(),manufacturedOn,expiresOn,
  receivedQuantity:Number(values.receivedQuantity),notes:String(values.notes||"").trim(),
  reason:String(values.reason||"").trim(),
 };
 button.disabled=true;feedback.textContent="Registering batch for verification…";
 try{
  await api("/api/store-fulfilment/inventory-batches",{method:"POST",body:JSON.stringify(payload)});
  await loadCatalogueInventoryBatches(form.dataset.productId,form.dataset.locationId);
 }catch(error){feedback.textContent=error.message||"Batch registration failed.";button.disabled=false;}
});
document.addEventListener("click",async event=>{
 const refresh=event.target.closest("[data-location-batches-refresh]");
 if(refresh){await loadCatalogueInventoryBatches(refresh.dataset.productId,refresh.dataset.locationBatchesRefresh,refresh.dataset.locationActive!=="false");return;}
 const open=event.target.closest("[data-location-batches]");
 if(open){await loadCatalogueInventoryBatches(open.dataset.productId,open.dataset.locationBatches,open.dataset.locationActive!=="false");return;}
 const decision=event.target.closest("[data-batch-decision]");
 if(!decision)return;
 const status=decision.dataset.batchDecision,batchId=decision.dataset.batchId;
 const reason=prompt("Enter the reason for this "+status+" decision (at least 8 characters).");
 if(reason===null)return;
 if(reason.trim().length<8){alert("The decision reason must contain at least 8 characters.");return;}
 if(!confirm("Confirm "+status+" for this inventory batch?"))return;
 decision.disabled=true;
 try{
  await api("/api/store-fulfilment/inventory-batches/"+encodeURIComponent(batchId)+"/decision",{
   method:"PATCH",body:JSON.stringify({status,reason:reason.trim()}),
  });
  await loadCatalogueInventoryBatches(decision.dataset.productId,decision.dataset.locationId);
 }catch(error){alert("Batch decision failed: "+error.message);decision.disabled=false;}
});
async function loadCatalogueLocations(productId){
 const panel=document.querySelector('[data-product-locations="'+CSS.escape(productId)+'"]');if(!panel)return;
 panel.hidden=false;panel.innerHTML='<div class="empty-state">Loading dispatch locations…</div>';
 try{const data=await api("/api/catalogue/products/"+encodeURIComponent(productId)+"/locations");const locations=Array.isArray(data.locations)?data.locations:[];
 panel.innerHTML='<h4>Dispatch and stock locations</h4><p class="panel-sub">Fields marked <span class="catalogue-required-star" aria-hidden="true">*</span> are compulsory. A location needs a positive available stock quantity before customers can check out from it.</p>'+
 (locations.length?'<div class="directory-list">'+locations.map(x=>{const hasHistory=Number(x.reservationCount||0)>0;const retained=!x.isActive&&hasHistory;return '<div class="directory-row"><div><b>'+esc(x.state)+' · '+esc(x.city)+'</b><small>'+esc(x.stockLocation)+' · '+esc(x.dispatchPoint)+' · ₦'+Number(x.unitPrice).toLocaleString('en-NG',{minimumFractionDigits:2,maximumFractionDigits:2})+' · '+Number(x.stockQuantity)+' units · '+(retained?'Archived · reservation history retained':x.isActive?'Active':'Inactive')+' · Free shipping: '+(x.freeShipping?'Yes':'No')+'</small>'+(hasHistory?'<p class="form-feedback" role="status">Protected record: '+Number(x.reservationCount)+' checkout reservation record(s) are linked to this location. It cannot be deleted; its history is preserved.</p>':'')+'<small>Free delivery coverage: '+(x.freeShipping?(x.freeShippingScope==="country"?"Entire "+esc(x.freeShippingCountry||"Nigeria"):x.freeShippingScope==="states"?"States: "+esc((x.freeShippingStates||[]).join(", ")):x.freeShippingScope==="lgas"?"LGAs: "+esc(Object.entries(x.freeShippingLgas||{}).map(([state,lgas])=>state+" ("+lgas.join(", ")+")").join("; ")):"Not configured"):"No")+'</small>'+'<div class="catalogue-actions"><button type="button" class="secondary-button" data-location-edit="'+esc(x.id)+'" data-product-id="'+esc(productId)+'">Edit location</button><button type="button" class="secondary-button" data-location-batches="'+esc(x.id)+'" data-product-id="'+esc(productId)+'" data-location-active="'+String(x.isActive)+'">Manage inventory batches</button>'+(currentUser&&currentUser.roles.includes("super_admin")&&!hasHistory?'<button type="button" class="secondary-button" data-location-delete="'+esc(x.id)+'" data-product-id="'+esc(productId)+'">Delete location</button>':'')+'</div></div><div class="store-location-batch-panel" data-location-batches-panel="'+esc(x.id)+'" hidden></div></div>';}).join("")+'</div>':'<p class="empty-state">No dispatch locations recorded for this product yet.</p>')+
 '<form class="admin-form catalogue-location-form" data-product-id="'+esc(productId)+'"><h4 data-location-form-title>Add dispatch location</h4><label>Dispatch state <span class="catalogue-required-star" aria-hidden="true">*</span><select name="state" required><option value="">Choose state</option></select></label><label>Dispatch local government area <span class="catalogue-required-star" aria-hidden="true">*</span><select name="city" required disabled><option value="">Choose state first</option></select></label><label>Stock location <span class="catalogue-required-star" aria-hidden="true">*</span><input name="stockLocation" maxlength="180" required placeholder="Warehouse / store"></label><label>Dispatch point or address <span class="catalogue-required-star" aria-hidden="true">*</span><input name="dispatchPoint" maxlength="180" required placeholder="Depot / dispatch address"></label><label>Unit price (NGN) <span class="catalogue-required-star" aria-hidden="true">*</span><input name="unitPrice" type="number" min="0.01" max="999999999999.99" step="0.01" required inputmode="decimal"></label><label>Stock quantity <span class="catalogue-required-star" aria-hidden="true">*</span><input name="stockQuantity" type="number" min="0" max="100000000" step="1" value="0" required inputmode="numeric"></label><label>Free delivery available?<select name="freeShipping"><option value="false" selected>No</option><option value="true">Yes</option></select></label><div data-free-delivery-coverage hidden><p class="panel-sub">Set the exact coverage for this product and dispatch location. Customers outside this area will be shown the applicable paid delivery charge.</p><label>Country receiving the offer <span class="catalogue-required-star" aria-hidden="true">*</span><select name="freeShippingCountry"><option value="Nigeria" selected>Nigeria</option></select></label><label>Free delivery coverage <span class="catalogue-required-star" aria-hidden="true">*</span><select name="freeShippingScope"><option value="none">Choose coverage</option><option value="country">Entire Nigeria</option><option value="states">Selected state(s)</option><option value="lgas">Selected local government area(s)</option></select></label><label data-free-delivery-states-wrap hidden>State(s) covered <select name="freeShippingStates" multiple size="5"></select></label><label data-free-delivery-lgas-wrap hidden>Local government area(s) covered <select name="freeShippingLgas" multiple size="7"></select><small>Choose the states above first, then select eligible LGAs.</small></label></div><details class="media-entry" data-delivery-offers-editor><summary>Product delivery offers (up to five per service)</summary><p class="panel-sub">Add up to five delivery offers for each service. Select the exact states or LGAs covered. Free delivery is always ₦0; Normal and Fast delivery require a fee and delivery estimate.</p><section class="delivery-offer-service" data-delivery-offer-level="free"><h5>Free delivery</h5><div data-delivery-offer-list="free"></div><button type="button" class="secondary-button" data-delivery-offer-add="free">Add Free delivery offer</button></section><section class="delivery-offer-service" data-delivery-offer-level="normal"><h5>Normal delivery</h5><div data-delivery-offer-list="normal"></div><button type="button" class="secondary-button" data-delivery-offer-add="normal">Add Normal delivery offer</button></section><section class="delivery-offer-service" data-delivery-offer-level="fast"><h5>Fast delivery</h5><div data-delivery-offer-list="fast"></div><button type="button" class="secondary-button" data-delivery-offer-add="fast">Add Fast delivery offer</button></section></details><div class="form-actions"><button class="primary-button" type="submit">Save product location</button><button class="secondary-button" type="button" data-location-cancel hidden>Cancel edit</button><span class="form-feedback" data-location-feedback role="status"></span></div></form>';
 await populateNigeriaSelects(panel);
 }catch(error){panel.innerHTML='<div class="empty-state">Locations unavailable: '+esc(error.message)+'</div>';}
}
document.addEventListener("change",async event=>{
 const toggle=event.target.closest("[data-free-delivery-entitlement]");if(!toggle)return;
 const enabled=toggle.checked,productId=toggle.dataset.productId,locationId=toggle.dataset.locationId;
 toggle.disabled=true;
 try{
  await api("/api/catalogue/products/"+encodeURIComponent(productId)+"/locations/"+encodeURIComponent(locationId),{method:"PATCH",body:JSON.stringify({freeShipping:enabled})});
  await loadFreeDeliveryEntitlements();
 }catch(error){
  toggle.checked=!enabled;toggle.disabled=false;
  const note=document.createElement("p");note.className="form-feedback";note.setAttribute("role","status");note.textContent="Could not update free delivery: "+error.message;
  toggle.closest(".directory-row")?.append(note);
 }
});
document.addEventListener("click",event=>{const button=event.target.closest("[data-catalogue-locations]");if(button)loadCatalogueLocations(button.dataset.catalogueLocations);});
document.addEventListener("click",event=>{
 const add=event.target.closest("[data-delivery-offer-add]");if(add){const form=add.closest(".catalogue-location-form"),level=add.dataset.deliveryOfferAdd,list=form?.querySelector('[data-delivery-offer-list="'+level+'"]');if(!form||!list)return;if(list.querySelectorAll("[data-delivery-offer-row]").length>=5){form.querySelector("[data-location-feedback]").textContent="Maximum five "+level+" delivery offers allowed.";return;}addDeliveryOfferRow(form,level);return;}
 const remove=event.target.closest("[data-delivery-offer-remove]");if(remove){remove.closest("[data-delivery-offer-row]")?.remove();return;}
});

document.addEventListener("submit",async event=>{
 const form=event.target.closest(".catalogue-location-form");if(!form)return;event.preventDefault();
 const feedback=form.querySelector("[data-location-feedback]"),button=form.querySelector('button[type="submit"]'),v=Object.fromEntries(new FormData(form));
 try{
  const selectedLgas=[...form.elements.freeShippingLgas.selectedOptions].map(option=>option.value),freeShippingLgas={};
  selectedLgas.forEach(value=>{const [state,lga]=value.split("::");if(state&&lga){freeShippingLgas[state]=freeShippingLgas[state]||[];freeShippingLgas[state].push(lga);}});
  const parseOffers=(field,level)=>String(v[field]||"").split(String.fromCharCode(10)).map(line=>line.trim()).filter(Boolean).map(line=>{
   const parts=line.split("|").map(part=>part.trim());if(parts.length!==4)throw new Error("Each "+level+" offer must have four | separated fields.");
   const [scope,areas,fee,deliveryWindow]=parts;if(!["country","states","lgas"].includes(scope))throw new Error("Offer coverage must be country, states, or lgas.");
   const states=scope==="states"?areas.split(",").map(x=>x.trim()).filter(Boolean):[],lgas={};
   const knownStates=catalogueNigeriaLocationsCache?.states||[];
   if(scope==="states"&&states.some(state=>!knownStates.some(item=>item.name.toLowerCase()===state.toLowerCase())))throw new Error("Use exact Nigerian state names in delivery coverage.");
   if(scope==="lgas")areas.split(";").map(x=>x.trim()).filter(Boolean).forEach(pair=>{const at=pair.indexOf(":");if(at<1||at===pair.length-1)throw new Error("LGA coverage must use State:LGA pairs.");const state=pair.slice(0,at).trim(),lga=pair.slice(at+1).trim(),known=knownStates.find(item=>item.name.toLowerCase()===state.toLowerCase());if(!known||!known.lgas.some(name=>name.toLowerCase()===lga.toLowerCase()))throw new Error("Use an exact Nigerian state and LGA name for delivery coverage.");lgas[known.name]=lgas[known.name]||[];lgas[known.name].push(known.lgas.find(name=>name.toLowerCase()===lga.toLowerCase()));});
   const feeKobo=Math.round(Number(fee)*100);if(!Number.isSafeInteger(feeKobo)||feeKobo<0)throw new Error("Enter a valid delivery fee.");
   if((level==="free"&&feeKobo!==0)||(level!=="free"&&feeKobo<=0))throw new Error(level==="free"?"Free delivery offers must have a zero fee.":"Normal and Fast delivery offers need a positive fee.");
   if(scope==="states"&&!states.length)throw new Error("Choose at least one state for each offer.");if(scope==="lgas"&&!Object.keys(lgas).length)throw new Error("Choose at least one LGA for each offer.");
   if(!deliveryWindow||deliveryWindow.length<3)throw new Error("Enter a delivery estimate for each offer.");
   return {serviceLevel:level,country:"Nigeria",scope,states,lgas,feeKobo,deliveryWindow,enabled:true};
  });
  const deliveryOffers=[];
  for(const row of form.querySelectorAll("[data-delivery-offer-row]")){
   const level=row.dataset.deliveryOfferRow,scope=row.querySelector("[data-offer-scope]").value,states=[...row.querySelector("[data-offer-states]").selectedOptions].map(option=>option.value),lgas={};
   if(scope==="lgas")for(const option of row.querySelector("[data-offer-lgas]").selectedOptions){const [state,lga]=option.value.split("::");if(state&&lga){lgas[state]=lgas[state]||[];lgas[state].push(lga);}}
   const feeKobo=Math.round(Number(row.querySelector("[data-offer-fee]").value)*100),deliveryWindow=row.querySelector("[data-offer-window]").value.trim();
   if(scope==="states"&&!states.length)throw new Error("Select at least one state for each delivery offer.");
   if(scope==="lgas"&&!Object.keys(lgas).length)throw new Error("Select at least one LGA for each delivery offer.");
   if(level==="free"&&feeKobo!==0)throw new Error("Free delivery offers must have a zero fee.");
   if(level!=="free"&&(!Number.isSafeInteger(feeKobo)||feeKobo<=0))throw new Error("Normal and Fast delivery offers need a positive fee.");
   if(deliveryWindow.length<3)throw new Error("Enter an estimated delivery time for every offer.");
   deliveryOffers.push({serviceLevel:level,country:"Nigeria",scope,states:scope==="states"?states:[],lgas,feeKobo,deliveryWindow,enabled:true});
  }
  if(["free","normal","fast"].some(level=>deliveryOffers.filter(x=>x.serviceLevel===level).length>5))throw new Error("You can save up to five offers for each delivery service.");
  const payload={state:String(v.state).trim(),city:String(v.city).trim(),stockLocation:String(v.stockLocation).trim(),dispatchPoint:String(v.dispatchPoint).trim(),unitPrice:String(v.unitPrice).trim(),stockQuantity:Number(v.stockQuantity),isActive:true,freeShipping:v.freeShipping==="true",freeShippingCountry:String(v.freeShippingCountry||"Nigeria"),freeShippingScope:String(v.freeShippingScope||"none"),freeShippingStates:[...form.elements.freeShippingStates.selectedOptions].map(option=>option.value),freeShippingLgas,deliveryOffers};
  button.disabled=true;feedback.textContent="Saving product dispatch location…";
  const locationId=form.dataset.locationId;if(locationId)await api("/api/catalogue/products/"+encodeURIComponent(form.dataset.productId)+"/locations/"+encodeURIComponent(locationId),{method:"PATCH",body:JSON.stringify(payload)});else await api("/api/catalogue/products/"+encodeURIComponent(form.dataset.productId)+"/locations",{method:"POST",body:JSON.stringify(payload)});
  await loadCatalogueLocations(form.dataset.productId);
 }catch(error){feedback.textContent=error.message||"Could not save delivery offers.";}finally{button.disabled=false;}
});
async function loadCatalogue(){
 const target=$("#catalogueRecords");if(!target)return;
 await populateNigeriaSelects(document.querySelector("#viewContent"));
 await populateNigeriaSelects(document.querySelector("#viewContent"));
 try{const data=await api("/api/catalogue/products");const products=data.products||[];$("#catalogueCount").textContent=products.length+" records";
 if(!products.length){target.innerHTML='<div class="empty-state">No products have been added yet. Create the first product draft above.</div>';return;}
 const isAdmin=currentUser&&currentUser.roles.includes("super_admin");
 target.innerHTML=products.map(p=>{
  const status=p.workflowStatus;
  let actions=status==="archived"?"":'<button class="secondary-button" data-catalogue-edit="'+esc(p.id)+'">Edit product</button>';
  if(["draft","rejected"].includes(status))actions+='<button class="secondary-button" data-catalogue-action="submit" data-product-id="'+esc(p.id)+'">Submit for review</button>';
  if(isAdmin&&status==="pending_review")actions+='<button class="primary-button" data-catalogue-action="approve" data-product-id="'+esc(p.id)+'">Approve & verify</button><button class="secondary-button" data-catalogue-action="reject" data-product-id="'+esc(p.id)+'">Reject</button>';
  if(isAdmin&&status==="approved")actions+='<button class="primary-button" data-catalogue-action="publish" data-product-id="'+esc(p.id)+'">Publish</button>';
  if(isAdmin&&p.isPublished)actions+='<button class="secondary-button" data-catalogue-action="unpublish" data-product-id="'+esc(p.id)+'">Unpublish</button>';
  if(isAdmin&&status!=="archived")actions+='<button class="secondary-button" data-catalogue-action="archive" data-product-id="'+esc(p.id)+'">Archive</button>';
  if(isAdmin)actions+='<button class="secondary-button" data-catalogue-delete="'+esc(p.id)+'">Delete unused record</button>';
  const stockQuantity=Number(p.stockQuantity||0);const stockAction='<button class="secondary-button" data-catalogue-stock="'+esc(p.id)+'" data-stock-quantity="'+stockQuantity+'">Update stock</button>';
  return '<article class="catalogue-row"><div><b>'+esc(p.name)+'</b><small>'+esc(p.category)+' · '+esc(status.replaceAll("_"," "))+(p.verified?' · Verified':'')+(p.paymentEnabled?' · Pay Now enabled':' · Payment disabled')+' · '+stockQuantity+' available · '+(stockQuantity>0?'In stock':'Out of stock')+'</small><p>'+esc(p.description)+'</p>'+(p.originState?'<small>Product origin: '+esc(p.originState)+'</small>':'')+(p.sellerType==="b2b_partner"?'<small>Supplier: '+esc(p.supplierBusinessName||"Approved B2B partner")+'</small>':'')+'<div class="catalogue-actions">'+stockAction+actions+'<button class="secondary-button" data-catalogue-locations="'+esc(p.id)+'">Manage dispatch locations</button></div><div class="catalogue-location-panel" data-product-locations="'+esc(p.id)+'" hidden></div></div><div class="catalogue-media-count">'+p.imageUrls.length+' / 3 images<br>'+(p.videoUrl?'Video added':'No video')+'</div></article>';
 }).join("");
 }catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'</div>';$("#catalogueCount").textContent="Unavailable";}
}
document.addEventListener("change",event=>{
 const form=event.target.closest("#catalogueProductForm");if(!form)return;
 if(event.target.name==="sellerType"){const supplier=form.elements.supplierBusinessName;const required=event.target.value==="b2b_partner";supplier.required=required;const label=supplier.closest("label");if(label){let marker=label.querySelector(".catalogue-required-star");if(required&&!marker){marker=document.createElement("span");marker.className="catalogue-required-star";marker.setAttribute("aria-hidden","true");marker.textContent="*";label.insertBefore(marker,supplier);}else if(!required&&marker)marker.remove();}}
 const urls=["image1","image2","image3"].map(n=>form.elements[n].value.trim()).filter(Boolean);
 const preview=$("#catalogueImagePreviews");
 preview.innerHTML=urls.length?urls.map(url=>'<div class="media-thumb"><img src="'+esc(url)+'" alt="Product image preview" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.textContent=\'Preview unavailable\'"></div>').join(""):'<span class="media-empty">Image previews will appear here.</span>';
 if(event.target.name==="videoUrl"){const v=event.target.value.trim();$("#catalogueVideoPreview").innerHTML=v?'<a href="'+esc(v)+'" target="_blank" rel="noopener noreferrer">Open video link to verify it</a>':'Video link preview will appear here.';}
});
document.addEventListener("change",event=>{
 const form=event.target.closest("form[data-support-comms-create]");if(!form||event.target.name!=="channel")return;
 const direction=form.elements.direction;
 if(event.target.value==="internal_note"){direction.value="internal";direction.disabled=true;}
 else{direction.disabled=false;if(direction.value==="internal")direction.value="outbound";}
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("[data-support-comms-load]");if(!button)return;
 const id=button.dataset.supportCommsLoad,list=document.querySelector('[data-support-comms-list="'+CSS.escape(id)+'"]');
 if(!list)return;button.disabled=true;list.textContent="Loading communication history…";
 try{const result=await api("/api/crm/support-tickets/"+encodeURIComponent(id)+"/communications");
 list.innerHTML=(result.communications||[]).length?result.communications.map(x=>'<article class="support-comms-entry"><b>'+esc(x.channel.replaceAll("_"," "))+' · '+esc(x.direction)+'</b>'+(x.subject?'<p>'+esc(x.subject)+'</p>':'')+'<p>'+esc(x.message)+'</p><small>'+esc(new Date(x.occurredAt).toLocaleString())+'</small></article>').join(""):'<p class="empty-state">No communication history yet.</p>';}
 catch(error){list.textContent=error.message||"Could not load history.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-support-comms-create]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),data=Object.fromEntries(new FormData(form).entries());
 if(data.channel==="internal_note")data.direction="internal";
 data.subject=data.subject.trim()||null;data.occurredAt=data.occurredAt?new Date(data.occurredAt).toISOString():null;
 button.disabled=true;
 try{await api("/api/crm/support-tickets/"+encodeURIComponent(form.dataset.ticketId)+"/communications",{method:"POST",body:JSON.stringify(data)});
 form.elements.message.value="";if(feedback)feedback.textContent="Communication record saved.";
 const list=document.querySelector('[data-support-comms-list="'+CSS.escape(form.dataset.ticketId)+'"]');
 const result=await api("/api/crm/support-tickets/"+encodeURIComponent(form.dataset.ticketId)+"/communications");
 if(list)list.innerHTML=(result.communications||[]).map(x=>'<article class="support-comms-entry"><b>'+esc(x.channel.replaceAll("_"," "))+' · '+esc(x.direction)+'</b>'+(x.subject?'<p>'+esc(x.subject)+'</p>':'')+'<p>'+esc(x.message)+'</p><small>'+esc(new Date(x.occurredAt).toLocaleString())+'</small></article>').join("")||'<p class="empty-state">No communication history yet.</p>';
 }catch(error){if(feedback)feedback.textContent=error.message||"Could not save communication record.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-support-feedback-create]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),data=Object.fromEntries(new FormData(form).entries());
 data.rating=Number(data.rating);data.comment=data.comment.trim()||null;button.disabled=true;
 try{await api("/api/crm/support-tickets/"+encodeURIComponent(form.dataset.ticketId)+"/feedback",{method:"POST",body:JSON.stringify(data)});if(feedback)feedback.textContent="Customer feedback recorded.";form.querySelectorAll("input,select,textarea,button").forEach(x=>x.disabled=true);}
 catch(error){if(feedback)feedback.textContent=error.message||"Could not record feedback.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-support-ticket-create]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),data=Object.fromEntries(new FormData(form).entries());
 data.customerEmail=data.customerEmail||null;data.customerPhone=data.customerPhone||null;button.disabled=true;
 try{await api("/api/crm/support-tickets",{method:"POST",body:JSON.stringify(data)});if(feedback)feedback.textContent="Support ticket created.";await loadOperationalModule("crm");}
 catch(error){if(feedback)feedback.textContent=error.message||"Could not create support ticket.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-support-ticket-update]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),data=Object.fromEntries(new FormData(form).entries());
 data.resolution=data.resolution.trim()||null;button.disabled=true;
 try{await api("/api/crm/support-tickets/"+encodeURIComponent(form.dataset.ticketId),{method:"PATCH",body:JSON.stringify(data)});if(feedback)feedback.textContent="Ticket updated.";}
 catch(error){if(feedback)feedback.textContent=error.message||"Could not update ticket.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(form.id!=="catalogueProductForm")return;event.preventDefault();
 const feedback=$("#catalogueFeedback");feedback.textContent="Saving product draft…";
 const v=Object.fromEntries(new FormData(form));
 const imageUrls=[v.image1,v.image2,v.image3].map(x=>String(x||"").trim()).filter(Boolean);
 const payload={category:v.category,name:String(v.name).trim(),description:String(v.description).trim(),sellerType:v.sellerType||"arftech_direct",supplierBusinessName:String(v.supplierBusinessName||"").trim(),originState:String(v.originState||"").trim(),imageUrls,videoUrl:String(v.videoUrl||"").trim(),brochureUrl:String(v.brochureUrl||"").trim(),stockQuantity:Number(v.stockQuantity)};
 if(v.price)payload.price=String(v.price).trim();
 try{
  if(editingCatalogueProductId){
   await api("/api/catalogue/products/"+encodeURIComponent(editingCatalogueProductId),{method:"PATCH",body:JSON.stringify(payload)});
   feedback.textContent="Draft updated. Submit it for review when ready.";
  }else{
   const created=await api("/api/catalogue/products",{method:"POST",body:JSON.stringify(payload)});
   const productId=created.product?.id;
   if(currentUser?.roles?.includes("super_admin")&&productId){
    try{
     await api("/api/catalogue/products/"+encodeURIComponent(productId)+"/submit",{method:"POST",body:JSON.stringify({})});
     await api("/api/catalogue/products/"+encodeURIComponent(productId)+"/approve",{method:"POST",body:JSON.stringify({})});
     await api("/api/catalogue/products/"+encodeURIComponent(productId)+"/publish",{method:"POST",body:JSON.stringify({})});
     feedback.textContent="Product published successfully. It is now eligible to appear in the public store.";
    }catch(workflowError){
     feedback.textContent="Product draft saved, but the publishing steps did not all complete. Open Product records to continue: "+workflowError.message;
    }
   }else{
    feedback.textContent="Product draft saved. Submit it for review when ready.";
   }
  }
  form.reset();editingCatalogueProductId=null;$("#catalogueSaveButton").textContent="Save product draft";$("#cancelCatalogueEdit").hidden=true;$("#catalogueImagePreviews").innerHTML='<span class="media-empty">Image previews will appear here.</span>';$("#catalogueVideoPreview").textContent="Video link preview will appear here.";await loadCatalogue();
 }
 catch(error){feedback.textContent=error.message;}
});
document.addEventListener("click",async event=>{
 const cancel=event.target.closest("#cancelCatalogueEdit");
 if(cancel){const form=$("#catalogueProductForm");form.reset();form.elements.stockQuantity.disabled=false;delete form.dataset.richStockQuantity;editingCatalogueProductId=null;$("#catalogueSaveButton").textContent="Save product draft";cancel.hidden=true;$("#catalogueFeedback").textContent="Editing cancelled.";$("#catalogueImagePreviews").innerHTML='<span class="media-empty">Image previews will appear here.</span>';$("#catalogueVideoPreview").textContent="Video link preview will appear here.";return;}
 const edit=event.target.closest("[data-catalogue-edit]");
 if(edit){
  try{const data=await api("/api/catalogue/products");const product=(data.products||[]).find(item=>item.id===edit.dataset.catalogueEdit);if(!product)throw new Error("Product record not found. Refresh and try again.");
   const form=$("#catalogueProductForm");editingCatalogueProductId=product.id;form.dataset.richStockQuantity=String(product.stockQuantity??0);form.elements.category.value=product.category;form.elements.sellerType.value=product.sellerType||"arftech_direct";form.elements.supplierBusinessName.value=product.supplierBusinessName||"";form.elements.originState.value=product.originState||"";form.elements.name.value=product.name;form.elements.description.value=product.description;form.elements.price.value=product.price||"";form.elements.stockQuantity.value=String(product.stockQuantity??0);form.elements.stockQuantity.disabled=true;
   ["image1","image2","image3"].forEach((name,index)=>form.elements[name].value=product.imageUrls[index]||"");form.elements.videoUrl.value=product.videoUrl||"";form.elements.brochureUrl.value=product.brochureUrl||"";
   $("#catalogueSaveButton").textContent="Save product changes";$("#cancelCatalogueEdit").hidden=false;$("#catalogueFeedback").textContent="Editing product details. Saving returns it to draft for review; stock quantity is preserved. Use Update stock to change quantity.";
   form.querySelectorAll("input[name^=image],input[name=videoUrl]").forEach(input=>input.dispatchEvent(new Event("change",{bubbles:true})));form.scrollIntoView({behavior:"smooth",block:"start"});
  }catch(error){alert(error.message);}return;
 }
 if(event.target.closest("#refreshCatalogue")){loadCatalogue();return;}
 const locationEdit=event.target.closest("[data-location-edit]");if(locationEdit){try{const form=locationEdit.closest(".catalogue-location-panel").querySelector(".catalogue-location-form");const data=await api("/api/catalogue/products/"+encodeURIComponent(locationEdit.dataset.productId)+"/locations");const item=(data.locations||[]).find(x=>x.id===locationEdit.dataset.locationEdit);if(!item)throw new Error("Location record not found.");form.dataset.locationId=item.id;form.elements.state.value=item.state;form.elements.state.dispatchEvent(new Event("change",{bubbles:true}));setTimeout(()=>{form.elements.city.value=item.city;},100);form.elements.stockLocation.value=item.stockLocation;form.elements.dispatchPoint.value=item.dispatchPoint;form.elements.unitPrice.value=item.unitPrice;form.elements.stockQuantity.value=item.stockQuantity;form.elements.freeShipping.value=String(item.freeShipping);form.elements.freeShippingCountry.value=item.freeShippingCountry||"Nigeria";form.elements.freeShippingScope.value=item.freeShippingScope||"none";[...form.elements.freeShippingStates.options].forEach(option=>option.selected=(item.freeShippingStates||[]).includes(option.value));form.elements.freeShippingStates.dispatchEvent(new Event("change",{bubbles:true}));const selectedLgas=Object.entries(item.freeShippingLgas||{}).flatMap(([state,lgas])=>lgas.map(lga=>state+"::"+lga));[...form.elements.freeShippingLgas.options].forEach(option=>option.selected=selectedLgas.includes(option.value));form.elements.freeShipping.dispatchEvent(new Event("change",{bubbles:true}));form.querySelectorAll("[data-delivery-offer-list]").forEach(list=>list.innerHTML="");(item.deliveryOffers||[]).forEach(offer=>addDeliveryOfferRow(form,offer.serviceLevel,offer));form.querySelector("[data-location-form-title]").textContent="Edit dispatch location";form.querySelector('button[type="submit"]').textContent="Update location";form.querySelector("[data-location-cancel]").hidden=false;}catch(error){alert(error.message);}return;}
 const locationCancel=event.target.closest("[data-location-cancel]");if(locationCancel){const form=locationCancel.closest("form");form.reset();delete form.dataset.locationId;form.querySelector("[data-location-form-title]").textContent="Add dispatch location";form.querySelector('button[type="submit"]').textContent="Save product location";locationCancel.hidden=true;return;}
 const locationDelete=event.target.closest("[data-location-delete]");if(locationDelete){if(!confirm("Delete this dispatch location? Locations with reservation history cannot be deleted."))return;locationDelete.disabled=true;try{await api("/api/catalogue/products/"+encodeURIComponent(locationDelete.dataset.productId)+"/locations/"+encodeURIComponent(locationDelete.dataset.locationDelete),{method:"DELETE"});await loadCatalogueLocations(locationDelete.dataset.productId);}catch(error){alert(error.message);locationDelete.disabled=false;}return;}
 const productDelete=event.target.closest("[data-catalogue-delete]");if(productDelete){if(!confirm("Permanently delete this unused product record? Products with locations, enquiries, reservations or orders cannot be deleted; archive those instead."))return;productDelete.disabled=true;try{await api("/api/catalogue/products/"+encodeURIComponent(productDelete.dataset.catalogueDelete),{method:"DELETE"});await loadCatalogue();}catch(error){alert(error.message);productDelete.disabled=false;}return;}
 const stockButton=event.target.closest("[data-catalogue-stock]");
 if(stockButton){
  const entered=prompt("Enter the verified quantity currently available:",stockButton.dataset.stockQuantity||"0");
  if(entered===null)return;
  const quantity=Number(entered);
  if(!Number.isSafeInteger(quantity)||quantity<0||quantity>100000000){alert("Enter a whole number from 0 to 100,000,000.");return;}
  stockButton.disabled=true;
  try{await api("/api/catalogue/products/"+encodeURIComponent(stockButton.dataset.catalogueStock)+"/stock",{method:"PATCH",body:JSON.stringify({stockQuantity:quantity})});await loadCatalogue();}
  catch(error){alert(error.message);stockButton.disabled=false;}
  return;
 }
 const button=event.target.closest("[data-catalogue-action]");if(!button)return;
 const action=button.dataset.catalogueAction,id=button.dataset.productId;if(!id)return;
 let note="";
 if(action==="reject"){note=prompt("Enter the reason for rejecting this product:")||"";if(note.trim().length<3)return;}
 if(!confirm(action==="publish"?"Publish this approved product to the public catalogue?":action==="approve"?"Approve and verify this product?":action==="unpublish"?"Remove this product from the public catalogue?":action==="archive"?"Archive this product? It will be removed from the public catalogue. Existing order and audit history will be retained.":action==="reject"?"Reject this product?":"Submit this product for administrator review?"))return;
 button.disabled=true;
 try{await api("/api/catalogue/products/"+encodeURIComponent(id)+"/"+action,{method:"POST",body:JSON.stringify(note?{note}:{})});await loadCatalogue();}
 catch(error){alert(error.message);button.disabled=false;}
});


const digitalServiceLabels={
 NIN_VERIFICATION:"NIN verification", BVN_VERIFICATION:"BVN verification",
 NIN_MODIFICATION:"NIN modification", BVN_MODIFICATION:"BVN modification",
 TIN_SERVICES:"TIN services", CAC_SERVICES:"CAC services", NABTEB_PIN:"NABTEB PIN",
 MTN_AIRTIME:"MTN airtime", AIRTEL_AIRTIME:"Airtel airtime", GLO_AIRTIME:"Glo airtime", NINE_MOBILE_AIRTIME:"9mobile airtime"
};
const nairaFromKobo=value=>(Number(value||0)/100).toLocaleString("en-NG",{style:"currency",currency:"NGN",minimumFractionDigits:2});
function supplierCatalogueQualityIssues(name,code,amount,category){
 const issues=[];
 if(String(category||"").toLowerCase().includes("data")){
  const capacity=value=>{const match=String(value||"").match(/(\d+(?:\.\d+)?)\s*(gb|mb)\b/i);return match?{value:Number(match[1]),unit:match[2].toLowerCase()}:null;};
  const named=capacity(name),coded=capacity(code);
  if(named&&coded&&named.unit===coded.unit&&named.value!==coded.value)issues.push("Plan capacity in item name differs from supplier code");
 }
 const namedPrice=String(name||"").match(/(?:₦|\bN\s*)([\d,]+(?:\.\d{1,2})?)/i);
 const supplierPrice=Number(amount);
 if(namedPrice&&Number.isFinite(supplierPrice)){
  const stated=Number(namedPrice[1].replace(/,/g,""));
  if(Number.isFinite(stated)&&Math.abs(stated-supplierPrice)>0.009)issues.push("Price stated in item name differs from supplier price");
 }
 return issues;
}
function digitalActivationView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">DIGITAL SERVICES · STAFF WORKFLOW</div><h2>Request service activation</h2><p class="panel-sub">Staff can request activation only after provider readiness and category pricing are approved. Final activation remains with the Admin approval queue.</p></div><button class="primary-button" id="refreshDigitalActivation" type="button">Refresh services</button></div><section class="panel"><h3>Airtime and data services</h3><div id="digitalActivationRows" class="directory-wrap"><div class="empty-state">Loading eligible services…</div></div></section><p class="note">This workspace cannot verify providers, change prices, approve requests or activate services. Those controls remain restricted to super administrators.</p>';
}
async function loadDigitalActivationCatalog(){
 const target=$("#digitalActivationRows");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading service readiness…</div>';
 try{
  const data=await api("/api/admin/service-activation-catalog");
  const rows=Array.isArray(data.services)?data.services:[];
  target.innerHTML=rows.length?'<div class="pricing-version-list">'+rows.map(service=>{
   const status=String(service.status||"disabled");
   const readiness=String(service.provider_readiness_status||"unverified");
   const categoryReady=service.category_status==="approved";
   const eligible=status==="disabled"&&readiness==="verified"&&categoryReady;
   const action=eligible?'<button type="button" class="small-button" data-request-service-activation="'+esc(service.service_code)+'">Request activation</button>':status==="pending"?'<span class="pricing-status pending">AWAITING ADMIN APPROVAL</span>':status==="active"?'<span class="pricing-status approved">ACTIVE</span>':'<span class="muted-text">Not eligible for activation request</span>';
   return '<article class="pricing-version"><div class="pricing-version-head"><div><b>'+esc(service.display_name)+'</b><small>'+esc(service.service_code)+' · '+esc(service.category_code)+'</small></div><span class="pricing-status '+esc(status)+'">'+esc(status.toUpperCase())+'</span></div><div class="pricing-numbers"><div><small>Provider readiness</small><b>'+esc(readiness.replaceAll("_"," ")) +'</b></div><div><small>Category approval</small><b>'+(categoryReady?"Approved":"Not approved")+'</b></div></div><div class="form-actions">'+action+'</div></article>';
  }).join("")+'</div>':'<div class="empty-state">No digital services are configured.</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Digital service activation list unavailable: '+esc(error.message)+'</div>';}
}
document.addEventListener("click",event=>{if(event.target.closest("#refreshDigitalActivation"))loadDigitalActivationCatalog();});


function identityPrintingPricesView(){
 if(!(currentUser&&currentUser.roles.some(role=>["staff","super_admin"].includes(role))))return '<section class="panel"><h2>Restricted access</h2><p class="panel-sub">Staff access is required to manage NIN and BVN printing markup.</p></section>';
 const admin=currentUser.roles.includes("super_admin");
 return '<div class="admin-toolbar"><div><div class="eyebrow">IDENTITY SELF-SERVICE · OPTION-LEVEL PRICING</div><h2>NIN & BVN Printing Prices</h2><p class="panel-sub">Each verified printout option has its own supplier cost and approved markup percentage. Supplier-cost changes recalculate the customer price using the existing approved markup.</p></div><button class="primary-button" id="refreshIdentityPrintingPrices" type="button">Refresh catalogue</button></div>'+
 (admin?'<section class="panel"><div class="admin-toolbar"><div><h3>Arewa Smart live slip prices</h3><p class="panel-sub">Read-only check of the authenticated Arewa account catalogue (S701–S708). This does not save costs or publish customer prices.</p></div><button class="small-button" id="checkArewaSlipPrices" type="button">Check Arewa Slip Prices</button></div><div id="arewaSlipPriceResults" class="directory-wrap"><div class="empty-state">Not checked in this session.</div></div></section>':'')+
 (admin?'<section class="panel"><h3>Add a provider-documented printout option</h3><p class="panel-sub">Add only an option whose exact provider code and description have been checked against official Arewa Smart evidence. New options remain unavailable until separately verified.</p><form id="identityPrintingOptionCreate" class="admin-form"><label>Service family<select name="serviceFamily" required><option value="NIN">NIN</option><option value="BVN">BVN</option></select></label><label>Provider field code<input name="providerFieldCode" required maxlength="40" placeholder="Exact provider code"></label><label>Option name<input name="displayName" required maxlength="120" placeholder="Provider option name"></label><label>Official evidence URL<input name="evidenceReference" type="url" required placeholder="https://..."></label><label>Description<input name="description" maxlength="500" placeholder="Optional details"></label><button class="primary-button" type="submit">Add unverified option</button><span class="form-feedback" role="status"></span></form></section>':'')+
 '<section class="panel"><div id="identityPrintingOptionsRows" class="directory-wrap"><div class="empty-state">Loading verified NIN and BVN printout options…</div></div></section>'+
 '<section class="panel"><h3>Proposal and pricing history</h3><div id="identityPrintingPriceRows" class="directory-wrap"><div class="empty-state">Loading option pricing history…</div></div></section>'+
 '<p class="note">Markup proposals require independent Super Admin approval. Supplier cost and provider evidence are separate from ARFTECH markup. Price approval does not activate Arewa Smart transactions or enable customer printing.</p>';
}
async function loadIdentityPrintingPrices(){
 const target=$("#identityPrintingOptionsRows"),history=$("#identityPrintingPriceRows");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading printing options…</div>';
 try{
  const data=await api("/api/admin/identity-printing-options");
  const options=Array.isArray(data.options)?data.options:[];
  target.innerHTML=options.length?'<div class="pricing-version-list">'+options.map(option=>{
   const cost=option.supplier_cost_kobo==null?null:Number(option.supplier_cost_kobo);
   const markup=option.approved_markup_percent==null?null:Number(option.approved_markup_percent);
   const calculated=option.calculated_customer_price_kobo==null?null:Number(option.calculated_customer_price_kobo);
   const status=String(option.provider_status||"unverified");
   const admin=currentUser?.roles?.includes("super_admin");
   return '<article class="pricing-version"><div class="pricing-version-head"><div><b>'+esc(option.display_name)+'</b><small>'+esc(option.service_family)+' · Provider code: '+esc(option.provider_field_code)+'</small></div><span class="pricing-status '+esc(status)+'">'+esc(status.toUpperCase())+'</span></div><div class="pricing-numbers"><div><small>Supplier cost</small><b>'+(admin?(cost===null?"Not set":"₦"+(cost/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})):(option.supplier_cost_verified?"Verified (restricted)":"Not verified"))+'</b></div><div><small>Approved markup</small><b>'+(markup===null?"Not approved":markup.toFixed(3)+"%")+'</b></div><div><small>Calculated customer price</small><b>'+(calculated===null?"Not published":"₦"+(calculated/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2}))+'</b></div><div><small>Availability</small><b>'+(option.is_available?"Available":"Unavailable")+'</b></div></div>'+
   (status==="unverified"&&admin?'<div class="button-row"><button type="button" class="small-button" data-identity-provider-decision="verify" data-option-id="'+esc(option.id)+'">Verify provider option</button><button type="button" class="small-button" data-identity-provider-decision="reject" data-option-id="'+esc(option.id)+'">Reject option</button></div>':'')+
   (option.pending_markup_percent!=null?'<p class="note">Pending markup proposal: '+Number(option.pending_markup_percent).toFixed(3)+'%. Awaiting independent Admin decision.</p>'+(admin?'<div class="button-row"><button type="button" class="small-button" data-identity-markup-decision="approve" data-proposal-id="'+esc(option.pending_proposal_id)+'">Approve markup</button><button type="button" class="small-button" data-identity-markup-decision="reject" data-proposal-id="'+esc(option.pending_proposal_id)+'">Reject markup</button></div>':'<p class="note">Admin decision required.</p>'):'')+
   (status==="verified"&&(admin?cost!==null:option.supplier_cost_verified===true)?'<form class="admin-form" data-identity-option-markup="'+esc(option.id)+'"><label>Proposed markup (%)<input name="markupPercent" type="number" min="0" max="500" step="0.001" required placeholder="Enter percentage"></label><button class="primary-button" type="submit">Submit markup for Admin approval</button><span class="form-feedback" role="status"></span></form>':'<p class="note">Markup proposal becomes available after provider option and supplier cost are verified.</p>')+
   (admin&&status==="verified"?'<form class="admin-form" data-identity-option-cost="'+esc(option.id)+'"><label>Verified supplier cost (₦)<input name="supplierCostNaira" type="number" min="0.01" step="0.01" required placeholder="Supplier cost"></label><label>Evidence URL<input name="evidenceReference" type="url" required placeholder="Official evidence"></label><button class="small-button" type="submit">Record verified supplier cost</button><span class="form-feedback" role="status"></span></form>':'')+
   '</article>';
  }).join("")+'</div>':'<div class="empty-state">No NIN or BVN printout options have been added and provider-verified yet. The generic family-wide price fields have been replaced. Add only options supported by official provider evidence; no guessed codes or prices will be used.</div>';
  if(history){
   if(!options.length){history.innerHTML='<div class="empty-state">No option-specific pricing history yet.</div>';}
   else{
    const historyRows=await Promise.all(options.map(async option=>{
     try{return {option,entry:await api("/api/admin/identity-printing-options/"+encodeURIComponent(option.id)+"/history")};}
     catch(error){return {option,error};}
    }));
    history.innerHTML=historyRows.map(({option,entry,error})=>{
     if(error)return '<article class="pricing-version"><b>'+esc(option.display_name)+'</b><p class="note">History unavailable: '+esc(error.message)+'</p></article>';
     const money=value=>"₦"+(Number(value)/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
     const audit=Array.isArray(entry.audit)?entry.audit:[];
     const proposals=Array.isArray(entry.proposals)?entry.proposals:[];
     const auditHtml=audit.length?audit.map(item=>{
      const details=[];
      if(currentUser?.roles?.includes("super_admin")&&item.supplier_cost_kobo!=null)details.push("Supplier cost "+money(item.supplier_cost_kobo));
      if(item.markup_percent!=null)details.push(Number(item.markup_percent).toFixed(3)+"% markup");
      if(item.calculated_customer_price_kobo!=null)details.push("Customer price "+money(item.calculated_customer_price_kobo));
      return '<li><b>'+esc(String(item.event_type||"event").replaceAll("_"," "))+'</b> · '+esc(item.created_at?new Date(item.created_at).toLocaleString("en-NG"):"—")+'<br><span class="muted-text">'+esc(details.join(" · ")||item.reason||"Recorded")+'</span><br><small>'+esc(item.actor_subject||"—")+'</small></li>';
     }).join(""):'<li class="muted-text">No audit events recorded.</li>';
     const proposalHtml=proposals.length?proposals.map(item=>'<li><b>'+Number(item.proposed_markup_percent).toFixed(3)+'%</b> · '+esc(String(item.status||"pending").toUpperCase())+' · proposed by '+esc(item.proposed_by||"—")+(item.decided_by?' · decided by '+esc(item.decided_by):"")+(item.decision_reason?' · '+esc(item.decision_reason):"")+'</li>').join(""):'<li class="muted-text">No markup proposals recorded.</li>';
     return '<article class="pricing-version"><div class="pricing-version-head"><b>'+esc(option.display_name)+'</b><small>'+esc(option.service_family)+' · '+esc(option.provider_field_code)+'</small></div><div class="pricing-numbers"><div><small>Markup proposals</small><b>'+proposals.length+'</b></div><div><small>Audit events</small><b>'+audit.length+'</b></div></div><details><summary>View pricing and approval history</summary><h4>Markup proposals</h4><ul>'+proposalHtml+'</ul><h4>Audit trail</h4><ul>'+auditHtml+'</ul></details></article>';
    }).join("");
   }
  }
 }catch(error){target.innerHTML='<div class="empty-state">Printing option catalogue unavailable: '+esc(error.message)+'</div>';}
}
document.addEventListener("click",async event=>{
 const arewaCheck=event.target.closest("#checkArewaSlipPrices");
 if(arewaCheck){
  const target=$("#arewaSlipPriceResults");if(!target)return;
  arewaCheck.disabled=true;arewaCheck.textContent="Checking…";target.innerHTML='<div class="empty-state">Requesting the live Arewa Smart slip catalogue…</div>';
  try{
   const data=await api("/api/admin/provider-accounts/arewa-slips");
   const slips=Array.isArray(data.slips)?data.slips:[];
   const money=value=>value==null?"Not supplied":"₦"+Number(value).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
   target.innerHTML='<div class="directory-heading"><b>'+esc(data.provider||"Arewa Smart")+' · '+esc(data.status||"unknown")+'</b><small>Checked '+esc(data.checkedAt?new Date(data.checkedAt).toLocaleString("en-NG"):"just now")+'</small></div>'+(slips.length?'<div class="table-wrap"><table><thead><tr><th>Field code</th><th>Slip option</th><th>Category</th><th>Account price</th><th>Provider status</th></tr></thead><tbody>'+slips.map(row=>'<tr><td>'+esc(row.code)+'</td><td>'+esc(row.name||"—")+'</td><td>'+esc(row.category||"—")+'</td><td>'+money(row.supplierCostNaira)+'</td><td>'+esc(row.providerStatus||"unknown")+'</td></tr>').join("")+'</tbody></table></div>':'<div class="empty-state">No recognised S701–S708 slip rows were returned. Confirm the provider response shape before recording any supplier costs.</div>')+'<p class="note">'+esc(data.note||"Read-only provider catalogue. No supplier costs or customer prices were changed.")+'</p>';
  }catch(error){target.innerHTML='<div class="empty-state">Arewa slip price check failed: '+esc(error.message)+'. Sign in to the Command Centre as Super Admin and retry.</div>';}
  finally{arewaCheck.disabled=false;arewaCheck.textContent="Check Arewa Slip Prices";}
  return;
 }
 if(event.target.closest("#refreshIdentityPrintingPrices")){loadIdentityPrintingPrices();return;}
 const provider=event.target.closest("[data-identity-provider-decision]");
 if(provider){
  const reason=prompt("Enter the provider review reason (at least 10 characters):");if(reason===null)return;
  if(reason.trim().length<10){alert("A reason of at least 10 characters is required.");return;}
  provider.disabled=true;
  try{await api("/api/admin/identity-printing-options/"+encodeURIComponent(provider.dataset.optionId)+"/provider-decision",{method:"POST",body:JSON.stringify({decision:provider.dataset.identityProviderDecision,reason:reason.trim()})});await loadIdentityPrintingPrices();}
  catch(error){alert("Provider review failed: "+error.message);provider.disabled=false;}return;
 }
 const markup=event.target.closest("[data-identity-markup-decision]");
 if(markup){
  const reason=prompt("Enter the markup decision reason (at least 10 characters):");if(reason===null)return;
  if(reason.trim().length<10){alert("A reason of at least 10 characters is required.");return;}
  markup.disabled=true;
  try{await api("/api/admin/identity-printing-options/markup/"+encodeURIComponent(markup.dataset.proposalId)+"/decision",{method:"POST",body:JSON.stringify({decision:markup.dataset.identityMarkupDecision,reason:reason.trim()})});await loadIdentityPrintingPrices();await loadIdentityPrintingMarkupApprovals();}
  catch(error){alert("Markup decision failed: "+error.message);markup.disabled=false;}return;
 }
});
document.addEventListener("submit",async event=>{
 const create=event.target.closest("#identityPrintingOptionCreate");
 if(create){
  event.preventDefault();const feedback=create.querySelector(".form-feedback"),button=create.querySelector('button[type="submit"]');
  const values=new FormData(create);button.disabled=true;feedback.textContent="Adding unverified option…";
  try{await api("/api/admin/identity-printing-options",{method:"POST",body:JSON.stringify({serviceFamily:values.get("serviceFamily"),providerFieldCode:values.get("providerFieldCode"),displayName:values.get("displayName"),description:values.get("description"),evidenceReference:values.get("evidenceReference")})});create.reset();feedback.textContent="Option added as unavailable pending verification.";await loadIdentityPrintingPrices();}
  catch(error){feedback.textContent="Could not add option: "+error.message;button.disabled=false;}return;
 }
 const markupForm=event.target.closest("[data-identity-option-markup]");
 if(markupForm){
  event.preventDefault();const feedback=markupForm.querySelector(".form-feedback"),button=markupForm.querySelector('button[type="submit"]'),markup=Number(new FormData(markupForm).get("markupPercent"));
  if(!Number.isFinite(markup)||markup<0||markup>500){feedback.textContent="Enter a markup from 0% to 500%.";return;}
  button.disabled=true;feedback.textContent="Submitting markup proposal…";
  try{await api("/api/admin/identity-printing-options/"+encodeURIComponent(markupForm.dataset.identityOptionMarkup)+"/markup/propose",{method:"POST",body:JSON.stringify({markupPercent:markup})});feedback.textContent="Submitted for independent Admin approval.";markupForm.reset();await loadIdentityPrintingPrices();}
  catch(error){feedback.textContent="Proposal failed: "+error.message;button.disabled=false;}return;
 }
 const costForm=event.target.closest("[data-identity-option-cost]");
 if(costForm){
  event.preventDefault();const feedback=costForm.querySelector(".form-feedback"),button=costForm.querySelector('button[type="submit"]'),values=new FormData(costForm),naira=Number(values.get("supplierCostNaira"));
  if(!Number.isFinite(naira)||naira<=0){feedback.textContent="Enter a valid supplier cost.";return;}
  button.disabled=true;feedback.textContent="Recording evidence-backed cost…";
  try{await api("/api/admin/identity-printing-options/"+encodeURIComponent(costForm.dataset.identityOptionCost)+"/supplier-cost",{method:"POST",body:JSON.stringify({supplierCostKobo:Math.round(naira*100),evidenceReference:values.get("evidenceReference")})});feedback.textContent="Supplier cost updated; existing approved markup retained.";costForm.reset();await loadIdentityPrintingPrices();}
  catch(error){feedback.textContent="Cost update failed: "+error.message;button.disabled=false;}return;
 }
});
function digitalPricingView(){
 if(!(currentUser&&currentUser.roles.includes("super_admin")))return '<section class="panel"><h2>Restricted access</h2><p class="panel-sub">Digital service pricing is restricted to super administrators.</p></section>';
 return '<div class="admin-toolbar"><div><div class="eyebrow">DIGITAL SERVICES · SUPER ADMIN</div><h2>Digital Services Price List</h2><p class="panel-sub">Edit the markup for a service category, review the current setting and publish. Provider verification and service activation remain separate.</p></div><button class="primary-button" id="refreshDigitalPricing" type="button">Refresh price list</button></div>'+
 '<section class="panel"><div id="serviceCategoryRows" class="directory-wrap"><div class="empty-state">Loading the digital services price list…</div></div></section>'+
 '<section class="panel"><h3>Supplier catalogue reference</h3><p class="panel-sub">Read-only supplier costs and plan references; these are not customer prices.</p><div class="directory-heading"><div id="supplierCatalogueCheckedAt" class="muted-text">Not refreshed in this session.</div><div class="form-actions"><button class="small-button" id="downloadSupplierCatalogue" type="button" disabled>Download CSV</button><button class="small-button" id="refreshSupplierCatalogue" type="button">Refresh supplier catalogue</button></div></div><div id="supplierCatalogueRows" class="directory-wrap"><div class="empty-state">Refresh to retrieve supplier catalogue references.</div></div></section>'+
 (window.airtimeDataPricingPanel ? window.airtimeDataPricingPanel() : "")+
 '<p class="note">Only Super Admin can edit and publish markup. Publishing does not change provider readiness, service activation, wallet, checkout or payment settings.</p>';
}
let supplierCatalogueSnapshot = null;
function downloadSupplierCatalogueCsv(){
 if(!supplierCatalogueSnapshot||!Array.isArray(supplierCatalogueSnapshot.sources))return;
 const columns=["source","category","source_status","diagnostic_code","http_status","item_name","supplier_code","supplier_price_ngn","supplier_status","network"];
 const quote=value=>'"'+String(value??"").replace(/"/g,'""')+'"';
 const rows=[columns];
 for(const source of supplierCatalogueSnapshot.sources){
  const items=Array.isArray(source.items)?source.items:[];
  if(!items.length){rows.push([source.label,source.category,source.status,source.diagnosticCode,source.httpStatus,"","","","",""]);continue;}
  for(const item of items){
   rows.push([source.label,source.category,source.status,source.diagnosticCode,source.httpStatus,item.name||item.plan_name||item.plan||item.description||item.title||item.service||"",item.code||item.variation_code||item.bundle||item.data_id||item.serviceID||item.service_id||"",item.price??item.amount??item.variation_amount??item.cost??"",item.is_active===true?"Active":item.is_active===false?"Inactive":item.status||"",item.network||""]);
  }
 }
 const csv="\\uFEFF"+rows.map(row=>row.map(quote).join(",")).join("\\r\\n");
 const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});
 const url=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=url;anchor.download="arftech-arewa-supplier-catalogue-"+new Date(supplierCatalogueSnapshot.checkedAt||Date.now()).toISOString().slice(0,10)+".csv";document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
}
async function loadSupplierCatalogue(){
 const target=$("#supplierCatalogueRows"),checked=$("#supplierCatalogueCheckedAt");if(!target)return;
 target.innerHTML='<div class="empty-state">Reading supplier catalogue…</div>';
 try{
  const data=await api("/api/admin/supplier-catalogue");
  if(checked)checked.textContent="Last checked: "+new Date(data.checkedAt).toLocaleString("en-NG")+" · Read-only";
  supplierCatalogueSnapshot=data;
  const downloadButton=$("#downloadSupplierCatalogue");if(downloadButton)downloadButton.disabled=false;
  const sources=Array.isArray(data.sources)?data.sources:[];
  if(!sources.length){target.innerHTML='<div class="empty-state">No supplier catalogue sources returned.</div>';return;}
  const totalItems=sources.reduce((sum,source)=>sum+(Array.isArray(source.items)?source.items.length:0),0);
  target.innerHTML='<div class="note">Returned '+totalItems+' item(s) across '+sources.length+' supplier endpoints. The CSV export includes every row returned by the API, including empty or unavailable endpoint records.</div><div class="pricing-version-list">'+sources.map(source=>{
   const items=Array.isArray(source.items)?source.items:[];
   const status=String(source.status||"unavailable");
   const rows=items.map(item=>{
    const name=item.name||item.plan_name||item.plan||item.description||item.title||item.service||"Catalogue item";
    const code=item.code||item.variation_code||item.bundle||item.data_id||item.serviceID||item.service_id||"";
    const amount=item.price??item.amount??item.variation_amount??item.cost;
    const active=item.is_active===true?"Active":item.is_active===false?"Inactive":(item.status||"Supplier status not stated");
    const qualityIssues=supplierCatalogueQualityIssues(name,code,amount,source.category);
    const qualityNote=qualityIssues.length?'<div class="note" role="status"><b>Review required — possible catalogue mismatch</b><ul>'+qualityIssues.map(issue=>'<li>'+esc(issue)+'</li>').join("")+'</ul>Confirm the exact supplier variation before considering this item for customer pricing.</div>':"";
    return '<div class="pricing-numbers"><div><small>Item</small><b>'+esc(String(name))+'</b></div><div><small>Supplier code</small><b>'+esc(String(code||"—"))+'</b></div><div><small>Supplier price</small><b>'+esc(amount===undefined?"Not supplied":("₦"+Number(amount).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})))+'</b></div><div><small>Supplier status</small><b>'+esc(String(active))+'</b></div></div>'+qualityNote;
   }).join("");
   return '<article class="pricing-version"><div class="pricing-version-head"><div><b>'+esc(String(source.label||source.category||source.key))+'</b><small>'+esc(String(source.category||""))+' · '+items.length+' item(s)</small></div><span class="pricing-status '+esc(status)+'">'+esc(status.replaceAll("_"," ").toUpperCase())+'</span></div>'+(rows||'<div class="empty-state">'+(status==="available"?"No item rows were returned by this supplier endpoint.":"Supplier catalogue unavailable or not configured.")+'</div>')+'</article>';
  }).join("")+'</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Supplier catalogue unavailable: '+esc(error.message)+'</div>';if(checked)checked.textContent="Refresh failed.";}
}

const AREWA_PROVIDER_REVIEW_DEFAULTS = Object.freeze({
 "MTN_AIRTIME": { providerCode: "101", evidenceReference: "https://api.arewasmart.com.ng/docs/airtime" },
 "AIRTEL_AIRTIME": { providerCode: "100", evidenceReference: "https://api.arewasmart.com.ng/docs/airtime" },
 "GLO_AIRTIME": { providerCode: "102", evidenceReference: "https://api.arewasmart.com.ng/docs/airtime" },
 "NINE_MOBILE_AIRTIME": { providerCode: "103", evidenceReference: "https://api.arewasmart.com.ng/docs/airtime" },
 "MTN_DATA": { providerCode: "mtn-data", evidenceReference: "https://api.arewasmart.com.ng/docs/data" },
 "AIRTEL_DATA": { providerCode: "airtel-data", evidenceReference: "https://api.arewasmart.com.ng/docs/data" },
 "GLO_DATA": { providerCode: "glo-data", evidenceReference: "https://api.arewasmart.com.ng/docs/data" },
 "NINE_MOBILE_DATA": { providerCode: "etisalat-data", evidenceReference: "https://api.arewasmart.com.ng/docs/data" }
});

async function loadServiceCategories(){
 const target=$("#serviceCategoryRows");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading the digital services price list…</div>';
 try{
  const data=await api("/api/admin/service-categories");
  const categories=Array.isArray(data.categories)?data.categories:[];
  digitalServiceCategories=categories;
  target.innerHTML=categories.length?'<div class="pricing-version-list">'+categories.map(category=>{
   const services=Array.isArray(category.services)?category.services:[];
   const serviceRows=services.map(service=>{
    const costKobo=Number(service.provider_cost_kobo||0);
    const sellingKobo=service.customer_price_kobo===null||service.customer_price_kobo===undefined?null:Number(service.customer_price_kobo);
    const readiness=String(service.provider_readiness_status||"unverified");
    const providerReview=readiness==="pending_review"?'<div class="provider-review-panel"><div class="panel-sub"><b>Provider verification review</b> · Provider code: '+esc(service.provider_code||"Not configured")+' · Submitted: '+esc(service.provider_readiness_proposed_at?new Date(service.provider_readiness_proposed_at).toLocaleString("en-NG"):"Date not recorded")+'</div><div class="panel-sub">Evidence: '+(service.provider_evidence_reference?'<a href="'+esc(service.provider_evidence_reference)+'" target="_blank" rel="noopener noreferrer">Open submitted evidence</a>':'Not supplied')+'</div><div class="button-row"><button type="button" class="small-button" data-approve-provider-review="'+esc(service.service_code)+'">Verify provider</button><button type="button" class="small-button" data-reject-provider-review="'+esc(service.service_code)+'">Reject review</button></div><small class="panel-sub">Verification is a separate audited decision. It does not activate the service or enable customer purchases.</small></div>':"";
    const providerDefaults=AREWA_PROVIDER_REVIEW_DEFAULTS[service.service_code];
    const providerRequest=(readiness==="unverified"||readiness==="rejected")&&providerDefaults?'<div class="provider-review-panel"><div class="panel-sub">Provider verification has not been submitted. Confirm the configured Arewa Smart provider code and official documentation before submitting.</div><div class="button-row"><button type="button" class="small-button" data-request-provider-review="'+esc(service.service_code)+'" data-provider-code="'+esc(providerDefaults.providerCode)+'" data-evidence-reference="'+esc(providerDefaults.evidenceReference)+'">Submit provider for verification</button></div></div>':"";
    return '<article class="pricing-service-row"><div><b>'+esc(service.display_name)+'</b><small>'+esc(service.service_code)+' · '+esc(service.status)+' · Provider readiness: '+esc(readiness.replaceAll("_"," "))+'</small></div>'+providerRequest+providerReview+'<div class="pricing-numbers"><div><small>Published supplier cost</small><b>'+(costKobo>0?'₦'+(costKobo/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2}):'Not set')+'</b></div><div><small>Calculated customer price</small><b>'+(sellingKobo!==null?'₦'+(sellingKobo/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2}):'Not published')+'</b></div></div><form class="admin-form" data-service-cost-publish="'+esc(service.service_code)+'"><label>Supplier cost (₦)<input name="providerCostNaira" type="number" min="0.01" max="10000000" step="0.01" required value="'+(costKobo>0?(costKobo/100).toFixed(2):'')+'" placeholder="Enter verified supplier cost"></label><div class="form-actions"><button class="small-button" type="submit">Publish supplier cost</button><span class="form-feedback" role="status"></span></div></form></article>';
   }).join("");
   const identityCategory=["BVN_VERIFICATION","BVN_MODIFICATION","NIN_VERIFICATION","NIN_MODIFICATION"].includes(category.category_code);
   const proposalPending=category.proposed_markup_percent!==null&&category.proposed_markup_percent!==undefined&&category.proposed_by;
   const identityControls=identityCategory?(proposalPending
    ? '<div class="provider-review-panel"><b>Markup proposal awaiting approval</b><div class="pricing-numbers"><div><small>Proposed markup</small><b>'+esc(String(category.proposed_markup_percent))+'%</b></div><div><small>Proposed by</small><b>'+esc(category.proposed_by)+'</b></div><div><small>Submitted</small><b>'+esc(category.proposed_at?new Date(category.proposed_at).toLocaleString("en-NG"):"Not recorded")+'</b></div></div><button type="button" class="small-button" data-approve-identity-markup="'+esc(category.category_code)+'">Review and approve proposal</button><small class="panel-sub">Approval requires a different Super Admin, unless the configured sole-Super-Admin exception applies with a recorded reason.</small></div>'
    : '<form class="admin-form" data-identity-markup-proposal="'+esc(category.category_code)+'"><label>Proposed markup (%)<input name="markupPercent" type="number" min="0" max="500" step="0.01" required value="'+esc(String(category.markup_percent??0))+'"></label><div class="form-actions"><button class="primary-button" type="submit">Submit markup for approval</button><span class="form-feedback" role="status"></span></div></form>')
    : '<form class="admin-form" data-category-markup-publish="'+esc(category.category_code)+'"><label>Markup (%)<input name="markupPercent" type="number" min="0" max="500" step="0.01" required value="'+esc(String(category.markup_percent??0))+'"></label><div class="form-actions"><button class="primary-button" type="submit">Publish markup</button><span class="form-feedback" role="status"></span></div></form>';
   return '<article class="pricing-version"><div class="pricing-version-head"><div><b>'+esc(category.display_name)+'</b><small>'+esc(category.category_code)+' · '+services.length+' listed services</small></div><span class="pricing-status '+esc(category.status)+'">'+esc(String(category.status).toUpperCase())+'</span></div><div class="pricing-numbers"><div><small>Current approved markup</small><b>'+esc(String(category.markup_percent??0))+'%</b></div><div><small>Approved by</small><b>'+esc(category.approved_by||"Not recorded")+'</b></div><div><small>Last approved</small><b>'+esc(category.approved_at?new Date(category.approved_at).toLocaleString("en-NG"):"Not recorded")+'</b></div></div>'+identityControls+(identityCategory?'<p class="panel-sub">Identity markup is independently reviewed per service. This control does not verify a provider, publish supplier costs, or activate the service.</p>':'')+'<div class="pricing-service-list">'+serviceRows+'</div></article>';
  }).join("")+'</div>':'<div class="empty-state">No digital service categories are configured.</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Price list unavailable: '+esc(error.message)+'</div>';}
}

document.addEventListener("submit",async event=>{
 const form=event.target.closest("[data-identity-markup-proposal]");
 if(!form)return;
 event.preventDefault();
 if(!currentUser||!currentUser.roles.includes("super_admin")){alert("Super Admin access is required.");return;}
 const feedback=form.querySelector(".form-feedback"),button=form.querySelector('button[type="submit"]');
 const markupPercent=Number(new FormData(form).get("markupPercent"));
 if(!Number.isFinite(markupPercent)||markupPercent<0||markupPercent>500){feedback.textContent="Enter a markup from 0 to 500 percent.";return;}
 if(!confirm("Submit "+markupPercent+"% as a proposed markup for "+form.dataset.identityMarkupProposal+"? The current approved markup will not change until separately approved."))return;
 button.disabled=true;feedback.textContent="Submitting for review…";
 try{
  await api("/api/admin/service-categories/"+encodeURIComponent(form.dataset.identityMarkupProposal)+"/propose-markup",{method:"POST",body:JSON.stringify({markupPercent})});
  feedback.textContent="Proposal submitted. Current published markup remains unchanged.";
  await loadServiceCategories();
 }catch(error){feedback.textContent="Proposal failed: "+error.message;button.disabled=false;}
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("[data-approve-identity-markup]");
 if(!button)return;
 if(!currentUser||!currentUser.roles.includes("super_admin")){alert("Super Admin access is required.");return;}
 const categoryCode=button.dataset.approveIdentityMarkup;
 const approvalReason=prompt("Enter an approval reason (minimum 10 characters when using the configured sole-Super-Admin exception). Leave blank for a separate approver.");
 if(approvalReason===null)return;
 if(approvalReason.trim().length>0&&approvalReason.trim().length<10){alert("The approval reason must contain at least 10 characters.");return;}
 if(!confirm("Approve the proposed markup for "+categoryCode+"? This does not activate the identity service."))return;
 button.disabled=true;
 try{
  await api("/api/admin/service-categories/"+encodeURIComponent(categoryCode)+"/approve-markup",{method:"POST",body:JSON.stringify(approvalReason?{approvalReason:approvalReason.trim()}:{})});
  await loadServiceCategories();await loadServiceApprovalAudit();
 }catch(error){alert("Markup approval failed: "+error.message);button.disabled=false;}
});
async function loadServiceApprovalAudit(){
 const target=$("#serviceApprovalAudit");if(!target)return;
 try{
  const data=await api("/api/admin/service-approval-audit");
  const rows=Array.isArray(data.decisions)?data.decisions:[];
  target.innerHTML=rows.length?'<table class="audit-table"><thead><tr><th>Decision</th><th>Item</th><th>Proposed by</th><th>Approved by</th><th>Mode</th><th>Reason</th><th>Date</th></tr></thead><tbody>'+rows.map(row=>'<tr><td>'+esc(String(row.resource_type||"").replaceAll("_"," "))+'</td><td>'+esc(row.resource_code)+'</td><td>'+esc(row.proposed_by)+'</td><td>'+esc(row.approved_by)+'</td><td>'+esc(String(row.approval_mode||"").replaceAll("_"," "))+'</td><td>'+esc(row.reason)+'</td><td>'+esc(new Date(row.decided_at).toLocaleString("en-NG"))+'</td></tr>').join("")+'</tbody></table>':'<div class="empty-state">No service approval decisions have been recorded yet.</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Decision audit history unavailable: '+esc(error.message)+'</div>';}
}
async function loadIdentityPrintingMarkupApprovals(){
 const target=$("#identityPrintingMarkupApprovals");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading pending NIN and BVN printing markup proposals…</div>';
 try{
  const data=await api("/api/admin/identity-printing-options");
  const options=Array.isArray(data.options)?data.options:[];
  const pending=options.filter(option=>option.pending_markup_percent!==null&&option.pending_markup_percent!==undefined&&option.pending_proposal_id);
  target.innerHTML=pending.length?'<div class="pricing-version-list">'+pending.map(option=>{
   const cost=option.supplier_cost_kobo==null?null:Number(option.supplier_cost_kobo);
   const markup=Number(option.pending_markup_percent);
   const price=cost===null?null:cost*(1+markup/100);
   const money=value=>"₦"+(value/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
   return '<article class="pricing-version"><div class="pricing-version-head"><div><b>'+esc(option.display_name)+'</b><small>'+esc(option.service_family)+' · Provider code '+esc(option.provider_field_code)+'</small></div><span class="pricing-status pending">PENDING</span></div><div class="pricing-numbers"><div><small>Verified supplier cost</small><b>'+(cost===null?"Not recorded":money(cost))+'</b></div><div><small>Proposed markup</small><b>'+esc(markup.toFixed(3))+'%</b></div><div><small>Calculated proposed price</small><b>'+(price===null?"Not available":money(price))+'</b></div><div><small>Provider verification</small><b>'+esc(String(option.provider_status||"unknown").toUpperCase())+'</b></div></div><p class="panel-sub">Submitted by '+esc(option.pending_proposed_by||"—")+(option.pending_proposed_at?" · "+esc(new Date(option.pending_proposed_at).toLocaleString("en-NG")):"")+'</p><div class="button-row"><button type="button" class="small-button" data-identity-markup-decision="approve" data-proposal-id="'+esc(option.pending_proposal_id)+'">Approve markup</button><button type="button" class="small-button" data-identity-markup-decision="reject" data-proposal-id="'+esc(option.pending_proposal_id)+'">Reject markup</button></div><small class="panel-sub">Approval or rejection requires a reason of at least 10 characters. Approval publishes this option’s calculated price only; it does not activate printing.</small></article>';
  }).join("")+'</div>':'<div class="empty-state">No NIN or BVN printing markup proposals are waiting for Admin review.</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Printing markup approval queue unavailable: '+esc(error.message)+'</div>';}
}
async function loadServiceActivationRequests(){
 const target=$("#serviceActivationRequests");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading pending activation requests…</div>';
 try{
  const data=await api("/api/admin/service-activation-requests");
  const rows=Array.isArray(data.requests)?data.requests:[];
  target.innerHTML=rows.length?'<table class="audit-table"><thead><tr><th>Service</th><th>Provider</th><th>Category</th><th>Readiness</th><th>Markup</th><th>Proposed</th><th>Decision</th></tr></thead><tbody>'+rows.map(row=>'<tr><td><b>'+esc(row.display_name)+'</b><small>'+esc(row.service_code)+'</small></td><td>'+esc(row.provider_code)+'</td><td>'+esc(row.category_code)+'</td><td>'+esc(row.provider_readiness_status)+'</td><td>'+esc(String(row.markup_percent??"—"))+(row.markup_percent===null?"":"%")+'</td><td>'+esc(new Date(row.created_at).toLocaleString("en-NG"))+'</td><td><div class="button-row"><button type="button" class="small-button" data-service-activation-decision="approved" data-approval-id="'+esc(row.approval_id)+'" data-service-name="'+esc(row.display_name)+'">Approve</button><button type="button" class="small-button" data-service-activation-decision="rejected" data-approval-id="'+esc(row.approval_id)+'" data-service-name="'+esc(row.display_name)+'">Reject</button></div></td></tr>').join("")+'</tbody></table>':'<div class="empty-state">No service activation requests are waiting for Admin review.</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Activation queue unavailable: '+esc(error.message)+'</div>';}
}
document.addEventListener("click",async event=>{
 const button=event.target.closest("[data-service-activation-decision]");if(!button)return;
 if(!currentUser||!currentUser.roles.includes("super_admin")){alert("Administrator access is required.");return;}
 const decision=button.dataset.serviceActivationDecision,name=button.dataset.serviceName||"this service";
 const note=prompt(decision==="approved"?"Enter the Admin approval reason for "+name+":":"Enter the rejection reason for "+name+":");
 if(!note||note.trim().length<3)return;
 if(!confirm((decision==="approved"?"Approve and activate ":"Reject and return to disabled status: ")+name+"? This decision will be recorded in the approval audit history."))return;
 button.disabled=true;
 try{
  await api("/api/admin/service-activation-requests/"+encodeURIComponent(button.dataset.approvalId)+"/decision",{method:"POST",body:JSON.stringify({decision,note:note.trim()})});
  await loadServiceActivationRequests();await loadServiceCategories();await loadServiceApprovalAudit();
 }catch(error){alert("Activation decision failed: "+error.message);button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const costForm=event.target.closest("[data-service-cost-publish]");
 if(costForm){
  event.preventDefault();
  const feedback=costForm.querySelector(".form-feedback"),button=costForm.querySelector('button[type="submit"]');
  const costNaira=Number(new FormData(costForm).get("providerCostNaira"));
  if(!Number.isFinite(costNaira)||costNaira<=0||costNaira>10000000){feedback.textContent="Enter a valid supplier cost in naira.";return;}
  const providerCostKobo=Math.round(costNaira*100);
  if(!confirm("Publish supplier cost ₦"+costNaira.toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})+" for "+costForm.dataset.serviceCostPublish+"? The customer price will use the currently published category markup."))return;
  button.disabled=true;feedback.textContent="Publishing supplier cost…";
  try{const result=await api("/api/admin/service-pricing/"+encodeURIComponent(costForm.dataset.serviceCostPublish)+"/cost",{method:"POST",body:JSON.stringify({providerCostKobo})});feedback.textContent="Published. Customer price: ₦"+(result.customerPriceKobo/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});await loadServiceCategories();}
  catch(error){feedback.textContent="Publish failed: "+error.message;button.disabled=false;}
  return;
 }
 const form=event.target.closest("[data-category-markup-publish]");if(!form)return;
 event.preventDefault();
 const feedback=form.querySelector(".form-feedback"),button=form.querySelector('button[type="submit"]');
 const markupPercent=Number(new FormData(form).get("markupPercent"));
 if(!Number.isFinite(markupPercent)||markupPercent<0||markupPercent>500){feedback.textContent="Enter a markup from 0 to 500 percent.";return;}
 if(!confirm("Publish "+markupPercent+"% markup for "+form.dataset.categoryMarkupPublish+"? This updates the published pricing rule."))return;
 button.disabled=true;feedback.textContent="Publishing…";
 try{const result=await api("/api/admin/service-categories/"+encodeURIComponent(form.dataset.categoryMarkupPublish)+"/markup",{method:"POST",body:JSON.stringify({markupPercent})});feedback.textContent="Published "+result.markupPercent+"% markup.";await loadServiceCategories();}
 catch(error){feedback.textContent="Publish failed: "+error.message;button.disabled=false;}
});
document.addEventListener("click",async event=>{
 const providerRequest=event.target.closest("[data-request-provider-review]");
 if(providerRequest){
  const providerCode=providerRequest.dataset.providerCode||prompt("Enter the exact configured provider code for this service:");
  if(!providerCode)return;
  const evidenceReference=providerRequest.dataset.evidenceReference||prompt("Enter an official supplier documentation URL or internal onboarding evidence reference. Do not enter passwords, API keys, NIN or BVN:");
  if(!evidenceReference)return;
  if(!confirm("Submit "+providerRequest.dataset.requestProviderReview+" to the provider-readiness review queue using provider code "+providerCode+" and the official Arewa Smart documentation reference? This submits evidence for human review; it does NOT verify the provider or enable customer purchases."))return;
  providerRequest.disabled=true;
  try{await api("/api/admin/service-catalog/"+encodeURIComponent(providerRequest.dataset.requestProviderReview)+"/request-provider-review",{method:"POST",body:JSON.stringify({providerCode:providerCode.trim(),evidenceReference:evidenceReference.trim()})});await loadServiceCategories();}
  catch(error){alert("Provider review request failed: "+error.message);providerRequest.disabled=false;}
  return;
 }
 const providerApproval=event.target.closest("[data-approve-provider-review]");
 if(providerApproval){
  if(!confirm("Confirm provider readiness only after checking the referenced contract/onboarding evidence outside this screen. This does not activate the service."))return;
  providerApproval.disabled=true;
  try{const approvalReason=prompt("Record the reason for this provider verification decision (minimum 10 characters). Confirm that you checked the official supplier documentation.");if(!approvalReason||approvalReason.trim().length<10){providerApproval.disabled=false;return;}await api("/api/admin/service-catalog/"+encodeURIComponent(providerApproval.dataset.approveProviderReview)+"/approve-provider-review",{method:"POST",body:JSON.stringify({approvalReason:approvalReason.trim()})});await loadServiceCategories();}
  catch(error){alert("Provider verification failed: "+error.message);providerApproval.disabled=false;}
  return;
 }
 const providerRejection=event.target.closest("[data-reject-provider-review]");
 if(providerRejection){
  const note=prompt("Enter the reason for rejecting this provider review:");
  if(!note)return;
  providerRejection.disabled=true;
  try{await api("/api/admin/service-catalog/"+encodeURIComponent(providerRejection.dataset.rejectProviderReview)+"/reject-provider-review",{method:"POST",body:JSON.stringify({note:note.trim()})});await loadServiceCategories();}
  catch(error){alert("Provider review rejection failed: "+error.message);providerRejection.disabled=false;}
  return;
 }
 const request=event.target.closest("[data-request-service-activation]");
 if(request){
  if(!confirm("Request activation? Provider readiness must already be verified."))return;
  request.disabled=true;
  try{await api("/api/admin/service-catalog/"+encodeURIComponent(request.dataset.requestServiceActivation)+"/request-activation",{method:"POST"});if($("#digitalActivationRows"))await loadDigitalActivationCatalog();else await loadServiceCategories();}
  catch(error){alert("Activation request blocked: "+error.message);request.disabled=false;}
  return;
 }
 const serviceApproval=event.target.closest("[data-approve-service-activation]");
 if(serviceApproval){
  const serviceCode=serviceApproval.dataset.approveServiceActivation;
  serviceApproval.disabled=true;
  try{
   // Resolve the canonical approval ID from the audited Super Admin queue.
   // Never call the legacy direct-activation endpoint from this UI.
   const queue=await api("/api/admin/service-activation-requests");
   const pending=(Array.isArray(queue.requests)?queue.requests:[]).find(row=>row.service_code===serviceCode);
   if(!pending?.approval_id)throw new Error("No pending Admin approval record was found for this service. Refresh the queue before trying again.");
   const note=prompt("Enter the Admin approval reason for "+(pending.display_name||serviceCode)+" (minimum 3 characters):");
   if(!note||note.trim().length<3){serviceApproval.disabled=false;return;}
   if(!confirm("Approve and activate "+(pending.display_name||serviceCode)+"? This decision will be recorded in the approval audit history.")){serviceApproval.disabled=false;return;}
   await api("/api/admin/service-activation-requests/"+encodeURIComponent(pending.approval_id)+"/decision",{method:"POST",body:JSON.stringify({decision:"approved",note:note.trim()})});
   await loadServiceCategories();await loadServiceActivationRequests();await loadServiceApprovalAudit();
  }catch(error){alert("Service activation approval failed: "+error.message);serviceApproval.disabled=false;}
  return;
 }
 const approve=event.target.closest("[data-approve-category]");if(!approve)return;
 const approvalReason=prompt("Record the reason for approving this markup proposal (minimum 10 characters). This does not verify providers or activate services.");if(!approvalReason||approvalReason.trim().length<10)return;
 approve.disabled=true;
 try{await api("/api/admin/service-categories/"+encodeURIComponent(approve.dataset.approveCategory)+"/approve",{method:"POST",body:JSON.stringify({approvalReason:approvalReason.trim()})});await loadServiceCategories();}
 catch(error){alert("Category approval failed: "+error.message);approve.disabled=false;}
});
async function loadDigitalServicePricing(){
 const target=$("#digitalPricingRows"),count=$("#digitalPricingCount");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading price versions…</div>';if(count)count.textContent="Loading…";
 try{
  const data=await api("/api/admin/service-pricing");
  const rows=Array.isArray(data.prices)?data.prices:[];
  if(count)count.textContent=rows.length+" version"+(rows.length===1?"":"s");
  if(!rows.length){target.innerHTML='<div class="empty-state">No price versions have been recorded. Submit a proposal above to begin.</div>';return;}
  target.innerHTML='<div class="pricing-version-list">'+rows.map(row=>{
   const cost=Number(row.provider_cost_kobo),price=row.customer_price_kobo===null?null:Number(row.customer_price_kobo),profit=price===null?null:price-cost;
   const margin=price>0?(profit/price*100):0,markup=price!==null&&cost>0?(profit/cost*100):0;
   const pricingMode=row.pricing_mode==="category_markup"?"Category markup":"Fixed override";
   const createdBy=String(row.created_by||"");
   const canApprove=row.status==="pending"&&createdBy!==String(currentUser?.subject||"");
   const status=String(row.status||"unknown");
   return '<article class="pricing-version"><div class="pricing-version-head"><div><b>'+esc(digitalServiceLabels[row.service_code]||row.service_code)+'</b><small>'+esc(new Date(row.created_at).toLocaleString("en-NG"))+' · '+esc(String(row.id||""))+'</small></div><span class="pricing-status '+esc(status)+'">'+esc(status.toUpperCase())+'</span></div><div class="pricing-numbers"><div><small>Supplier cost</small><b>'+esc(nairaFromKobo(cost))+'</b></div><div><small>Pricing method</small><b>'+esc(pricingMode)+'</b></div><div><small>Customer price</small><b>'+esc(price===null?"Calculated from approved category markup":nairaFromKobo(price))+'</b></div><div><small>Gross profit</small><b>'+esc(profit===null?"Calculated at publication":nairaFromKobo(profit))+'</b></div><div><small>Gross margin / markup</small><b>'+esc(price===null?"Calculated at publication":margin.toFixed(2)+"% / "+markup.toFixed(2)+"%")+'</b></div></div><div class="pricing-version-foot"><span>Proposed by '+esc(createdBy)+'</span><span>'+(row.approved_by?'Approved by '+esc(String(row.approved_by)):'Not approved')+'</span></div>'+(canApprove?'<button type="button" class="small-button" data-approve-digital-price="'+esc(row.id)+'">Approve this version</button>':status==="pending"&&createdBy===String(currentUser?.subject||"")?'<p class="note">Independent super-admin approval required; you cannot approve your own proposal.</p>':'')+'</article>';
  }).join("")+'</div>';
 }catch(error){target.innerHTML='<div class="empty-state">Price versions unavailable: '+esc(error.message)+'</div>';if(count)count.textContent="Unavailable";}
}
document.addEventListener("change",event=>{
 if(event.target.matches('#digitalPricingForm select[name="serviceCategoryCode"]')){
  const category=digitalServiceCategories.find(item=>item.category_code===event.target.value);
  const serviceSelect=$('#digitalPricingForm select[name="serviceCode"]');
  if(serviceSelect){
   const services=Array.isArray(category?.services)?category.services:[];
   serviceSelect.innerHTML='<option value="">Choose a service</option>'+services.map(service=>'<option value="'+esc(service.service_code)+'">'+esc(service.display_name)+'</option>').join("");
   serviceSelect.disabled=!category||services.length===0;
  }
 }
 if(event.target.matches('#digitalPricingForm select[name="pricingMode"]')){
  const field=$("#fixedCustomerPriceField"),input=field?.querySelector("input");
  const isFixed=event.target.value==="fixed_override";
  if(field)field.hidden=!isFixed;
  if(input)input.required=isFixed;
 }
});
document.addEventListener("submit",async event=>{
 const form=event.target.closest("#digitalPricingForm");if(!form)return;
 event.preventDefault();const feedback=$("#digitalPricingFeedback"),button=form.querySelector('button[type="submit"]'),values=Object.fromEntries(new FormData(form));
 const cost=Number(values.providerCostNaira),price=Number(values.customerPriceNaira),mode=values.pricingMode;
 if(!Number.isFinite(cost)||cost<=0){feedback.textContent="Enter a valid supplier cost.";return;}
 if(mode==="fixed_override"&&(!Number.isFinite(price)||price<cost)){feedback.textContent="Fixed customer price must be equal to or above supplier cost.";return;}
 const toKobo=value=>Math.round(value*100);
 button.disabled=true;feedback.textContent="Submitting pending price proposal…";
 try{
  const payload={providerCostKobo:toKobo(cost),pricingMode:mode};
  if(mode==="fixed_override")payload.customerPriceKobo=toKobo(price);
  await api("/api/admin/service-pricing/"+encodeURIComponent(values.serviceCode),{method:"POST",body:JSON.stringify(payload)});
  feedback.textContent="Proposal saved as pending. A different super administrator must approve it.";
  form.reset();
  const fixedField=$("#fixedCustomerPriceField"),fixedInput=fixedField?.querySelector("input");
  if(fixedField)fixedField.hidden=true;
  if(fixedInput){fixedInput.required=false;fixedInput.value="";}
  const categorySelect=$("#digitalPricingForm select[name=\"serviceCategoryCode\"]"),serviceSelect=$("#digitalPricingForm select[name=\"serviceCode\"]");
  if(categorySelect)categorySelect.value="";
  if(serviceSelect){serviceSelect.innerHTML='<option value="">Choose a category first</option>';serviceSelect.disabled=true;}
  await loadDigitalServicePricing();
 }catch(error){feedback.textContent="Could not save proposal: "+error.message;}
 finally{button.disabled=false;}
});
document.addEventListener("click",async event=>{
 if(event.target.closest("#refreshDigitalPricing")){loadDigitalServicePricing();loadServiceCategories();return;}
 if(event.target.closest("#refreshSupplierCatalogue")){loadSupplierCatalogue();return;}
 if(event.target.closest("#downloadSupplierCatalogue")){downloadSupplierCatalogueCsv();return;}
 const approve=event.target.closest("[data-approve-digital-price]");if(!approve)return;
 if(!confirm("Approve this price version? The previously approved version for this service will be superseded."))return;
 approve.disabled=true;
 try{await api("/api/admin/service-pricing/"+encodeURIComponent(approve.dataset.approveDigitalPrice)+"/approve",{method:"POST"});await loadDigitalServicePricing();}
 catch(error){alert("Approval failed: "+error.message);approve.disabled=false;}
});

function overview(){return `
 <div class="section-head"><h2>Organisation snapshot</h2><span>LIVE DATABASE METRICS</span></div>
 <div class="metric-grid">
 ${[["Active projects","activeProjects"],["Projects at risk","projectsAtRisk"],["Open tasks","openTasks"],["Pending approvals","pendingApprovals"]].map(x=>`<article class="metric-card"><div class="metric-label">${x[0]}</div><div class="metric-value placeholder" data-overview-value="${x[1]}">—</div><div class="metric-note" data-overview-note="${x[1]}">Waiting for secure data…</div></article>`).join("")}
 </div>
 <div class="section-head"><h2>Operational intelligence</h2><span>LIVE · ORGANISATION SCOPED</span></div>
 <div class="overview-grid"><section class="panel"><h3>Delivery overview</h3><p class="panel-sub">Projects and tasks across authorised divisions</p><div class="empty-state" id="deliveryOverview">Live delivery metrics will load after secure sign-in.</div></section>
 <section class="panel"><h3>Executive actions</h3><p class="panel-sub">Items requiring leadership attention</p><div class="empty-state" id="executiveActions">Checking pending approvals…</div></section></div>
 <div class="section-head"><h2>Financial position & provider balances</h2><span>READ-ONLY · VERIFIED SOURCES ONLY</span></div>
 <section class="panel"><p class="panel-sub">Company cash, payment-provider funds and customer wallet liabilities are separate records. Unknown values are shown as unavailable, never as zero.</p>
 <div class="metric-grid finance-position-grid">
 <article class="metric-card"><div class="metric-label">Company cash balance</div><div class="metric-value" data-finance-status="company-cash">Not reconciled</div><div class="metric-note">Requires verified company bank and cash ledger.</div></article>
 <article class="metric-card"><div class="metric-label">Company inflow / outflow</div><div class="metric-value" data-finance-status="company-flow">Unavailable</div><div class="metric-note">Requires a reconciled company-wide accounting period.</div></article>
 <article class="metric-card"><div class="metric-label">Digital Services inflow / outflow</div><div class="metric-value" data-finance-status="digital-flow">Not connected</div><div class="metric-note">Requires service transactions matched to provider settlement and costs.</div></article>
 <article class="metric-card"><div class="metric-label">Paystack merchant balance</div><div class="metric-value" data-finance-status="paystack">Connection pending</div><div class="metric-note">Read-only provider balance; not company cash.</div></article>
 <article class="metric-card"><div class="metric-label">Arewa Smart provider wallet</div><div class="metric-value" data-finance-status="arewa">Credential pending</div><div class="metric-note">Separate supplier funding balance; no funding action here.</div></article>
 </div><p class="note">Customer ARFTECH Wallet balances are customer liabilities and are excluded from company cash and provider balances.</p></section>
 <div class="section-head"><h2>Finance & procurement controls</h2><span>LIVE FINANCE RECORDS · NGN</span></div>
 <div class="metric-grid">
 <article class="metric-card"><div class="metric-label">Pending requisitions</div><div class="metric-value placeholder" data-finance-value="pendingRequisitions">—</div><div class="metric-note" data-finance-note="pendingRequisitions">Loading verified finance records…</div></article>
 <article class="metric-card"><div class="metric-label">Approved commitments</div><div class="metric-value placeholder" data-finance-value="approvedCommitments">—</div><div class="metric-note" data-finance-note="approvedCommitments">Loading verified finance records…</div></article>
 <article class="metric-card"><div class="metric-label">Recorded paid expenses</div><div class="metric-value placeholder" data-finance-value="recordedSpend">—</div><div class="metric-note" data-finance-note="recordedSpend">Loading verified finance records…</div></article>
 </div>
 <div class="section-head"><h2>Eight operating divisions</h2><span>APPROVED BUSINESS STRUCTURE</span></div><div class="division-grid">${divisionCards()}</div>`;}
function divisionCards(){return divisions.map(d=>`<article class="division-card"><div class="division-number">${d[0]}</div><div><h3>${d[1]}</h3><p>${d[2]}</p></div></article>`).join("");}
function divisionView(){return '<div class="section-head"><h2>Division directory</h2><span id="divisionDirectoryCount">Loading authorised divisions…</span></div><div id="divisionDirectory" class="division-grid"><div class="empty-state">Loading your authorised divisions…</div></div><div class="note">This directory is populated from the authenticated divisions API. Your role and assigned division permissions determine which divisions are shown.</div>';}
async function loadDivisionDirectory(){const target=$("#divisionDirectory"),count=$("#divisionDirectoryCount");if(!target)return;target.innerHTML='<div class="empty-state">Loading authorised divisions…</div>';if(count)count.textContent='Loading…';try{const data=await api('/api/divisions');const items=Array.isArray(data.divisions)?data.divisions:[];if(count)count.textContent=items.length+' authorised '+(items.length===1?'division':'divisions');if(!items.length){target.innerHTML='<div class="empty-state">No divisions are assigned to your account. Contact an organisation administrator if this is unexpected.</div>';return;}target.innerHTML=items.map(d=>'<article class="division-card"><div class="division-number">'+esc(d.number)+'</div><div><h3>'+esc(d.name)+'</h3><p>'+esc(d.summary)+'</p></div></article>').join('');}catch(error){if(count)count.textContent='Unavailable';target.innerHTML='<div class="empty-state">Division directory is temporarily unavailable. Please refresh and try again.</div>';}}

const moduleInfo={
 projects:["Project portfolio","Project register, owners, status, dates and division scope."],
 tasks:["Work management","Task assignment, due dates, priority and delivery blockers."],
 crm:["Enquiry pipeline","Capture enquiries, qualify prospects and track proposal progress."],
 partnerships:["Partner relationships","Partner records, strategic opportunities and proposal versions."],
 contracts:["Contract governance","Executed agreements, obligations, delivery milestones and renewal tracking."],
 finance:["Financial controls","Budgets, supplier records, requisitions and approval-linked procurement."],
 people:["People operations","Staff lifecycle, leave requests, attendance and announcements."],
 approvals:["Decision control","Role-based approvals with separation of duties and auditable decisions."],
 reports:["Management intelligence","Division performance, delivery trends and approved financial reporting."]
};
function moduleView(key){
 const manage=!!(currentUser&&currentUser.roles.some(role=>["super_admin","executive","division_lead","project_manager"].includes(role)));
 const finance=!!(currentUser&&currentUser.roles.some(role=>["super_admin","executive","finance"].includes(role)));
 const leadership=!!(currentUser&&currentUser.roles.some(role=>["super_admin","executive"].includes(role)));
 const toolbar='<div class="admin-toolbar"><div><div class="eyebrow">LIVE OPERATIONS</div><h2>'+esc((moduleInfo[key]||["Workspace"])[0])+'</h2><p class="panel-sub">'+esc((moduleInfo[key]||["","Operational records"])[1])+'</p></div><div class="admin-toolbar-actions">'+(key==="reports"?'<button class="secondary-button" id="printExecutiveReport" type="button">Print / Save PDF</button><button class="secondary-button" id="exportExecutiveReport" type="button">Export CSV</button>':'')+(key==="crm"&&currentUser&&currentUser.roles.includes("super_admin")?'<button class="secondary-button" id="resendConnectivityCheck" type="button">Test Resend connectivity</button>':'')+'<button class="primary-button" id="moduleRefresh">Refresh records</button></div></div>';
 const division='<label>Division<select name="divisionId" data-division-select required>'+divisionOptions()+'</select></label>';
 const target='<section class="panel directory-panel"><div class="directory-heading"><h3>Live records</h3><span id="moduleRecordCount">Loading…</span></div><div id="operationalModuleData" class="directory-wrap"><div class="empty-state">Loading authorised records…</div></div></section>';
 if(key==="crm") return toolbar+(manage?'<section class="panel admin-create"><h3>Register an enquiry</h3><form class="admin-form" data-module-form="crm-enquiry"><label>Reference code<input name="referenceCode" required maxlength="40" pattern="[A-Za-z0-9-]+" placeholder="ARF-CRM-001"></label>'+division+'<label>Contact name<input name="contactName" required maxlength="160"></label><label>Contact email<input name="contactEmail" type="email" maxlength="254"></label><label>Contact phone<input name="contactPhone" maxlength="40"></label><label>Enquiry subject<input name="subject" required maxlength="240"></label><label>Source<input name="source" maxlength="80" placeholder="Website, referral, tender…"></label><button class="primary-button" type="submit">Save enquiry</button><p class="form-feedback" data-module-feedback role="status"></p></form></section>':'')+target;
 if(key==="partnerships") return toolbar+(manage?'<section class="panel admin-create"><h3>Register a partner</h3><form class="admin-form" data-module-form="partner"><label>Partner name<input name="name" required maxlength="180"></label><label>Partner type<select name="partnerType"><option value="technology">Technology</option><option value="delivery">Delivery</option><option value="channel">Channel</option><option value="strategic">Strategic</option><option value="government">Government</option><option value="academic">Academic</option><option value="funding">Funding</option><option value="other">Other</option></select></label><label>Website<input name="website" type="url" maxlength="500"></label><label>Contact name<input name="contactName" maxlength="160"></label><label>Contact email<input name="contactEmail" type="email" maxlength="254"></label><label>Contact phone<input name="contactPhone" maxlength="40"></label><button class="primary-button" type="submit">Save partner</button><p class="form-feedback" data-module-feedback role="status"></p></form></section><section class="panel admin-create"><h3>Create an opportunity</h3><form class="admin-form" data-module-form="opportunity"><label>Reference code<input name="referenceCode" required maxlength="40" pattern="[A-Za-z0-9-]+" placeholder="ARF-OPP-001"></label>'+division+'<label>Opportunity title<input name="title" required maxlength="200"></label><label>Description<textarea name="description" maxlength="5000"></textarea></label><label>Estimated value<input name="estimatedValue" inputmode="decimal" placeholder="Optional, e.g. 250000.00"></label><label>Currency<input name="currency" maxlength="3" value="NGN"></label><button class="primary-button" type="submit">Save opportunity</button><p class="form-feedback" data-module-feedback role="status"></p></form></section>':'')+target;
 if(key==="contracts") return toolbar+(manage?'<section class="panel admin-create"><h3>Register a contract</h3><form class="admin-form" data-module-form="contract"><label>Reference code<input name="referenceCode" required maxlength="40" pattern="[A-Za-z0-9-]+" placeholder="ARF-CON-001"></label>'+division+'<label>Counterparty<input name="counterpartyName" required maxlength="180"></label><label>Contract title<input name="title" required maxlength="200"></label><label>Contract type<select name="contractType"><option value="service">Service</option><option value="supply">Supply</option><option value="implementation">Implementation</option><option value="partnership">Partnership</option><option value="memorandum">Memorandum</option><option value="other">Other</option></select></label><label>Effective date<input name="effectiveDate" type="date"></label><label>Expiry date<input name="expiryDate" type="date"></label><label>Renewal notice (days)<input name="renewalNoticeDays" type="number" min="0" max="365" value="30"></label><label>Contract value<input name="contractValue" inputmode="decimal" placeholder="Optional, e.g. 100000.00"></label><label>Currency<input name="currency" maxlength="3" value="NGN"></label><button class="primary-button" type="submit">Save contract</button><p class="form-feedback" data-module-feedback role="status"></p></form></section>':'')+target;
 if(key==="finance") return toolbar+(finance?'<section class="panel admin-create"><h3>Register a supplier</h3><form class="admin-form" data-module-form="supplier"><label>Supplier name<input name="name" required maxlength="160"></label><label>Email<input name="email" type="email" maxlength="254"></label><label>Phone<input name="phone" maxlength="40"></label><button class="primary-button" type="submit">Save supplier</button><p class="form-feedback" data-module-feedback role="status"></p></form></section><section class="panel admin-create"><h3>Submit a purchase requisition</h3><form class="admin-form" data-module-form="requisition"><label>Reference code<input name="referenceCode" required maxlength="40" pattern="[A-Z0-9-]+" placeholder="ARF-PR-001"></label>'+division+'<label>Title<input name="title" required maxlength="200"></label><label>Justification<textarea name="justification" required minlength="10" maxlength="3000"></textarea></label><label>Amount<input name="amount" required inputmode="decimal" placeholder="100000.00"></label><label>Currency<input name="currency" value="NGN" maxlength="3" required></label><button class="primary-button" type="submit">Submit for approval</button><p class="form-feedback" data-module-feedback role="status"></p></form></section><section class="panel admin-create"><h3>Allocate a division budget</h3><form class="admin-form" data-module-form="budget">'+division+'<label>Fiscal year<input name="fiscalYear" type="number" min="2020" max="2100" required value="'+new Date().getFullYear()+'"></label><label>Currency<input name="currency" maxlength="3" required value="NGN"></label><label>Allocated amount<input name="allocatedAmount" required inputmode="decimal" placeholder="1000000.00"></label><button class="primary-button" type="submit">Save budget</button><p class="form-feedback" data-module-feedback role="status"></p></form></section>':'<div class="note">Finance records are restricted to finance, executive and super-administrator roles.</div>')+target;
 if(key==="people") return toolbar+(leadership?'<section class="panel admin-create"><h3>Publish an internal announcement</h3><form class="admin-form" data-module-form="announcement"><label>Title<input name="title" required maxlength="160"></label><label>Audience<select name="audience"><option value="organisation">Whole organisation</option><option value="division">Selected division</option></select></label>'+division+'<label>Message<textarea name="body" required maxlength="5000"></textarea></label><button class="primary-button" type="submit">Publish announcement</button><p class="form-feedback" data-module-feedback role="status"></p></form></section>':'')+'<section class="panel admin-create"><h3>Attendance</h3><p class="panel-sub">Clocking requires an active HR staff profile. The database records work-date and clock timestamps only.</p><div class="task-update"><button class="primary-button" id="hrClockIn">Clock in</button><button class="small-button" id="hrClockOut">Clock out</button></div><p class="form-feedback" id="hrAttendanceFeedback" role="status"></p></section><section class="panel admin-create"><h3>Request leave</h3><form class="admin-form" data-module-form="leave"><label>Leave type<select name="leaveType"><option value="annual">Annual</option><option value="sick">Sick</option><option value="maternity">Maternity</option><option value="paternity">Paternity</option><option value="compassionate">Compassionate</option><option value="unpaid">Unpaid</option><option value="other">Other</option></select></label><label>Start date<input name="startDate" type="date" required></label><label>End date<input name="endDate" type="date" required></label><label>Reason<textarea name="reason" required minlength="10" maxlength="2000"></textarea></label><button class="primary-button" type="submit">Submit leave request</button><p class="form-feedback" data-module-feedback role="status"></p></form></section>'+target;
 if(key==="reports") return toolbar+'<div id="operationalModuleData" class="overview-grid"><div class="empty-state">Loading live management metrics…</div></div>';
 return '<section class="panel"><h3>Workspace</h3><div class="empty-state">No operational view is available.</div></section>';
}
function moduleTable(headers,rows){
 if(!rows.length)return '<div class="empty-state">No records have been recorded for your authorised scope.</div>';
 return '<table class="user-table work-table"><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function whatsappCustomerLink(phone, message){
 let digits=String(phone||"").replace(/\D/g,"");
 if(digits.startsWith("0"))digits="234"+digits.slice(1);
 else if(digits.length===10)digits="234"+digits;
 if(digits.length<10||digits.length>15)return "";
 const url="https://wa.me/"+digits+"?text="+encodeURIComponent(message);
 return '<a class="secondary-button" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Prepare WhatsApp message</a>';
}
function quotationRegisterView(rows){
 const counts={draft:0,pending_approval:0,approved:0,sent:0,rejected:0};
 rows.forEach(q=>{if(Object.prototype.hasOwnProperty.call(counts,q.status))counts[q.status]++;});
 const labels={draft:"Draft",pending_approval:"Awaiting approval",approved:"Approved",sent:"Sent by email",rejected:"Rejected"};
 const records=rows.map(q=>'<tr><td><b>'+esc(q.quoteNumber)+'</b><small>'+esc(q.customerName||"Customer")+'</small></td><td>'+esc(q.currency)+' '+Number(q.totalAmount||0).toLocaleString()+'</td><td><span class="crm-quote-status">'+esc(labels[q.status]||q.status)+'</span></td><td>'+esc(q.createdAt?new Date(q.createdAt).toLocaleDateString():"—")+'</td><td>'+esc(q.sentAt?new Date(q.sentAt).toLocaleDateString():"—")+'</td><td><button class="small-button" type="button" data-quotation-preview="'+encodeURIComponent(JSON.stringify(q))+'">Preview / Print</button><button class="small-button" type="button" data-quotation-history="'+esc(q.id)+'">Activity history</button>'+(["sent","accepted","rejected"].includes(q.status)?'<button class="small-button" type="button" data-quotation-revise="'+esc(q.id)+'">Create revision</button>':'')+'<div class="crm-quotation-history" id="quotation-history-'+esc(q.id)+'" hidden></div>'+(q.status==="sent"?'<details class="crm-customer-response"><summary>Record customer response</summary><form data-quotation-response data-quotation-id="'+esc(q.id)+'"><label>Customer response<select name="response" required><option value="accepted">Accepted</option><option value="declined">Declined</option><option value="revision_requested">Requested a revision</option></select></label><label>Customer comment (optional)<textarea name="note" maxlength="2000"></textarea></label><button class="small-button" type="submit">Save response</button><p class="form-feedback" role="status"></p></form></details>':'')+(q.customerResponseStatus?'<small class="crm-quote-response-label">Customer response: '+esc(q.customerResponseStatus.replaceAll("_"," "))+(q.customerRespondedAt?' · '+esc(new Date(q.customerRespondedAt).toLocaleDateString()):'')+'</small>':'')+((q.customerResponseStatus==="accepted"||q.status==="accepted")?'<button class="small-button" type="button" data-order-convert="'+esc(q.id)+'">Convert to order</button>':'')+'</td></tr>').join("");
 return '<section class="panel crm-quotation-register"><div class="directory-heading"><div><h3>Quotation register</h3><p class="panel-sub">Latest '+rows.length+' quotations in your authorised scope, including their current status and email-send date.</p></div><span>'+rows.length+' records</span></div><div class="crm-quote-status-summary">'+Object.keys(counts).map(k=>'<div><b>'+counts[k]+'</b><small>'+labels[k]+'</small></div>').join("")+'</div>'+(rows.length?'<div class="table-wrap"><table><thead><tr><th>Quotation / customer</th><th>Total</th><th>Status</th><th>Created</th><th>Email sent</th><th>Document</th></tr></thead><tbody>'+records+'</tbody></table></div>':'<div class="empty-state">No quotations have been created yet. Prepare the first quotation from a customer enquiry below.</div>')+'</section>';
}

function ordersRegisterView(rows,assignees=[]){
 const counts={pending_confirmation:0,confirmed:0,processing:0,fulfilled:0,cancelled:0};
 rows.forEach(o=>{if(Object.prototype.hasOwnProperty.call(counts,o.status))counts[o.status]++;});
 const labels={pending_confirmation:"Pending confirmation",confirmed:"Confirmed",processing:"Processing",fulfilled:"Fulfilled",cancelled:"Cancelled"};
 const next={pending_confirmation:["confirmed","cancelled"],confirmed:["processing","cancelled"],processing:["cancelled"]};
 const records=rows.map(o=>'<tr><td><b>'+esc(o.orderNumber)+'</b><small>'+esc(o.customerName||"Customer")+'</small><small>From '+esc(o.quoteNumber)+'</small></td><td>'+esc(o.currency)+' '+Number(o.totalAmount||0).toLocaleString()+'</td><td><span class="crm-quote-status">'+esc(labels[o.status]||o.status)+'</span></td><td>'+esc(o.createdAt?new Date(o.createdAt).toLocaleDateString():"—")+'</td><td>'+(next[o.status]&&next[o.status].length?'<form data-order-status data-order-id="'+esc(o.id)+'"><select name="status">'+next[o.status].map(s=>'<option value="'+s+'">'+labels[s]+'</option>').join("")+'</select><button class="small-button" type="submit">Update</button></form>':'—')+'</td></tr><tr><td colspan="5">'+(o.status==="processing"?'<form class="crm-order-close-form" data-order-close data-order-id="'+esc(o.id)+'"><label>Closure note (optional)<textarea name="closureNote" maxlength="1000" placeholder="Final order handover or closure note"></textarea></label><button class="small-button" type="submit">Close order after checks</button><span class="form-feedback" role="status"></span></form>':'')+'<form class="crm-order-assignee-form" data-order-assignee data-order-id="'+esc(o.id)+'"><label>Responsible staff<select name="assigneeUserId"><option value="">Unassigned</option>'+assignees.map(u=>'<option value="'+esc(u.id)+'" '+(u.id===o.assignedToUserId?'selected':'')+'>'+esc(u.name||u.email)+'</option>').join("")+'</select></label><button class="small-button" type="submit">Save assignment</button><span class="form-feedback" role="status">'+(o.assignedToName?'Assigned to '+esc(o.assignedToName):'No staff assigned')+'</span></form><form class="crm-order-delivery-form" data-order-delivery data-order-id="'+esc(o.id)+'"><b>Delivery details</b><label>Recipient name<input name="recipientName" maxlength="160" value="'+esc(o.deliveryRecipientName||"")+'"></label><label>Recipient phone<input name="phone" maxlength="40" value="'+esc(o.deliveryPhone||"")+'"></label><label>Delivery address<textarea name="address" maxlength="1000">'+esc(o.deliveryAddress||"")+'</textarea></label><label>Delivery reference / tracking number<input name="reference" maxlength="120" value="'+esc(o.deliveryReference||"")+'"></label><label>Delivery instructions<textarea name="instructions" maxlength="1000">'+esc(o.deliveryInstructions||"")+'</textarea></label><button class="small-button" type="submit">Save delivery details</button><span class="form-feedback" role="status"></span></form><form class="crm-order-dispatch-form" data-order-dispatch data-order-id="'+esc(o.id)+'"><b>Dispatch and delivery record</b><label>Dispatch date<input type="date" name="dispatchDate" value="'+esc(o.dispatchDate||"")+'"></label><label>Delivery company / provider<input name="deliveryProvider" maxlength="160" value="'+esc(o.deliveryProvider||"")+'"></label><label>Driver / handler name<input name="driverName" maxlength="160" value="'+esc(o.driverName||"")+'"></label><label>Driver phone<input name="driverPhone" maxlength="40" value="'+esc(o.driverPhone||"")+'"></label><label>Proof-of-delivery reference<input name="proofOfDeliveryReference" maxlength="160" value="'+esc(o.proofOfDeliveryReference||"")+'"></label><label>Delivered date<input type="date" name="deliveredDate" value="'+esc(o.deliveredDate||"")+'"></label><button class="small-button" type="submit">Save dispatch record</button><span class="form-feedback" role="status"></span></form><form class="crm-order-confirmation-form" data-order-confirmation data-order-id="'+esc(o.id)+'"><b>Customer delivery confirmation</b><label>Received by<input name="receivedBy" maxlength="160" value="'+esc(o.deliveryReceivedBy||"")+'"></label><label>Relationship to customer<input name="relationship" maxlength="80" value="'+esc(o.deliveryReceiverRelationship||"")+'" placeholder="Customer, staff member, family member…"></label><label>Confirmation date<input type="date" name="confirmationDate" value="'+esc(o.deliveryConfirmationDate||"")+'"></label><label>Confirmation time<input type="time" name="confirmationTime" value="'+esc(o.deliveryConfirmationTime||"")+'"></label><label>Confirmation note<textarea name="note" maxlength="1000">'+esc(o.deliveryConfirmationNote||"")+'</textarea></label><button class="small-button" type="submit">Save customer confirmation</button><span class="form-feedback" role="status"></span></form><form class="crm-order-checklist-form" data-order-checklist data-order-id="'+esc(o.id)+'"><b>Fulfilment checklist</b><label><input type="checkbox" name="preparation" '+(o.fulfilmentChecklist?.preparation?'checked':'')+'> Preparation complete</label><label><input type="checkbox" name="qualityCheck" '+(o.fulfilmentChecklist?.qualityCheck?'checked':'')+'> Quality check complete</label><label><input type="checkbox" name="dispatch" '+(o.fulfilmentChecklist?.dispatch?'checked':'')+'> Dispatched</label><label><input type="checkbox" name="deliveryConfirmation" '+(o.fulfilmentChecklist?.deliveryConfirmation?'checked':'')+'> Delivery confirmed</label><button class="small-button" type="submit">Save checklist</button><span class="form-feedback" role="status"></span></form><form class="crm-order-case-form" data-order-case data-order-id="'+esc(o.id)+'"><b>Returns &amp; complaints</b><label>Case type<select name="type"><option value="complaint">Customer complaint</option><option value="return">Product return</option></select></label><label>Reason<input name="reason" maxlength="160" required placeholder="Damaged, missing, incorrect item…"></label><label>Details<textarea name="description" maxlength="3000" required placeholder="Describe the customer&#39;s issue and requested action"></textarea></label><button class="small-button" type="submit">Record case</button><span class="form-feedback" role="status"></span></form><div class="crm-order-cases" data-order-cases="'+esc(o.id)+'"></div><form class="crm-order-note-form" data-order-note data-order-id="'+esc(o.id)+'"><label>Fulfilment / customer-service note<textarea name="note" maxlength="3000" required placeholder="Record stock checks, delivery arrangements, customer updates or blockers"></textarea></label><button class="small-button" type="submit">Add note</button><button class="secondary-button" type="button" data-order-history="'+esc(o.id)+'">View progress history</button><span class="form-feedback" role="status"></span></form><div class="crm-order-history" id="order-history-'+esc(o.id)+'"></div></td></tr>').join("");
 return '<section class="panel crm-quotation-register"><div class="directory-heading"><div><h3>Order register</h3><p class="panel-sub">Orders created from accepted customer quotations. Update their operational progress here.</p></div><span>'+rows.length+' records</span></div><div class="crm-quote-status-summary">'+Object.keys(counts).map(k=>'<div><b>'+counts[k]+'</b><small>'+labels[k]+'</small></div>').join("")+'</div>'+(rows.length?'<div class="table-wrap"><table><thead><tr><th>Order / customer</th><th>Total</th><th>Status</th><th>Created</th><th>Next action</th></tr></thead><tbody>'+records+'</tbody></table></div>':'<div class="empty-state">No orders yet. When a customer accepts a quotation, staff can convert it into an order here.</div>')+'</section>';
}
function supportPerformanceView(data){
 const t=data?.tickets||{},s=data?.satisfaction||{},categories=data?.categories||[],monthly=data?.monthly||[];
 const rating=s.averageRating==null?"—":Number(s.averageRating).toFixed(2)+" / 5";
 const max=Math.max(1,...monthly.map(x=>x.tickets));
 return '<section class="panel"><div class="directory-heading"><div><h3>Customer Service Performance</h3><p class="panel-sub">Ticket workload, resolution progress and recorded customer satisfaction within your access scope.</p></div><span>'+esc(s.responses||0)+' feedback responses</span></div><div class="metric-grid"><article class="metric-card"><span>Total tickets</span><strong>'+esc(t.total||0)+'</strong></article><article class="metric-card"><span>Open tickets</span><strong>'+esc(t.open||0)+'</strong></article><article class="metric-card"><span>Resolved / closed</span><strong>'+esc(t.completed||0)+'</strong></article><article class="metric-card"><span>Urgent / high open</span><strong>'+esc(t.urgent||0)+'</strong></article><article class="metric-card"><span>Average satisfaction</span><strong>'+esc(rating)+'</strong></article><article class="metric-card"><span>Low ratings (1–2)</span><strong>'+esc(s.lowRatings||0)+'</strong></article></div><h4>Six-month ticket trend</h4>'+(monthly.length?'<div class="support-monthly-trend">'+monthly.map(x=>'<div class="support-month"><span>'+esc(x.month)+'</span><div class="support-bar-track"><i style="width:'+Math.round(x.tickets/max*100)+'%"></i></div><strong>'+esc(x.tickets)+'</strong><small>'+esc(x.completed)+' completed</small></div>').join("")+'</div>':'<p class="empty-state">No ticket activity yet.</p>')+'<h4>Ticket categories</h4>'+(categories.length?'<div class="table-wrap"><table><thead><tr><th>Category</th><th>Tickets</th><th>Average rating</th></tr></thead><tbody>'+categories.map(x=>'<tr><td>'+esc(x.category.replaceAll("_"," "))+'</td><td>'+esc(x.tickets)+'</td><td>'+esc(x.averageRating==null?"No ratings":Number(x.averageRating).toFixed(2)+" / 5")+'</td></tr>').join("")+'</tbody></table></div>':'<p class="empty-state">No category data available.</p>')+'<p class="panel-sub">Five-star responses: '+esc(s.fiveStar||0)+' · Average ticket age: '+esc(t.averageAgeDays||0)+' days. Age is measured from ticket creation to its latest update, not a verified resolution-time SLA.</p></section>';
}
function supportFeedbackRegisterView(rows){return '<section class="panel"><h3>Customer satisfaction register</h3><p class="panel-sub">Feedback recorded against completed support tickets.</p>'+(rows.length?'<div class="table-wrap"><table><thead><tr><th>Ticket</th><th>Customer</th><th>Rating</th><th>Feedback area</th><th>Comments</th><th>Received</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.ticketNumber)+'</td><td>'+esc(x.customerName)+'</td><td>'+esc(x.rating)+' / 5</td><td>'+esc(x.category.replaceAll("_"," "))+'</td><td>'+esc(x.comment||"—")+'</td><td>'+esc(new Date(x.receivedAt).toLocaleDateString())+'</td></tr>').join("")+'</tbody></table></div>':'<p class="empty-state">No customer feedback recorded yet.</p>')+'</section>';}
function supportDeskView(tickets){
 const categories=["general","product","service","technical","billing","delivery","other"];
 const statuses=["new","open","pending_customer","resolved","closed"];
 return '<section class="panel crm-support-desk"><div class="directory-heading"><div><h3>Customer Support &amp; Service Desk</h3><p class="panel-sub">Log and resolve customer questions and service issues, whether or not they relate to an order.</p></div><span>'+tickets.length+' tickets</span></div><form class="admin-form" data-support-ticket-create><div class="form-grid"><label>Customer name<input name="customerName" required maxlength="160"></label><label>Customer email<input name="customerEmail" type="email" maxlength="254"></label><label>Phone<input name="customerPhone" maxlength="40"></label><label>Category<select name="category">'+categories.map(x=>'<option value="'+x+'">'+x[0].toUpperCase()+x.slice(1)+'</option>').join("")+'</select></label><label>Priority<select name="priority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></label><label>Subject<input name="subject" required maxlength="200"></label></div><label>Customer request<textarea name="description" required maxlength="4000" rows="3"></textarea></label><button class="primary-button" type="submit">Create support ticket</button><p class="form-feedback" role="status"></p></form>'+(tickets.length?tickets.map(t=>'<article class="crm-support-ticket"><div class="crm-enquiry-top"><div><span class="crm-reference">'+esc(t.ticketNumber)+'</span><h4>'+esc(t.subject)+'</h4><p>'+esc(t.customerName)+' · '+esc(t.customerEmail||t.customerPhone||"No contact details")+'</p></div><span class="crm-priority '+(t.priority==="urgent"||t.priority==="high"?"urgent":"normal")+'">'+esc(t.priority.toUpperCase())+'</span></div><p>'+esc(t.description)+'</p><small>'+esc(t.category)+' · Updated '+esc(new Date(t.updatedAt).toLocaleString())+'</small><form data-support-ticket-update data-ticket-id="'+esc(t.id)+'"><label>Status<select name="status">'+statuses.map(s=>'<option value="'+s+'" '+(s===t.status?'selected':'')+'>'+s.replaceAll("_"," ")+'</option>').join("")+'</select></label><label>Priority<select name="priority">'+["low","normal","high","urgent"].map(s=>'<option value="'+s+'" '+(s===t.priority?'selected':'')+'>'+s+'</option>').join("")+'</select></label><label>Resolution / staff response<textarea name="resolution" maxlength="3000">'+esc(t.resolution||"")+'</textarea></label><button class="small-button" type="submit">Save ticket update</button><span class="form-feedback" role="status"></span></form><div class="support-comms"><button class="small-button" type="button" data-support-comms-load="'+esc(t.id)+'">View communication history</button><div data-support-comms-list="'+esc(t.id)+'"></div><form data-support-comms-create data-ticket-id="'+esc(t.id)+'"><div class="form-grid"><label>Channel<select name="channel"><option value="email">Email</option><option value="phone">Phone call</option><option value="whatsapp">WhatsApp</option><option value="internal_note">Internal note</option></select></label><label>Direction<select name="direction"><option value="outbound">Outgoing</option><option value="inbound">Incoming</option><option value="internal">Internal</option></select></label><label>Subject (optional)<input name="subject" maxlength="200"></label><label>Date and time<input type="datetime-local" name="occurredAt"></label></div><label>Conversation summary / message<textarea name="message" required maxlength="5000" rows="2"></textarea></label><button class="small-button" type="submit">Save communication record</button><span class="form-feedback" role="status"></span></form></div><div class="support-feedback"><h5>Customer satisfaction</h5><form data-support-feedback-create data-ticket-id="'+esc(t.id)+'"><div class="form-grid"><label>Customer rating<select name="rating"><option value="5">5 · Excellent</option><option value="4">4 · Good</option><option value="3">3 · Fair</option><option value="2">2 · Poor</option><option value="1">1 · Very poor</option></select></label><label>Feedback area<select name="category"><option value="overall">Overall experience</option><option value="staff_service">Staff service</option><option value="response_time">Response time</option><option value="product_quality">Product quality</option><option value="delivery">Delivery</option><option value="resolution">Issue resolution</option><option value="other">Other</option></select></label><label>Customer name<input name="customerName" value="'+esc(t.customerName)+'" required maxlength="160"></label></div><label>Customer comments<textarea name="comment" maxlength="3000" rows="2"></textarea></label><p class="panel-sub">Feedback can be recorded once this ticket is resolved or closed.</p><button class="small-button" type="submit" '+(["resolved","closed"].includes(t.status)?"":"disabled")+' >Record customer feedback</button><span class="form-feedback" role="status"></span></form></div></article>').join(""):'<div class="empty-state">No support tickets recorded.</div>')+'</section>';
}

async function loadOperationalModule(key){
 const target=$("#operationalModuleData");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading live records…</div>';
 try{
  if(["crm","partnerships","contracts","finance","people"].includes(key))await loadWorkspaceDivisions();
  if(key==="crm"){
   const [d,follow,summaryData,quoteData,ordersData,assigneeData,supportData,feedbackData,supportPerformanceData]=await Promise.all([api("/api/crm/enquiries"),api("/api/crm/follow-ups"),api("/api/crm/reports/activity-summary"),api("/api/quotations").catch(error=>({quotations:[],error})),api("/api/orders").catch(error=>({orders:[],error})),api("/api/orders/assignees").catch(error=>({assignees:[],error})),api("/api/crm/support-tickets").catch(error=>({tickets:[],error})),api("/api/crm/support-feedback").catch(error=>({feedback:[],error})),api("/api/crm/support-performance").catch(error=>({performance:null,error}))]);const a=d.enquiries||[],fups=follow.activities||[],summary=summaryData.summary||{},quoteRows=quoteData.quotations||[],orderRows=ordersData.orders||[],assignees=assigneeData.assignees||[],supportRows=supportData.tickets||[],feedbackRows=feedbackData.feedback||[],supportPerformance=supportPerformanceData.performance,quoteByEnquiry=new Map();quoteRows.forEach(q=>{if(!quoteByEnquiry.has(q.enquiryId))quoteByEnquiry.set(q.enquiryId,[]);quoteByEnquiry.get(q.enquiryId).push(q);});$("#moduleRecordCount").textContent=a.length+" enquiries · "+fups.length+" follow-ups due";
   target.innerHTML='<section class="crm-followup-dashboard"><div class="metric-grid"><article class="metric-card"><div class="metric-label">Open activities</div><div class="metric-value">'+esc(summary.open??0)+'</div></article><article class="metric-card"><div class="metric-label">Overdue follow-ups</div><div class="metric-value">'+esc(summary.overdue??0)+'</div></article><article class="metric-card"><div class="metric-label">Due in 7 days</div><div class="metric-value">'+esc(summary.dueNext7Days??0)+'</div></article><article class="metric-card"><div class="metric-label">Completed</div><div class="metric-value">'+esc(summary.completed??0)+'</div></article></div><h3>Follow-up attention list</h3>'+(fups.length?fups.map(x=>'<article class="crm-followup-item"><div><b>'+esc(x.subject)+'</b><p>'+esc(x.activityType.replaceAll("_"," "))+' · '+esc(x.enquiryId?"Customer enquiry":"CRM activity")+'</p><small class="'+(new Date(x.dueAt)<new Date()?"crm-overdue":"")+'">'+(new Date(x.dueAt)<new Date()?"OVERDUE · ":"Due · ")+esc(new Date(x.dueAt).toLocaleString())+'</small>'+(x.description?'<p>'+esc(x.description)+'</p>':'')+'</div><button class="small-button" type="button" data-followup-complete="'+esc(x.id)+'">Mark complete</button></article>').join(""):'<p class="empty-state">No overdue or upcoming follow-ups in the next 7 days.</p>')+'</section>'+quotationRegisterView(quoteRows)+(quoteData.error?'<div class="empty-state">Quotation storage is not available yet. Apply migrations 0030–0033 before using quotations and orders.</div>':"")+ordersRegisterView(orderRows,assignees)+(ordersData.error?'<div class="empty-state">Order records are not available until migration 0033 is applied.</div>':"")+supportPerformanceView(supportPerformance)+supportDeskView(supportRows)+supportFeedbackRegisterView(feedbackRows)+'<h3>Customer enquiries</h3>'+(a.length?a.map(x=>'<article class="crm-enquiry-card"><div class="crm-enquiry-top"><div><span class="crm-reference">'+esc(x.referenceCode)+'</span><h3>'+esc(x.contactName)+'</h3><p>'+esc(x.subject)+'</p></div><span class="crm-priority '+(x.urgency==="urgent"?"urgent":"normal")+'">'+(x.urgency==="urgent"?"URGENT":"NORMAL")+'</span></div><div class="crm-enquiry-contact"><span>'+esc(x.contactEmail||"No email")+'</span><span>'+esc(x.contactPhone||"No phone")+'</span><span>'+esc(x.purpose||"discussion")+'</span><span>'+esc(x.source||"Website / other")+'</span></div>'+(["WEB-8D3AE68D05","WEB-C7F0FA61E2","WEB-3F6E7FA3AB"].includes(x.referenceCode)&&currentUser&&currentUser.roles.includes("super_admin")?'<div class="crm-notification-retry"><button class="secondary-button" type="button" data-enquiry-notification-retry="'+esc(x.referenceCode)+'">Retry customer &amp; staff emails</button><span class="form-feedback" role="status" aria-live="polite"></span><small>Restricted to this approved enquiry reference and super administrators.</small></div>':'')+(x.contactPhone?whatsappCustomerLink(x.contactPhone,"Hello "+x.contactName+", thank you for contacting ARFTECH LIMITED. We are following up on your enquiry "+x.referenceCode+" regarding "+x.subject+". Your current status is "+x.status+". Please reply here if you need further assistance."):"")+(x.customerMessage?'<div class="crm-customer-message"><b>Customer notes</b><p>'+esc(x.customerMessage)+'</p></div>':'')+'<form class="crm-enquiry-update" data-enquiry-update="'+esc(x.id)+'"><label>Status<select name="status">'+["new","qualified","proposal","won","lost","closed"].map(s=>'<option value="'+s+'"'+(x.status===s?" selected":"")+'>'+s.replaceAll("_"," ")+'</option>').join("")+'</select></label><label>Next follow-up<input name="nextActionAt" type="datetime-local" value="'+(x.nextActionAt?new Date(x.nextActionAt).toISOString().slice(0,16):"")+'"></label><button class="small-button" type="submit">Save update</button></form><button class="secondary-button" type="button" data-enquiry-timeline="'+esc(x.id)+'">Open activity timeline</button><div class="crm-activity-timeline" id="enquiry-timeline-'+esc(x.id)+'"></div><details class="crm-quote-builder"><summary>Prepare price quotation</summary><form data-quotation-form data-enquiry-id="'+esc(x.id)+'"><label>Item / service description<input name="description" required maxlength="240" value="'+esc(x.subject)+'"></label><label>Currency<select name="currency"><option value="NGN">NGN · Nigerian naira</option><option value="USD">USD · US dollar</option><option value="GBP">GBP · Pound sterling</option><option value="EUR">EUR · Euro</option></select></label><label>Quantity<input name="quantity" type="number" min="0.01" step="0.01" value="1" required></label><label>Unit price<input name="unitPrice" type="number" min="0" step="0.01" required></label><label>Discount amount<input name="discountAmount" type="number" min="0" step="0.01" value="0"></label><label>Delivery fee<input name="deliveryFee" type="number" min="0" step="0.01" value="0"></label><label>Tax amount<input name="taxAmount" type="number" min="0" step="0.01" value="0"></label><label>Valid until<input name="validUntil" type="date"></label><label>Notes<textarea name="notes" maxlength="4000"></textarea></label><button class="primary-button" type="submit">Save quotation</button><p class="form-feedback" role="status"></p></form></details>'+(quoteByEnquiry.get(x.id)||[]).map(q=>'<div class="crm-quote-record"><div><b>'+esc(q.quoteNumber)+'</b><small>'+esc(q.currency)+' '+Number(q.totalAmount).toLocaleString()+' · '+esc(q.status.replaceAll("_"," "))+'</small></div><button class="small-button" type="button" data-quotation-preview="'+encodeURIComponent(JSON.stringify(q))+'">Preview / Print</button>'+(q.status==="pending_approval"&&currentUser.roles.some(r=>["super_admin","executive"].includes(r))?'<button class="small-button" data-quotation-action="approve" data-quotation-id="'+esc(q.id)+'">Approve discount</button><button class="small-button" data-quotation-action="reject" data-quotation-id="'+esc(q.id)+'">Reject quote</button>':"")+(["draft","approved"].includes(q.status)?(quoteData.emailDeliveryConfigured?'<button class="small-button" data-quotation-action="send" data-quotation-id="'+esc(q.id)+'">Send by email</button>':'<small>Email delivery not configured</small>'):"")+'</div>'+(['draft','pending_approval','approved'].includes(q.status)?'<details class="crm-quote-builder"><summary>Edit quotation</summary><form data-quotation-edit data-quotation-id="'+esc(q.id)+'" data-enquiry-id="'+esc(q.enquiryId)+'"><label>Item / service description<input name="description" required maxlength="240" value="'+esc((q.items&&q.items[0]&&q.items[0].description)||'')+'"></label><label>Quantity<input name="quantity" type="number" min="0.01" step="0.01" value="'+esc((q.items&&q.items[0]&&q.items[0].quantity)||1)+'" required></label><label>Unit price (NGN)<input name="unitPrice" type="number" min="0" step="0.01" value="'+esc((q.items&&q.items[0]&&q.items[0].unitPrice)||0)+'" required></label><label>Discount (NGN)<input name="discountAmount" type="number" min="0" step="0.01" value="'+esc(q.discountAmount)+'"></label><label>Delivery fee (NGN)<input name="deliveryFee" type="number" min="0" step="0.01" value="'+esc(q.deliveryFee)+'"></label><label>Tax (NGN)<input name="taxAmount" type="number" min="0" step="0.01" value="'+esc(q.taxAmount)+'"></label><label>Valid until<input name="validUntil" type="date" value="'+esc(q.validUntil||'')+'"></label><label>Notes<textarea name="notes" maxlength="4000">'+esc(q.notes||'')+'</textarea></label><button class="primary-button" type="submit">Save quotation changes</button><p class="form-feedback" role="status"></p></form></details>':'')+'</div>').join("")+'</article>').join(""):'<div class="empty-state">No enquiries have been recorded for your authorised scope.</div>');
   orderRows.forEach(order=>loadOrderCases(order.id));
  }else if(key==="partnerships"){
   const [p,o,v]=await Promise.all([api("/api/partnerships/partners"),api("/api/partnerships/opportunities"),api("/api/partnerships/proposals")]);
   const partners=p.partners||[],opps=o.opportunities||[],proposals=v.proposals||[];$("#moduleRecordCount").textContent=partners.length+" partners · "+opps.length+" opportunities · "+proposals.length+" proposals";
   target.innerHTML='<h4>Partners</h4>'+moduleTable(["Partner","Type","Status","Contact","Email"],partners.map(x=>[x.name,x.partnerType,x.status,x.contactName,x.contactEmail]))+'<h4>Opportunities</h4>'+moduleTable(["Reference","Opportunity","Division","Stage","Value"],opps.map(x=>[x.referenceCode,x.title,divisionLabel(x.divisionId),x.stage,x.estimatedValue?(x.estimatedValue+" "+x.currency):"—"]))+'<h4>Proposals</h4>'+moduleTable(["Reference","Proposal","Version","Status"],proposals.map(x=>[x.referenceCode,x.title,x.version,x.status]));
  }else if(key==="contracts"){
   const [c,r,m]=await Promise.all([api("/api/contracts"),api("/api/contracts/renewals?days=60"),api("/api/delivery/milestones")]);
   const contracts=c.contracts||[],renewals=r.renewals||[],milestones=m.milestones||[];$("#moduleRecordCount").textContent=contracts.length+" contracts · "+renewals.length+" renewals · "+milestones.length+" milestones";
   target.innerHTML='<h4>Contract register</h4>'+moduleTable(["Reference","Counterparty","Title","Division","Status","Expiry"],contracts.map(x=>[x.referenceCode,x.counterpartyName,x.title,divisionLabel(x.divisionId),x.status,x.expiryDate]))+'<h4>Renewals due</h4>'+moduleTable(["Contract","Counterparty","Expiry"],renewals.map(x=>[x.referenceCode,x.counterpartyName,x.expiryDate]))+'<h4>Delivery milestones</h4>'+moduleTable(["Reference","Milestone","Status","Due"],milestones.map(x=>[x.referenceCode,x.title,x.status,x.dueDate]));
  }else if(key==="finance"){
   const [s,r,b,f]=await Promise.all([api("/api/finance/suppliers"),api("/api/finance/requisitions"),api("/api/finance/budgets"),api("/api/finance/summary?currency=NGN")]);
   const suppliers=s.suppliers||[],reqs=r.requisitions||[],budgets=b.budgets||[],summary=f.summary||{};$("#moduleRecordCount").textContent=suppliers.length+" suppliers · "+reqs.length+" requisitions · "+budgets.length+" budgets";
   target.innerHTML='<div class="metric-grid"><article class="metric-card"><div class="metric-label">Pending requisitions</div><div class="metric-value">'+esc(summary.pendingRequisitions??0)+'</div></article><article class="metric-card"><div class="metric-label">Approved commitments</div><div class="metric-value">'+esc(summary.approvedCommitments??"0.00")+' NGN</div></article><article class="metric-card"><div class="metric-label">Recorded spend</div><div class="metric-value">'+esc(summary.recordedSpend??"0.00")+' NGN</div></article></div><h4>Suppliers</h4>'+moduleTable(["Supplier","Email","Phone","Status"],suppliers.map(x=>[x.name,x.email,x.phone,x.status]))+'<h4>Purchase requisitions</h4>'+moduleTable(["Reference","Title","Division","Amount","Status"],reqs.map(x=>[x.referenceCode,x.title,divisionLabel(x.divisionId),x.amount+" "+x.currency,x.status]))+'<h4>Budgets</h4>'+moduleTable(["Division","Year","Allocated","Committed","Spent"],budgets.map(x=>[divisionLabel(x.divisionId),x.fiscalYear,x.allocatedAmount+" "+x.currency,x.committedAmount,x.spentAmount]));
  }else if(key==="people"){
   const [s,l,a,n]=await Promise.all([api("/api/hr/staff"),api("/api/hr/leave-requests"),api("/api/hr/attendance"),api("/api/hr/announcements")]);
   const staff=s.staff||[],leave=l.leaveRequests||[],attendance=a.attendance||[],announcements=n.announcements||[];$("#moduleRecordCount").textContent=staff.length+" staff · "+leave.length+" leave requests · "+attendance.length+" attendance records · "+announcements.length+" announcements";
   target.innerHTML='<h4>Staff directory</h4>'+moduleTable(["Employee","Code","Division","Job title","Status"],staff.map(x=>[x.displayName,x.employeeCode,divisionLabel(x.divisionId),x.jobTitle,x.employmentStatus]))+'<h4>Leave requests</h4>'+moduleTable(["Type","Start","End","Status","Reason"],leave.map(x=>[x.leaveType,x.startDate,x.endDate,x.status,x.reason]))+'<h4>Attendance</h4>'+moduleTable(["Work date","Clock in","Clock out","Status"],attendance.map(x=>[x.workDate,new Date(x.clockInAt).toLocaleTimeString(),x.clockOutAt?new Date(x.clockOutAt).toLocaleTimeString():"Open",x.status]))+'<h4>Announcements</h4>'+moduleTable(["Title","Audience","Published"],announcements.map(x=>[x.title,x.divisionId?divisionLabel(x.divisionId):"Organisation",new Date(x.publishedAt).toLocaleString()]));
  }else if(key==="reports"){
   const d=await api("/api/executive/overview"),o=d.organisation||{},divisions=d.divisions||[];
   $("#moduleRecordCount")?.remove();
   const reportGeneratedAt=new Date(),reportReference="ARF-EXEC-"+reportGeneratedAt.toISOString().slice(0,10).replaceAll("-","");executiveReportExportData={generatedAt:reportGeneratedAt.toISOString(),reference:reportReference,organisation:o,divisions};const metricRows=[["Active projects",o.activeProjects],["Projects at risk",o.projectsAtRisk],["Open tasks",o.openTasks],["Overdue tasks",o.overdueTasks],["Open enquiries",o.openEnquiries],["Pending approvals",o.pendingApprovals]];const performanceKeys=[["Active projects","activeProjects"],["Open tasks","openTasks"],["Open enquiries","openEnquiries"]];const maxima=Object.fromEntries(performanceKeys.map(([label,key])=>[key,Math.max(1,...divisions.map(d=>Number(d[key])||0))]));target.innerHTML='<section class="executive-report-brand"><div class="executive-report-brandline"><span class="executive-report-mark">A.</span><div><b>ARFTECH LIMITED</b><small>INNOVATING AFRICA. EMPOWERING THE WORLD.</small></div></div><div class="executive-report-heading"><div><span class="eyebrow">MANAGEMENT INFORMATION · CONFIDENTIAL</span><h2>Executive Operations Report</h2><p>Organisation-wide performance and divisional activity summary</p></div><dl><dt>Report reference</dt><dd>'+esc(reportReference)+'</dd><dt>Generated</dt><dd>'+esc(reportGeneratedAt.toLocaleString())+'</dd><dt>Classification</dt><dd>INTERNAL · CONFIDENTIAL</dd></dl></div></section><div class="report-cost-note">These indicators reuse the existing organisation-scoped executive summary. No duplicate reporting records or new database tables are created.</div><div class="metric-grid">'+metricRows.map(x=>'<article class="metric-card"><div class="metric-label">'+esc(x[0])+'</div><div class="metric-value">'+esc(x[1]??0)+'</div><div class="metric-note">Existing live operational data</div></article>').join('')+'</div><section class="panel report-performance"><h3>Division performance</h3><p class="panel-sub">Compare authorised divisions using the same live summary.</p>'+(divisions.length?divisions.map(d=>'<article class="division-performance"><b>'+esc(d.divisionName||d.name||d.divisionId)+'</b>'+performanceKeys.map(([label,key])=>{const value=Number(d[key])||0;return '<div class="division-performance-row"><span>'+label+'</span><div class="division-performance-track"><i style="width:'+Math.min(100,value/maxima[key]*100)+'%"></i></div><strong>'+value+'</strong></div>';}).join('')+'</article>').join(''):'<div class="empty-state">No division metrics are available for your authorised scope.</div>')+'</section><section class="panel"><h3>Detailed figures</h3>'+moduleTable(["Division","Active projects","Open tasks","Open enquiries"],divisions.map(x=>[x.divisionName||x.name||x.divisionId,x.activeProjects,x.openTasks,x.openEnquiries]))+'</section><footer class="executive-report-footer"><span>ARFTECH LIMITED · '+esc(reportReference)+'</span><span>INTERNAL · CONFIDENTIAL · AUTHORISED RECIPIENTS ONLY</span><p>This report is a point-in-time summary of records visible to the signed-in user when generated. Confirm material decisions against the relevant live operational record.</p></footer>';
  }
 }catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'. The API is connected, but this module could not load its authorised records. Check role permissions and the database connection.</div>';const count=$("#moduleRecordCount");if(count)count.textContent="Unavailable";}
}
document.addEventListener("click",async event=>{
 const done=event.target.closest("[data-followup-complete]");if(done){done.disabled=true;try{await api("/api/crm/activities/"+encodeURIComponent(done.dataset.followupComplete),{method:"PATCH",body:JSON.stringify({completed:true})});done.closest(".crm-followup-item").remove();}catch(error){done.disabled=false;alert(error.message);}return;}
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("#resendConnectivityCheck");
 if(!button)return;
 if(!currentUser||!currentUser.roles.includes("super_admin")){alert("Super administrator access is required.");return;}
 if(!confirm("Check connectivity to Resend using the configured server secret? This performs an authenticated GET only. No email will be sent and no customer enquiry will be changed."))return;
 button.disabled=true;
 const original=button.textContent;
 button.textContent="Checking Resend…";
 let feedback=$("#resendConnectivityFeedback");
 if(!feedback){feedback=document.createElement("span");feedback.id="resendConnectivityFeedback";feedback.className="form-feedback";button.insertAdjacentElement("afterend",feedback);}
 feedback.textContent="Checking authenticated Resend API connectivity…";
 try{
  const result=await api("/api/catalogue/email/connectivity-check",{method:"POST",body:JSON.stringify({})});
  const timeout=result.timeoutSignal||{};
  const network=result.workerNetwork||{};
  const resend=result.resendApi||{};
  const detail=item=>(Number.isInteger(item.httpStatus)?" · HTTP "+item.httpStatus:"")+(item.providerErrorCode?" · "+String(item.providerErrorCode):"")+(item.errorName?" · "+String(item.errorName):"")+(item.causeName?" · cause "+String(item.causeName):"")+(item.causeCode?" · code "+String(item.causeCode):"");
  const networkText=network.status==="reachable"?"General HTTPS: reachable"+detail(network):network.status==="http_error"?"General HTTPS: endpoint responded with an HTTP error"+detail(network):"General HTTPS: "+String(network.status||"diagnostic unavailable")+detail(network);
  const resendText=resend.status==="accepted"?"Resend: API reachable; authenticated domains request accepted"+detail(resend):resend.status==="provider_rejected"?"Resend: API reachable, but provider rejected the request"+detail(resend):"Resend: "+String(resend.status||"diagnostic unavailable")+detail(resend);
  const timeoutText=timeout.created===true?"Timeout signal: created":"Timeout signal: creation failed"+(timeout.errorName?" · "+String(timeout.errorName):"");
  feedback.textContent=timeoutText+" | "+networkText+" | "+resendText+". No email sent.";
 }catch(error){feedback.textContent="Connectivity check failed: "+(error.message||"request unavailable")+". No email sent.";}
 finally{button.disabled=false;button.textContent=original;}
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("[data-enquiry-notification-retry]");
 if(!button)return;
 const card=button.closest(".crm-enquiry-card");
 const referenceCode=button.dataset.enquiryNotificationRetry;
 const feedback=button.parentElement?.querySelector(".form-feedback");
 if(!card||!referenceCode||!confirm("Retry the customer acknowledgement and ARFTECH staff notification for enquiry "+referenceCode+" only? No new enquiry will be created."))return;
 button.disabled=true;
 if(feedback)feedback.textContent="Retrying both notification channels…";
 try{
  const result=await api("/api/catalogue/enquiries/"+encodeURIComponent(referenceCode)+"/notifications/retry",{method:"POST",body:JSON.stringify({customerAcknowledgement:true,staffNotification:true})});
  const delivery=result.delivery||result;
  const customer=delivery.customerAcknowledgementSent===true;
  const staff=delivery.staffNotificationSent===true;
  const diagnosticLabel=diagnostic=>{
   if(!diagnostic||typeof diagnostic!=="object")return "not confirmed (diagnostic unavailable)";
   const status=String(diagnostic.status||"not_confirmed");
   if(status==="accepted")return "provider accepted"+(Number.isInteger(diagnostic.httpStatus)?" (HTTP "+diagnostic.httpStatus+")":"");
   if(status==="provider_rejected")return "provider rejected"+(Number.isInteger(diagnostic.httpStatus)?" (HTTP "+diagnostic.httpStatus+")":"")+(diagnostic.providerErrorCode?" · "+String(diagnostic.providerErrorCode):"");
   if(status==="invalid_provider_response")return "provider response missing message ID"+(Number.isInteger(diagnostic.httpStatus)?" (HTTP "+diagnostic.httpStatus+")":"");
   if(status==="transport_timeout")return "request timed out"+(diagnostic.errorName?" · "+String(diagnostic.errorName):"");
   if(status==="transport_error")return "network/transport error"+(diagnostic.errorName?" · "+String(diagnostic.errorName):"");
   if(status==="missing_recipient")return "recipient address missing";
   if(status==="not_requested")return "not requested";
   return "not confirmed";
  };
  const customerDetail=diagnosticLabel(delivery.customerAcknowledgementDiagnostic);
  const staffDetail=diagnosticLabel(delivery.staffNotificationDiagnostic);
  if(feedback)feedback.textContent="Delivery diagnostics — customer acknowledgement: "+customerDetail+"; staff notification: "+staffDetail+". Provider acceptance does not confirm inbox delivery.";
  button.textContent="Retry completed";
  button.disabled=true;
 }catch(error){
  if(feedback)feedback.textContent=error.message==="notification_already_confirmed"?"A successful notification for this channel is already recorded.":error.message==="approved_enquiry_not_found"?"The approved enquiry was not found in this organisation.":(error.message||"Notification retry failed.")+". No new enquiry was created.";
  button.disabled=false;
 }
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("[data-enquiry-timeline]");if(!button)return;
 const enquiryId=button.dataset.enquiryTimeline,host=document.getElementById("enquiry-timeline-"+enquiryId);if(!host)return;
 button.disabled=true;host.innerHTML='<div class="empty-state">Loading activity history…</div>';
 try{const d=await api("/api/crm/activities?enquiryId="+encodeURIComponent(enquiryId));const activities=d.activities||[];
  host.innerHTML='<section class="crm-activity-panel"><h4>Customer activity timeline</h4>'+(activities.length?activities.map(a=>'<article class="crm-activity-item"><b>'+esc(a.activityType.replaceAll("_"," "))+' · '+esc(a.subject)+'</b><small>'+esc(new Date(a.createdAt).toLocaleString())+'</small>'+(a.description?'<p>'+esc(a.description)+'</p>':'')+(a.outcome?'<p><b>Outcome:</b> '+esc(a.outcome)+'</p>':'')+'</article>').join(""):'<p class="empty-state">No activity recorded yet.</p>')+'<form class="crm-activity-form" data-enquiry-activity="'+esc(enquiryId)+'"><label>Activity type<select name="activityType"><option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option><option value="note">Note</option><option value="task">Task</option></select></label><label>Subject<input name="subject" required minlength="2" maxlength="200" placeholder="e.g. Called customer"></label><label>Details<textarea name="description" maxlength="4000" placeholder="Record the discussion or action"></textarea></label><label>Outcome<input name="outcome" maxlength="500" placeholder="Optional outcome"></label><label>Follow-up due<input name="dueAt" type="datetime-local"></label><button class="primary-button" type="submit">Add to timeline</button><p class="form-feedback" role="status"></p></form></section>';
 }catch(error){host.innerHTML='<div class="empty-state">'+esc(error.message)+'</div>';}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target.closest("[data-enquiry-activity]");if(!form)return;event.preventDefault();
 const enquiryId=form.dataset.enquiryActivity,feedback=form.querySelector(".form-feedback"),v=Object.fromEntries(new FormData(form));
 const submit=form.querySelector('button[type="submit"]');submit.disabled=true;feedback.textContent="Saving activity…";
 try{await api("/api/crm/activities",{method:"POST",body:JSON.stringify({enquiryId,activityType:v.activityType,subject:String(v.subject).trim(),description:String(v.description||"").trim()||null,outcome:String(v.outcome||"").trim()||null,dueAt:v.dueAt?new Date(v.dueAt).toISOString():null})});
  const trigger=document.querySelector('[data-enquiry-timeline="'+CSS.escape(enquiryId)+'"]');if(trigger)trigger.click();
 }catch(error){feedback.textContent=error.message;submit.disabled=false;}
});

document.addEventListener("submit",async event=>{
 const form=event.target;if(form.id!=="emailTestForm")return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=$("#emailTestFeedback"),email=String(new FormData(form).get("email")||"").trim();
 if(button)button.disabled=true;if(feedback)feedback.textContent="Sending test message…";
 try{await api("/api/admin/email-test",{method:"POST",body:JSON.stringify({email})});if(feedback)feedback.textContent="The email provider accepted the test message for "+email+". Check the inbox and spam folder.";form.reset();}
 catch(error){if(feedback)feedback.textContent=error.message==="email_delivery_not_configured"?"Email delivery is not configured on this service.":error.message==="test_email_delivery_failed"?"The email provider rejected the test message. Check the sender configuration and provider logs.":error.message;}
 finally{if(button)button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-enquiry-update]"))return;event.preventDefault();
 const id=form.dataset.enquiryUpdate,values=new FormData(form),status=String(values.get("status")||"new"),rawDate=String(values.get("nextActionAt")||"");
 const payload={status,nextActionAt:rawDate?new Date(rawDate).toISOString():null};
 const button=form.querySelector('button[type="submit"]');if(button){button.disabled=true;button.textContent="Saving…";}
 try{await api("/api/crm/enquiries/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify(payload)});await loadOperationalModule("crm");}
 catch(error){alert("Could not update enquiry: "+error.message);if(button){button.disabled=false;button.textContent="Save update";}}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-quotation-edit]"))return;event.preventDefault();
 const v=Object.fromEntries(new FormData(form)),feedback=form.querySelector(".form-feedback"),button=form.querySelector('button[type="submit"]');
 feedback.textContent="Updating quotation…";button.disabled=true;
 try{
  const body={enquiryId:form.dataset.enquiryId,currency:"NGN",items:[{description:v.description.trim(),quantity:Number(v.quantity),unitPrice:Number(v.unitPrice)}],discountAmount:Number(v.discountAmount||0),deliveryFee:Number(v.deliveryFee||0),taxAmount:Number(v.taxAmount||0),notes:v.notes.trim()||null,validUntil:v.validUntil||null};
  const result=await api("/api/quotations/"+encodeURIComponent(form.dataset.quotationId),{method:"PATCH",body:JSON.stringify(body)});
  feedback.textContent="Quotation updated. Status: "+result.quotation.status.replaceAll("_"," ")+".";
  await loadOperationalModule("crm");
 }catch(error){feedback.textContent=error.message||"Quotation could not be updated.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-quotation-form]"))return;event.preventDefault();
 const v=Object.fromEntries(new FormData(form)),feedback=form.querySelector(".form-feedback"),button=form.querySelector('button[type="submit"]');
 feedback.textContent="Saving quotation…";button.disabled=true;
 try{
  const body={enquiryId:form.dataset.enquiryId,currency:v.currency||"NGN",items:[{description:v.description.trim(),quantity:Number(v.quantity),unitPrice:Number(v.unitPrice)}],discountAmount:Number(v.discountAmount||0),deliveryFee:Number(v.deliveryFee||0),taxAmount:Number(v.taxAmount||0),notes:v.notes.trim()||null,validUntil:v.validUntil||null};
  const result=await api("/api/quotations",{method:"POST",body:JSON.stringify(body)});
  feedback.textContent="Quotation "+result.quotation.quoteNumber+" saved ("+result.quotation.status.replaceAll("_"," ")+").";
  await loadOperationalModule("crm");
 }catch(error){feedback.textContent=error.message||"Quotation could not be saved.";}
 finally{button.disabled=false;}
});

document.addEventListener("submit",async event=>{
 const form=event.target.closest("[data-quotation-response]");
 if(!form)return;
 event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),values=Object.fromEntries(new FormData(form));
 button.disabled=true;feedback.textContent="Saving customer response…";
 try{
  await api("/api/quotations/"+encodeURIComponent(form.dataset.quotationId)+"/customer-response",{method:"POST",body:JSON.stringify({response:values.response,note:values.note||null})});
  feedback.textContent="Customer response recorded. Refreshing quotation register…";
  await loadOperationalModule("crm");
 }catch(error){feedback.textContent=error.message||"Could not record the response.";button.disabled=false;}
});
document.addEventListener("click",async event=>{
 const reviseButton=event.target.closest("[data-quotation-revise]");
 if(!reviseButton)return;
 reviseButton.disabled=true;const original=reviseButton.textContent;reviseButton.textContent="Creating…";
 try{
  const result=await api("/api/quotations/"+encodeURIComponent(reviseButton.dataset.quotationRevise)+"/revisions",{method:"POST",body:JSON.stringify({})});
  window.alert("Revision "+result.quotation.quoteNumber+" created as a draft. Open the original customer enquiry in CRM to edit the new quotation before sending it.");
  await loadOperationalModule("crm");
 }catch(error){window.alert(error.message||"Could not create the quotation revision.");reviseButton.disabled=false;reviseButton.textContent=original;}
});
document.addEventListener("click",async event=>{
 const historyButton=event.target.closest("[data-quotation-history]");
 if(!historyButton)return;
 const panel=document.getElementById("quotation-history-"+historyButton.dataset.quotationHistory);
 if(!panel)return;
 if(!panel.hidden){panel.hidden=true;historyButton.textContent="Activity history";return;}
 panel.hidden=false;panel.innerHTML='<p class="empty-state">Loading quotation history…</p>';historyButton.textContent="Hide history";
 try{
  const result=await api("/api/quotations/"+encodeURIComponent(historyButton.dataset.quotationHistory)+"/history");
  const labels={"crm.quotation.created":"Quotation created","crm.quotation.updated":"Quotation edited","crm.quotation.approved":"Discount approved","crm.quotation.rejected":"Quotation rejected","crm.quotation.email_sent":"Quotation emailed"};
  const entries=result.history||[];
  panel.innerHTML=entries.length?'<ol class="crm-quotation-history-list">'+entries.map(item=>'<li><b>'+esc(labels[item.action]||item.action)+'</b><small>'+esc(item.actorName||"Authorised staff")+' · '+esc(new Date(item.occurredAt).toLocaleString())+'</small>'+(item.metadata&&item.metadata.decisionNote?'<p>'+esc(item.metadata.decisionNote)+'</p>':'')+'</li>').join("")+'</ol>':'<p class="empty-state">No recorded activity is available for this quotation yet.</p>';
 }catch(error){panel.innerHTML='<p class="form-feedback">'+esc(error.message||"Quotation history could not be loaded.")+'</p>';}
});
document.addEventListener("click",event=>{
 const button=event.target.closest("[data-quotation-preview]");if(!button)return;
 let q;try{q=JSON.parse(decodeURIComponent(button.dataset.quotationPreview));}catch{return alert("Quotation preview could not be opened.");}
 const preview=window.open("","_blank");if(!preview)return alert("Please allow pop-ups to preview and print this quotation.");
 const escHtml=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const money=value=>Number(value||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
 const rows=(q.items||[]).map(item=>"<tr><td>"+escHtml(item.description)+"</td><td>"+money(item.quantity)+"</td><td>"+escHtml(q.currency)+" "+money(item.unitPrice)+"</td><td>"+escHtml(q.currency)+" "+money(item.lineTotal??(Number(item.quantity)*Number(item.unitPrice)))+"</td></tr>").join("");
 const html="<!doctype html><html><head><meta charset='utf-8'><title>"+escHtml(q.quoteNumber)+" — ARFTECH quotation</title><style>body{font:14px Arial,sans-serif;color:#222;max-width:850px;margin:40px auto;padding:0 28px}header{border-bottom:3px solid #333;padding-bottom:18px;margin-bottom:28px}.brand{font-size:22px;font-weight:700;letter-spacing:2px}.motto{color:#555;font-size:12px}h1{font-size:26px;margin:26px 0 8px}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{padding:12px 9px;border-bottom:1px solid #ddd;text-align:left}th{background:#f3f3f3}.totals{width:330px;margin-left:auto}.totals div{display:flex;justify-content:space-between;padding:6px}.grand{font-size:20px;font-weight:bold;border-top:2px solid #333;margin-top:8px;padding-top:12px!important}.notes{white-space:pre-wrap;margin-top:24px}.foot{border-top:1px solid #ddd;margin-top:50px;padding-top:14px;color:#555;font-size:12px}@media print{body{margin:12mm auto;padding:0}button{display:none}}</style></head><body><header><div class='brand'>ARFTECH LIMITED</div><div class='motto'>Innovating Africa. Empowering the World.</div></header><h1>PRICE QUOTATION</h1><p><b>Quotation:</b> "+escHtml(q.quoteNumber)+"</p><p><b>Prepared for:</b> "+escHtml(q.customerName)+"<br><b>Email:</b> "+escHtml(q.customerEmail)+"</p><p><b>Date:</b> "+escHtml(q.createdAt?new Date(q.createdAt).toLocaleDateString():"")+(q.validUntil?"<br><b>Valid until:</b> "+escHtml(q.validUntil):"")+"</p><table><thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>"+rows+"</tbody></table><section class='totals'><div><span>Subtotal</span><b>"+escHtml(q.currency)+" "+money(q.subtotal)+"</b></div><div><span>Discount</span><b>"+escHtml(q.currency)+" "+money(q.discountAmount)+"</b></div><div><span>Delivery</span><b>"+escHtml(q.currency)+" "+money(q.deliveryFee)+"</b></div><div><span>Tax</span><b>"+escHtml(q.currency)+" "+money(q.taxAmount)+"</b></div><div class='grand'><span>Total</span><span>"+escHtml(q.currency)+" "+money(q.totalAmount)+"</span></div></section>"+(q.notes?"<div class='notes'><b>Notes</b><p>"+escHtml(q.notes)+"</p></div>":"")+"<div class='foot'>Thank you for considering ARFTECH LIMITED.<br>Innovating Africa. Empowering the World.</div><p><button onclick='window.print()'>Print / Save as PDF</button></p></body></html>";
 preview.document.open();preview.document.write(html);preview.document.close();
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("[data-quotation-action]");if(!button)return;
 const action=button.dataset.quotationAction,id=button.dataset.quotationId;
 button.disabled=true;
 try{await api("/api/quotations/"+encodeURIComponent(id)+"/"+action,{method:"POST",body:"{}"});await loadOperationalModule("crm");}
 catch(error){button.disabled=false;alert(error.message==="quotation_email_not_configured"?"Quotation email is not configured yet. Add RESEND_API_KEY and EMAIL_FROM to the Command Centre API environment.":error.message||"Quotation action failed.");}
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("[data-order-convert]");if(!button)return;
 button.disabled=true;const original=button.textContent;button.textContent="Creating order…";
 try{const result=await api("/api/quotations/"+encodeURIComponent(button.dataset.orderConvert)+"/convert-to-order",{method:"POST",body:"{}"});alert((result.created?"Order created: ":"This quotation already has an order: ")+result.order.orderNumber);await loadOperationalModule("crm");}
 catch(error){alert(error.message==="customer_acceptance_required"?"Record the customer's acceptance before converting this quotation.":error.message||"Could not convert quotation to order.");button.disabled=false;button.textContent=original;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-status]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]');button.disabled=true;
 try{await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/status",{method:"PATCH",body:JSON.stringify({status:new FormData(form).get("status")})});await loadOperationalModule("crm");}
 catch(error){alert(error.message||"Order status could not be updated.");button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-assignee]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),assigneeUserId=new FormData(form).get("assigneeUserId")||null;
 button.disabled=true;if(feedback)feedback.textContent="Saving assignment…";
 try{await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/assignee",{method:"PATCH",body:JSON.stringify({assigneeUserId})});if(feedback)feedback.textContent=assigneeUserId?"Assignment saved.":"Order is unassigned.";}
 catch(error){if(feedback)feedback.textContent=error.message||"Could not save assignment.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-delivery]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),data=new FormData(form),value=name=>String(data.get(name)||"").trim()||null;
 button.disabled=true;if(feedback)feedback.textContent="Saving delivery details…";
 try{await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/delivery-details",{method:"PATCH",body:JSON.stringify({recipientName:value("recipientName"),phone:value("phone"),address:value("address"),reference:value("reference"),instructions:value("instructions")})});if(feedback)feedback.textContent="Delivery details saved.";}
 catch(error){if(feedback)feedback.textContent=error.message||"Could not save delivery details.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-dispatch]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),data=new FormData(form),value=name=>String(data.get(name)||"").trim()||null;
 button.disabled=true;if(feedback)feedback.textContent="Saving dispatch record…";
 try{await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/dispatch-details",{method:"PATCH",body:JSON.stringify({dispatchDate:value("dispatchDate"),deliveryProvider:value("deliveryProvider"),driverName:value("driverName"),driverPhone:value("driverPhone"),proofOfDeliveryReference:value("proofOfDeliveryReference"),deliveredDate:value("deliveredDate")})});if(feedback)feedback.textContent="Dispatch record saved.";}
 catch(error){if(feedback)feedback.textContent=error.message||"Could not save dispatch record.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-case]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),data=Object.fromEntries(new FormData(form).entries());
 button.disabled=true;if(feedback)feedback.textContent="Saving case…";
 try{const out=await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/cases",{method:"POST",body:JSON.stringify(data)});if(feedback)feedback.textContent="Recorded "+out.case.caseNumber;form.reset();await loadOrderCases(form.dataset.orderId);}
 catch(error){if(feedback)feedback.textContent=error.message||"Could not record case.";}
 finally{button.disabled=false;}
});
async function loadOrderCases(orderId){
 const target=document.querySelector('[data-order-cases="'+CSS.escape(orderId)+'"]');if(!target)return;
 try{const data=await api("/api/orders/"+encodeURIComponent(orderId)+"/cases");const rows=data.cases||[];
 target.innerHTML=rows.length?'<b>Case history</b>'+rows.map(c=>'<article class="crm-order-case"><b>'+esc(c.caseNumber)+' · '+esc(c.type==='return'?'Return':'Complaint')+'</b><p>'+esc(c.reason)+'</p><p>'+esc(c.description)+'</p><small>Status: '+esc(c.status.replaceAll("_"," "))+' · '+esc(c.createdByName||"Staff")+'</small><form data-order-case-update data-order-id="'+esc(orderId)+'" data-case-id="'+esc(c.id)+'"><label>Update status<select name="status">'+["open","under_review","awaiting_customer","resolved","rejected"].map(s=>'<option value="'+s+'" '+(s===c.status?'selected':'')+'>'+s.replaceAll("_"," ")+'</option>').join("")+'</select></label><label>Resolution / update<textarea name="resolution" maxlength="3000">'+esc(c.resolution||"")+'</textarea></label><button class="small-button" type="submit">Save case update</button></form></article>').join(""):'<p class="panel-sub">No returns or complaints recorded.</p>';}
 catch{target.innerHTML='<p class="panel-sub">Case history could not be loaded.</p>';}
}
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-case-update]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),data=Object.fromEntries(new FormData(form).entries());button.disabled=true;
 try{await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/cases/"+encodeURIComponent(form.dataset.caseId),{method:"PATCH",body:JSON.stringify(data)});await loadOrderCases(form.dataset.orderId);}
 catch(error){const feedback=form.querySelector(".form-feedback");if(feedback)feedback.textContent=error.message||"Could not update case.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-close]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),note=String(new FormData(form).get("closureNote")||"").trim()||null;
 button.disabled=true;if(feedback)feedback.textContent="Checking completion requirements…";
 try{await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/close",{method:"POST",body:JSON.stringify({closureNote:note})});if(feedback)feedback.textContent="Order closed. Refresh the register to see its final status.";button.textContent="Order closed";}
 catch(error){if(feedback)feedback.textContent=error.message||"Order cannot be closed yet.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-confirmation]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),data=new FormData(form),value=name=>String(data.get(name)||"").trim()||null;
 button.disabled=true;if(feedback)feedback.textContent="Saving customer confirmation…";
 try{await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/delivery-confirmation",{method:"PATCH",body:JSON.stringify({receivedBy:value("receivedBy"),relationship:value("relationship"),confirmationDate:value("confirmationDate"),confirmationTime:value("confirmationTime"),note:value("note")})});if(feedback)feedback.textContent="Customer delivery confirmation saved.";}
 catch(error){if(feedback)feedback.textContent=error.message||"Could not save customer confirmation.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-checklist]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),data=new FormData(form);
 const checklist={preparation:data.has("preparation"),qualityCheck:data.has("qualityCheck"),dispatch:data.has("dispatch"),deliveryConfirmation:data.has("deliveryConfirmation")};
 button.disabled=true;if(feedback)feedback.textContent="Saving checklist…";
 try{await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/checklist",{method:"PATCH",body:JSON.stringify({checklist})});if(feedback)feedback.textContent="Checklist saved.";}
 catch(error){if(feedback)feedback.textContent=error.message||"Could not save checklist.";}
 finally{button.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-order-note]"))return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]'),feedback=form.querySelector(".form-feedback"),note=new FormData(form).get("note");button.disabled=true;if(feedback)feedback.textContent="Saving…";
 try{await api("/api/orders/"+encodeURIComponent(form.dataset.orderId)+"/updates",{method:"POST",body:JSON.stringify({note})});form.reset();if(feedback)feedback.textContent="Note saved.";const panel=$("#order-history-"+form.dataset.orderId);if(panel){panel.innerHTML="";panel.dataset.loaded="false";} }
 catch(error){if(feedback)feedback.textContent=error.message||"Could not save note."; }
 finally{button.disabled=false;}
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("[data-order-history]");if(!button)return;
 const id=button.dataset.orderHistory,panel=$("#order-history-"+id);if(!panel)return;
 if(panel.dataset.loaded==="true"){panel.hidden=!panel.hidden;return;}
 button.disabled=true;button.textContent="Loading history…";
 try{const result=await api("/api/orders/"+encodeURIComponent(id)+"/updates");const items=result.updates||[];panel.innerHTML=items.length?'<ol class="crm-order-history-list">'+items.map(x=>'<li><b>'+esc(x.type==="status"?"Status changed": "Fulfilment note")+'</b><small>'+esc(x.actorName||"Staff")+' · '+esc(new Date(x.createdAt).toLocaleString())+'</small>'+(x.type==="status"?'<p>'+esc((x.fromStatus||"").replaceAll("_"," "))+' → '+esc((x.toStatus||"").replaceAll("_"," "))+'</p>':'<p>'+esc(x.note||"")+'</p>')+'</li>').join("")+'</ol>':'<p class="empty-state">No progress updates have been recorded yet.</p>';panel.dataset.loaded="true";}
 catch(error){panel.textContent=error.message||"Could not load order history.";}
 finally{button.disabled=false;button.textContent="View progress history";}
});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("form[data-module-form]"))return;event.preventDefault();
 const v=Object.fromEntries(new FormData(form)),kind=form.dataset.moduleForm,feedback=form.querySelector("[data-module-feedback]");if(feedback)feedback.textContent="Saving…";
 const nullable=x=>x&&String(x).trim()?String(x).trim():null;
 try{
  if(kind==="crm-enquiry")await api("/api/crm/enquiries",{method:"POST",body:JSON.stringify({referenceCode:v.referenceCode.trim(),divisionId:nullable(v.divisionId),contactName:v.contactName.trim(),contactEmail:nullable(v.contactEmail),contactPhone:nullable(v.contactPhone),subject:v.subject.trim(),source:nullable(v.source)})});
  else if(kind==="partner")await api("/api/partnerships/partners",{method:"POST",body:JSON.stringify({name:v.name.trim(),partnerType:v.partnerType,website:nullable(v.website),contactName:nullable(v.contactName),contactEmail:nullable(v.contactEmail),contactPhone:nullable(v.contactPhone)})});
  else if(kind==="opportunity")await api("/api/partnerships/opportunities",{method:"POST",body:JSON.stringify({referenceCode:v.referenceCode.trim(),divisionId:v.divisionId,title:v.title.trim(),description:nullable(v.description),...(nullable(v.estimatedValue)?{estimatedValue:v.estimatedValue.trim(),currency:v.currency.trim().toUpperCase()}:{})})});
  else if(kind==="contract")await api("/api/contracts",{method:"POST",body:JSON.stringify({referenceCode:v.referenceCode.trim(),divisionId:v.divisionId,counterpartyName:v.counterpartyName.trim(),title:v.title.trim(),contractType:v.contractType,effectiveDate:nullable(v.effectiveDate),expiryDate:nullable(v.expiryDate),renewalNoticeDays:Number(v.renewalNoticeDays),...(nullable(v.contractValue)?{contractValue:v.contractValue.trim(),currency:v.currency.trim().toUpperCase()}:{})})});
  else if(kind==="supplier")await api("/api/finance/suppliers",{method:"POST",body:JSON.stringify({name:v.name.trim(),email:nullable(v.email),phone:nullable(v.phone)})});
  else if(kind==="requisition")await api("/api/finance/requisitions",{method:"POST",body:JSON.stringify({referenceCode:v.referenceCode.trim().toUpperCase(),divisionId:v.divisionId,title:v.title.trim(),justification:v.justification.trim(),amount:v.amount.trim(),currency:v.currency.trim().toUpperCase()})});
  else if(kind==="budget")await api("/api/finance/budgets",{method:"POST",body:JSON.stringify({divisionId:v.divisionId,fiscalYear:Number(v.fiscalYear),currency:v.currency.trim().toUpperCase(),allocatedAmount:v.allocatedAmount.trim()})});
  else if(kind==="leave")await api("/api/hr/leave-requests",{method:"POST",body:JSON.stringify({leaveType:v.leaveType,startDate:v.startDate,endDate:v.endDate,reason:v.reason.trim()})});
  else if(kind==="announcement")await api("/api/hr/announcements",{method:"POST",body:JSON.stringify({title:v.title.trim(),body:v.body.trim(),divisionId:v.audience==="organisation"?null:v.divisionId})});
  form.reset();if(feedback)feedback.textContent="Saved successfully. The action is recorded by the server.";await loadOperationalModule(kind==="crm-enquiry"?"crm":kind==="partner"||kind==="opportunity"?"partnerships":kind==="contract"?"contracts":kind==="supplier"||kind==="requisition"||kind==="budget"?"finance":"people");
 }catch(error){if(feedback)feedback.textContent=error.message;}
});
document.addEventListener("click",async event=>{
 const b=event.target.closest("button");if(!b)return;
 const key=document.querySelector("#pageTitle")?.textContent;
 const activeKey=Object.keys(pages).find(k=>pages[k][0]===key);
 if(b.id==="moduleRefresh"&&activeKey){loadOperationalModule(activeKey);return;}
 if(b.id==="hrClockIn"||b.id==="hrClockOut"){
  const out=$("#hrAttendanceFeedback");b.disabled=true;
  try{await api(b.id==="hrClockIn"?"/api/hr/attendance/clock-in":"/api/hr/attendance/clock-out",{method:"POST",body:"{}"});if(out)out.textContent=b.id==="hrClockIn"?"Clock-in recorded.":"Clock-out recorded.";await loadOperationalModule("people");}
  catch(error){if(out)out.textContent=error.message;}
  finally{b.disabled=false;}
 }
});
function canManageWork(){return !!(currentUser&&currentUser.roles.some(role=>["super_admin","executive","division_lead","project_manager"].includes(role)));}
let workspaceDivisions=[],workspaceProjects=[],workspaceTasks=[];
const divisionLabel=id=>workspaceDivisions.find(d=>d.id===id)?.name||id||"—";
const projectLabel=id=>workspaceProjects.find(p=>p.id===id)?.title||"Unlinked";
function divisionOptions(selected=""){return '<option value="">Select an authorised division</option>'+workspaceDivisions.map(d=>'<option value="'+esc(d.id)+'"'+(d.id===selected?' selected':'')+'>'+esc(d.number+' · '+d.name)+'</option>').join("");}
function projectsView(){return '<div class="admin-toolbar"><div><div class="eyebrow">DELIVERY MANAGEMENT</div><h2>Project register</h2><p class="panel-sub">Create and monitor projects within authorised ARFTECH divisions.</p></div><button class="primary-button" id="refreshProjects">Refresh projects</button></div>'+
 (canManageWork()?'<section class="panel admin-create"><h3>Create a project</h3><p class="panel-sub">Project records are saved to the live organisation database and audited.</p><form id="createProjectForm" class="admin-form"><label>Reference code<input name="referenceCode" required minlength="2" maxlength="40" pattern="[A-Za-z0-9-]+" placeholder="e.g. ARF-PRJ-001"></label><label>Division<select name="divisionId" required>'+divisionOptions()+'</select></label><label>Project title<input name="title" required minlength="2" maxlength="180" placeholder="Project name"></label><label>Initial status<select name="status"><option value="draft">Draft</option><option value="planned">Planned</option><option value="active">Active</option></select></label><label>Start date<input name="startDate" type="date"></label><label>Target date<input name="targetDate" type="date"></label><button class="primary-button" type="submit">Create project</button><p class="form-feedback" id="projectFeedback" role="status"></p></form></section>':'<div class="note">Your current role is read-only for project creation. Project visibility remains limited by your organisation and division permissions.</div>')+
 '<section class="panel directory-panel"><div class="directory-heading"><h3>Authorised projects</h3><span id="projectCount">Loading…</span></div><div id="projectDirectory" class="directory-wrap"><div class="empty-state">Loading project records…</div></div></section>'+
 '<div class="note"><b>Governance:</b> Project references must be unique. Owners, division scope and project-to-contract relationships are validated by the API.</div>';}
function tasksView(){return '<div class="admin-toolbar"><div><div class="eyebrow">DELIVERY MANAGEMENT</div><h2>Task register</h2><p class="panel-sub">Allocate work, track priorities and update delivery status.</p></div><button class="primary-button" id="refreshTasks">Refresh tasks</button></div>'+
 (canManageWork()?'<section class="panel admin-create"><h3>Create a task</h3><p class="panel-sub">Tasks are tenant-scoped, division-scoped and linked only to projects in the same division.</p><form id="createTaskForm" class="admin-form"><label>Division<select name="divisionId" required>'+divisionOptions()+'</select></label><label>Related project<select name="projectId"><option value="">No project link</option></select></label><label>Task title<input name="title" required minlength="2" maxlength="180" placeholder="Work item"></label><label>Priority<select name="priority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></label><label>Due date and time<input name="dueAt" type="datetime-local"></label><label>Description<textarea name="description" rows="2" maxlength="5000" placeholder="Task details and expected outcome"></textarea></label><button class="primary-button" type="submit">Create task</button><p class="form-feedback" id="taskFeedback" role="status"></p></form></section>':'<div class="note">Your current role is read-only for task creation. You can still view and update tasks assigned to your authorised scope where permitted.</div>')+
 '<section class="panel directory-panel"><div class="directory-heading"><h3>Authorised tasks</h3><span id="taskCount">Loading…</span></div><div class="task-filters"><label>Filter by status<select id="taskStatusFilter"><option value="">All statuses</option><option value="todo">To do</option><option value="in_progress">In progress</option><option value="blocked">Blocked</option><option value="done">Done</option><option value="cancelled">Cancelled</option></select></label></div><div id="taskDirectory" class="directory-wrap"><div class="empty-state">Loading task records…</div></div></section>'+
 '<div class="note"><b>Audit:</b> Task creation and updates are recorded. Completing a task records its completion timestamp; assignments must belong to active organisation members.</div>';}
async function loadWorkspaceDivisions(){const data=await api("/api/divisions");workspaceDivisions=Array.isArray(data.divisions)?data.divisions:[];document.querySelectorAll('#createProjectForm select[name="divisionId"],#createTaskForm select[name="divisionId"],select[data-division-select]').forEach(select=>{const current=select.value;select.innerHTML=divisionOptions(current);});}
async function loadProjectsWorkspace(){const target=$("#projectDirectory");if(!target)return;target.innerHTML='<div class="empty-state">Loading project records…</div>';try{await loadWorkspaceDivisions();const data=await api("/api/projects");workspaceProjects=Array.isArray(data.projects)?data.projects:[];$("#projectCount").textContent=workspaceProjects.length+" records";if(!workspaceProjects.length){target.innerHTML='<div class="empty-state">No projects have been recorded for your authorised scope. Create the first project when ready.</div>';return;}target.innerHTML='<table class="user-table work-table"><thead><tr><th>Reference</th><th>Project</th><th>Division</th><th>Status</th><th>Start</th><th>Target</th><th>Owner</th></tr></thead><tbody>'+workspaceProjects.map(p=>'<tr><td><code>'+esc(p.referenceCode)+'</code></td><td><b>'+esc(p.title)+'</b></td><td>'+esc(divisionLabel(p.divisionId))+'</td><td><span class="work-status '+esc(p.status)+'">'+esc(p.status.replaceAll("_"," ").toUpperCase())+'</span></td><td>'+esc(p.startDate||"—")+'</td><td>'+esc(p.targetDate||"—")+'</td><td>'+esc(p.ownerUserId?"Assigned":"Unassigned")+'</td></tr>').join("")+'</tbody></table>';}catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'. Confirm your secure session and try again.</div>';$("#projectCount").textContent="Unavailable";}}
async function loadTasksWorkspace(){const target=$("#taskDirectory");if(!target)return;target.innerHTML='<div class="empty-state">Loading task records…</div>';try{await loadWorkspaceDivisions();const [taskData,projectData]=await Promise.all([api("/api/tasks"),api("/api/projects")]);workspaceTasks=Array.isArray(taskData.tasks)?taskData.tasks:[];workspaceProjects=Array.isArray(projectData.projects)?projectData.projects:[];refreshTaskProjectOptions();renderTaskDirectory();}catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'. Confirm your secure session and try again.</div>';$("#taskCount").textContent="Unavailable";}}
function refreshTaskProjectOptions(){const form=$("#createTaskForm");if(!form)return;const select=form.elements.projectId,division=form.elements.divisionId.value,current=select.value;select.innerHTML='<option value="">No project link</option>'+workspaceProjects.filter(p=>p.divisionId===division&&p.status!=="cancelled").map(p=>'<option value="'+esc(p.id)+'"'+(p.id===current?' selected':'')+'>'+esc(p.referenceCode+" · "+p.title)+'</option>').join("");}
function renderTaskDirectory(){const target=$("#taskDirectory");if(!target)return;const status=$("#taskStatusFilter")?.value||"";const items=workspaceTasks.filter(t=>!status||t.status===status);$("#taskCount").textContent=items.length+" of "+workspaceTasks.length+" records";if(!items.length){target.innerHTML='<div class="empty-state">'+(workspaceTasks.length?"No tasks match this status filter.":"No tasks have been recorded for your authorised scope.")+'</div>';return;}target.innerHTML='<table class="user-table work-table"><thead><tr><th>Task</th><th>Division / project</th><th>Priority</th><th>Due</th><th>Status</th><th>Update</th></tr></thead><tbody>'+items.map(t=>'<tr><td><b>'+esc(t.title)+'</b><small>'+esc(t.description||"No description")+'</small></td><td>'+esc(divisionLabel(t.divisionId))+'<small>'+esc(projectLabel(t.projectId))+'</small></td><td><span class="work-priority '+esc(t.priority)+'">'+esc(t.priority.toUpperCase())+'</span></td><td>'+esc(t.dueAt?new Date(t.dueAt).toLocaleString():"—")+'</td><td><span class="work-status '+esc(t.status)+'">'+esc(t.status.replaceAll("_"," ").toUpperCase())+'</span></td><td><div class="task-update"><select aria-label="New task status" data-task-status="'+esc(t.id)+'">'+["todo","in_progress","blocked","done","cancelled"].map(v=>'<option value="'+v+'"'+(v===t.status?' selected':'')+'>'+v.replaceAll("_"," ")+'</option>').join("")+'</select><button class="small-button task-save" data-task-id="'+esc(t.id)+'">Save</button></div></td></tr>').join("")+'</tbody></table>';}
document.addEventListener("submit",async event=>{const form=event.target;if(form.id==="createProjectForm"){event.preventDefault();const v=Object.fromEntries(new FormData(form));const feedback=$("#projectFeedback");feedback.textContent="Saving project…";const payload={referenceCode:v.referenceCode.trim(),divisionId:v.divisionId,title:v.title.trim(),status:v.status,startDate:v.startDate||null,targetDate:v.targetDate||null};try{await api("/api/projects",{method:"POST",body:JSON.stringify(payload)});feedback.textContent="Project created and audit event recorded.";form.reset();await loadProjectsWorkspace();if(currentUser?.roles?.some(r=>["super_admin","executive"].includes(r)))await loadExecutiveOverview();}catch(error){feedback.textContent=error.message;}}if(form.id==="createTaskForm"){event.preventDefault();const v=Object.fromEntries(new FormData(form));const feedback=$("#taskFeedback");feedback.textContent="Saving task…";const payload={divisionId:v.divisionId,projectId:v.projectId||null,title:v.title.trim(),description:v.description.trim()||null,priority:v.priority,dueAt:v.dueAt?new Date(v.dueAt).toISOString():null};try{await api("/api/tasks",{method:"POST",body:JSON.stringify(payload)});feedback.textContent="Task created and audit event recorded.";form.reset();refreshTaskProjectOptions();await loadTasksWorkspace();if(currentUser?.roles?.some(r=>["super_admin","executive"].includes(r)))await loadExecutiveOverview();}catch(error){feedback.textContent=error.message;}}});
document.addEventListener("change",event=>{if(event.target.matches('#createTaskForm select[name="divisionId"]'))refreshTaskProjectOptions();if(event.target.id==="taskStatusFilter")renderTaskDirectory();});
document.addEventListener("click",async event=>{const button=event.target.closest("button");if(!button)return;if(button.id==="refreshProjects"){loadProjectsWorkspace();return;}if(button.id==="refreshTasks"){loadTasksWorkspace();return;}if(button.classList.contains("task-save")){const id=button.dataset.taskId,select=document.querySelector('[data-task-status="'+CSS.escape(id)+'"]');if(!select)return;button.disabled=true;try{await api("/api/tasks/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status:select.value})});await loadTasksWorkspace();if(currentUser?.roles?.some(r=>["super_admin","executive"].includes(r)))await loadExecutiveOverview();}catch(error){alert(error.message);}finally{button.disabled=false;}}});
document.addEventListener("submit",async event=>{
 const recordEdit=event.target.closest("[data-store-record-edit]");
 if(recordEdit){
  event.preventDefault();const feedback=recordEdit.querySelector(".form-feedback"),button=recordEdit.querySelector('button[type="submit"]');
  const v=Object.fromEntries(new FormData(recordEdit));
  if(recordEdit.dataset.storeRecordEdit==="delivery-rates"){v.amountNaira=String(v.amountNaira).trim();}
  if(recordEdit.dataset.storeRecordEdit==="delivery-agreements"){
   v.minimumUnits=Number(v.minimumUnits);v.maximumUnits=v.maximumUnits?Number(v.maximumUnits):null;
  }
  if(recordEdit.dataset.storeRecordEdit==="logistics-partners"){
   v.serviceAreas=Array.from(recordEdit.elements.serviceAreas.selectedOptions).map(x=>x.value);
   v.serviceLgas=Array.from(recordEdit.elements.serviceLgas.selectedOptions).map(x=>x.value);
   v.serviceLevels=Array.from(recordEdit.elements.serviceLevels.selectedOptions).map(x=>x.value);
  }
  button.disabled=true;feedback.textContent="Saving changes…";
  try{
   await api("/api/store-fulfilment/"+recordEdit.dataset.storeRecordEdit+"/"+encodeURIComponent(recordEdit.dataset.recordId),{method:"PATCH",body:JSON.stringify(v)});
   feedback.textContent="Changes saved.";
   if(recordEdit.dataset.storeRecordEdit==="delivery-rates")await loadDeliveryRates();
   else if(recordEdit.dataset.storeRecordEdit==="delivery-agreements")await loadDeliveryAgreements();
   else await loadStoreGovernance();
  }catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}
  return;
 }
 const agreementForm=event.target.closest("#deliveryAgreementForm");
 if(agreementForm){
  event.preventDefault();const feedback=$("#deliveryAgreementFeedback"),button=agreementForm.querySelector('button[type="submit"]'),v=Object.fromEntries(new FormData(agreementForm));
  v.minimumUnits=Number(v.minimumUnits);v.maximumUnits=v.maximumUnits?Number(v.maximumUnits):null;
  button.disabled=true;feedback.textContent="Registering agreement pending approval…";
  try{await api("/api/store-fulfilment/delivery-agreements",{method:"POST",body:JSON.stringify(v)});feedback.textContent="Agreement registered pending executive approval.";agreementForm.reset();await loadDeliveryAgreements();}
  catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}
  return;
 }
 const bulkQuoteForm=event.target.closest("#bulkDeliveryQuoteForm");
 if(bulkQuoteForm){
  event.preventDefault();const feedback=$("#bulkDeliveryQuoteFeedback"),button=bulkQuoteForm.querySelector('button[type="submit"]'),v=Object.fromEntries(new FormData(bulkQuoteForm));
  v.quantity=Number(v.quantity);button.disabled=true;feedback.textContent="Checking approved agreement…";
  try{const data=await api("/api/store-fulfilment/bulk-delivery-quote",{method:"POST",body:JSON.stringify(v)});const q=data.quote;feedback.textContent="Eligible contract quote: ₦"+(Number(q.total_kobo)/100).toLocaleString("en-NG",{minimumFractionDigits:2})+" for "+q.quantity+" units. This is a staff calculation, not customer acceptance or payment.";}
  catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}
  return;
 }
 const collectionForm=event.target.closest("#collectionPointForm");
 if(collectionForm){
  event.preventDefault();const feedback=$("#collectionPointFeedback"),button=collectionForm.querySelector('button[type="submit"]'),v=Object.fromEntries(new FormData(collectionForm));
  button.disabled=true;feedback.textContent="Registering inactive collection point…";
  try{await api("/api/store-fulfilment/collection-points",{method:"POST",body:JSON.stringify(v)});feedback.textContent="Registered pending executive approval.";collectionForm.reset();await loadStoreGovernance();}
  catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}
  return;
 }
 const partnerForm=event.target.closest("#logisticsPartnerForm");
 if(partnerForm){
  event.preventDefault();const feedback=$("#logisticsPartnerFeedback"),button=partnerForm.querySelector('button[type="submit"]'),v=Object.fromEntries(new FormData(partnerForm));
  v.serviceAreas=Array.from(partnerForm.elements.serviceAreas.selectedOptions).map(o=>o.value);
  v.serviceLgas=Array.from(partnerForm.elements.serviceLgas.selectedOptions).map(o=>o.value);
  v.serviceLevels=Array.from(partnerForm.elements.serviceLevels.selectedOptions).map(o=>o.value);
  button.disabled=true;feedback.textContent="Registering inactive logistics partner…";
  try{await api("/api/store-fulfilment/logistics-partners",{method:"POST",body:JSON.stringify(v)});feedback.textContent="Registered pending executive approval.";partnerForm.reset();await loadStoreGovernance();}
  catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}
  return;
 }
 const rateForm=event.target.closest("#deliveryRateForm");
  if(rateForm){
   event.preventDefault();const feedback=$("#deliveryRateFeedback"),button=rateForm.querySelector('button[type="submit"]'),v=Object.fromEntries(new FormData(rateForm));
   const eta=String(v.etaLabel||"").trim(),evidence=String(v.etaEvidence||"").trim();
   if(Boolean(eta)!==Boolean(evidence)){feedback.textContent="Provide evidence whenever you add an ETA.";return;}
   button.disabled=true;feedback.textContent="Saving rate securely…";
   try{await api("/api/store-fulfilment/delivery-rates",{method:"POST",body:JSON.stringify({dispatchState:String(v.dispatchState).trim(),destinationState:String(v.destinationState).trim(),dispatchLga:String(v.dispatchLga||"").trim(),destinationLga:String(v.destinationLga||"").trim(),amountNaira:String(v.amountNaira).trim(),etaLabel:eta||undefined,etaEvidence:evidence||undefined})});feedback.textContent="Rate saved.";rateForm.reset();await loadDeliveryRates();}
   catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}
   return;
  }
  const form=event.target.closest(".store-delivery-quote-form");
 if(!form)return;
 event.preventDefault();
 const feedback=form.querySelector("[data-quote-feedback]");
 const submit=form.querySelector('button[type="submit"]');
 const values=Object.fromEntries(new FormData(form));
 const payload={
  checkoutType:form.dataset.checkoutType,
  amountNaira:String(values.amountNaira||"").trim(),
  provider:String(values.provider||"").trim(),
  service:String(values.service||"").trim(),
  eta:String(values.eta||"").trim(),
  etaEvidence:String(values.etaEvidence||"").trim(),
  reference:String(values.reference||"").trim(),
  notes:String(values.notes||"").trim(),
  validForMinutes:Number(values.validForMinutes||30),
 };
 const freeQuote=Number(payload.amountNaira)===0;
 if(!freeQuote&&(!payload.eta||payload.etaEvidence.length<8)){feedback.textContent="Paid Normal delivery quotes require an ETA and at least 8 characters of confirmation evidence. Approved free delivery does not require an ETA.";return;}
 if(freeQuote&&(payload.eta||payload.etaEvidence)){feedback.textContent="Leave ETA fields empty for an approved free-delivery quote.";return;}
 submit.disabled=true;feedback.textContent="Submitting secure quotation…";
 try{
  await api("/api/store-fulfilment/orders/"+encodeURIComponent(form.dataset.orderId)+"/delivery-quote",{method:"POST",body:JSON.stringify(payload)});
  feedback.textContent="Quotation saved. The customer can now review and accept it.";
  await loadStoreFulfilment();
 }catch(error){feedback.textContent=error.message;submit.disabled=false;}
});
document.addEventListener("submit",async event=>{
 const form=event.target.closest(".store-batch-dispatch-form");if(!form)return;
 event.preventDefault();
 const feedback=form.querySelector("[data-dispatch-feedback]"),button=form.querySelector('button[type="submit"]');
 const allocations=[];let invalid="";
 for(const item of form.querySelectorAll("[data-dispatch-item]")){
  const itemId=item.dataset.itemId,expected=Number(item.dataset.itemQuantity||0);
  const rows=[...item.querySelectorAll("[data-batch-allocation-row]")];
  let allocated=0;
  for(const row of rows){
   const batchId=row.querySelector("[data-batch-select]")?.value||"";
   const quantity=Number(row.querySelector("[data-batch-quantity]")?.value||0);
   if(!batchId||!Number.isSafeInteger(quantity)||quantity<1){invalid="Choose a verified batch and a positive quantity for every allocation.";break;}
   allocated+=quantity;allocations.push({orderItemId:itemId,batchId,quantity});
  }
  if(invalid)break;
  if(allocated!==expected){invalid="Batch quantities for each product must total exactly "+expected+" units.";break;}
 }
 if(invalid){feedback.textContent=invalid;return;}
 const reason=String(new FormData(form).get("reason")||"").trim();
 if(reason.length<8){feedback.textContent="Enter a dispatch confirmation note of at least 8 characters.";return;}
 const idempotencyKey=form.dataset.idempotencyKey||storeDispatchKey();
 form.dataset.idempotencyKey=idempotencyKey;
 button.disabled=true;feedback.textContent="Verifying batches and confirming dispatch…";
 try{
  const result=await api("/api/store-fulfilment/orders/"+encodeURIComponent(form.dataset.orderId)+"/dispatch",{
   method:"POST",body:JSON.stringify({idempotencyKey,reason,allocations}),
  });
  feedback.textContent=result.duplicate?"This dispatch was already confirmed.":"Dispatch confirmed and actual batch details recorded.";
  form.querySelectorAll("input,select,button").forEach(control=>control.disabled=true);
  await loadPaidStoreDispatchQueue();
 }catch(error){
  feedback.textContent=error.message||"Dispatch confirmation failed.";
  const pending=/pending|unavailable|timeout/i.test(String(error.message||""));
  if(pending){
   form.querySelectorAll("input,select,[data-add-batch-allocation],[data-remove-batch-allocation]").forEach(control=>control.disabled=true);
   button.disabled=false;button.textContent="Retry same dispatch confirmation";
  }else{
   button.disabled=false;
  }
 }
});
document.addEventListener("change",event=>{
 const item=event.target.closest("[data-dispatch-item]");
 if(item&&(event.target.matches("[data-batch-select]")||event.target.matches("[data-batch-quantity]")))refreshStoreDispatchAllocationOptions(item);
});
document.addEventListener("click",event=>{
 const add=event.target.closest("[data-add-batch-allocation]");
 if(add){
  const item=add.closest("[data-dispatch-item]");if(!item)return;
  const productId=item.dataset.productId,locationId=item.dataset.locationId;
  const batches=storeDispatchBatchCache.filter(batch=>batch.product_id===productId&&batch.location_id===locationId&&batch.status==="verified"&&batch.is_expired!==true&&Number(batch.unallocated_quantity??batch.received_quantity??0)>0);
  const list=item.querySelector(".store-dispatch-allocation-list");if(!list)return;
  const used=[...list.querySelectorAll("[data-batch-select]")].map(select=>select.value);
  const remaining=batches.filter(batch=>!used.includes(batch.id));
  if(!remaining.length)return;
  const allocated=[...list.querySelectorAll("[data-batch-quantity]")].reduce((sum,input)=>sum+(Number(input.value)||0),0);
  list.insertAdjacentHTML("beforeend",storeDispatchAllocationRow(remaining,Math.max(1,Number(item.dataset.itemQuantity||1)-allocated)));
  refreshStoreDispatchAllocationOptions(item);return;
 }
 const remove=event.target.closest("[data-remove-batch-allocation]");
 if(remove){
  const item=remove.closest("[data-dispatch-item]"),rows=item?.querySelectorAll("[data-batch-allocation-row]");
  if(rows?.length>1)remove.closest("[data-batch-allocation-row]").remove();
  if(item)refreshStoreDispatchAllocationOptions(item);return;
 }
 if(event.target.closest("#refreshPaidStoreDispatch"))loadPaidStoreDispatchQueue();
});
document.addEventListener("click",event=>{
 if(event.target.closest("#refreshStoreFulfilment")){loadStoreFulfilment();loadStoreReceiptStatus();}
});

document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.view)));
$("#menuToggle").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#todayLabel").textContent=new Intl.DateTimeFormat("en-NG",{weekday:"short",day:"numeric",month:"short",year:"numeric"}).format(new Date());
setView("overview");
(async()=>{try{const response=await fetch("/healthz",{headers:{accept:"application/json"},cache:"no-store"});if(response.ok&&!currentUser){$("#connectionTitle").textContent="API health endpoint reachable";$("#connectionText").textContent="The API process responds to health checks. Sign in to access authorised live records.";$("#connectionStatus").textContent="API ONLINE";$("#connectionStatus").style.color="#a5d6a7";$(".connection-dot").style.background="#8fc99a";}}catch{/* Keep the truthful offline state; this static workspace may be hosted separately. */}})();

// Authenticated administration client. The API is expected behind this same trusted origin.
let currentUser = null;
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
function csrfToken(){const c=document.cookie.split(";").map(x=>x.trim()).find(x=>x.startsWith("__Host-arftech_csrf="));return c?decodeURIComponent(c.slice(c.indexOf("=")+1)):"";}
async function api(path,options={}){
 const headers=new Headers(options.headers||{});headers.set("Accept","application/json");
 if(options.body)headers.set("Content-Type","application/json");
 const method=(options.method||"GET").toUpperCase();
 if(!["GET","HEAD","OPTIONS"].includes(method)){
  const token=csrfToken();if(!token)throw new Error("Secure session token missing. Sign in again.");headers.set("X-CSRF-Token",token);
 }
 const retryableRead=["GET","HEAD"].includes(method);
 let response,lastTransportError;
 for(let attempt=0;attempt<(retryableRead?2:1);attempt++){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  try{
   response=await fetch(path,{...options,method,headers,credentials:"same-origin",cache:"no-store",signal:controller.signal});
   if(retryableRead&&attempt===0&&[429,502,503,504].includes(response.status)){
    await response.body?.cancel().catch(()=>{});
    await new Promise(resolve=>setTimeout(resolve,300));
    continue;
   }
   break;
  }catch(error){
   lastTransportError=error;
   if(!retryableRead||attempt>0){
    if(error?.name==="AbortError")throw new Error("The Command Centre service did not respond in time. Please try again shortly.");
    throw error;
   }
   await new Promise(resolve=>setTimeout(resolve,300));
  }finally{clearTimeout(timer);}
 }
 if(!response){
  if(lastTransportError?.name==="AbortError")throw new Error("The Command Centre service did not respond in time. Please try again shortly.");
  throw lastTransportError||new Error("The Command Centre service is temporarily unavailable.");
 }
 if(response.status===204)return null;
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const fieldErrors=data.details?.fieldErrors;const detailText=fieldErrors&&typeof fieldErrors==="object"?Object.entries(fieldErrors).flatMap(([field,issues])=>(Array.isArray(issues)?issues:[]).map(issue=>field+": "+String(issue))).join("; "):"";const provider=data.provider;const providerDiagnostic=provider&&Number.isInteger(provider.status)&&provider.status>=400&&provider.status<=599&&typeof provider.code==="string"&&/^[A-Za-z0-9_.-]{1,80}$/.test(provider.code)?" (email provider HTTP "+provider.status+": "+provider.code+")":"";const diagnostic=data.diagnostic&&typeof data.diagnostic.name==="string"&&/^[A-Za-z0-9_.-]{1,80}$/.test(data.diagnostic.name)?" (diagnostic: "+data.diagnostic.name+(typeof data.diagnostic.code==="string"&&/^[A-Za-z0-9_.-]{1,80}$/.test(data.diagnostic.code)?"/"+data.diagnostic.code:"")+(typeof data.diagnostic.message==="string"&&data.diagnostic.message.length>0&&data.diagnostic.message.length<=240?": "+data.diagnostic.message:"")+(typeof data.diagnostic.location==="string"&&data.diagnostic.location.length>0&&data.diagnostic.location.length<=600?"; location: "+data.diagnostic.location:"")+")":"";const requestId=typeof data.requestId==="string"&&/^[0-9a-f-]{36}$/i.test(data.requestId)?data.requestId:response.headers.get("X-Request-Id");const requestDiagnostic=typeof requestId==="string"&&/^[0-9a-f-]{36}$/i.test(requestId)?" (request ID: "+requestId+")":"";throw new Error(detailText?(data.error||"Request failed")+": "+detailText+requestDiagnostic:(data.error?(data.error+diagnostic+providerDiagnostic+requestDiagnostic):"Request failed ("+response.status+")"+diagnostic+requestDiagnostic));}
 return data;
}
function setAuthenticated(user){
 currentUser=user;$("#signInLink").hidden=!!user;$("#signOutButton").hidden=!user;$("#notificationTrigger").hidden=!user;
 $("#userAvatar").textContent=user?String(user.subject||"A").slice(0,1).toUpperCase():"—";
 document.querySelectorAll(".admin-only").forEach(el=>el.hidden=!(user&&user.roles.includes("super_admin")));
 document.querySelectorAll(".audit-only").forEach(el=>el.hidden=!(user&&(user.roles.includes("super_admin")||user.roles.includes("executive"))));
 document.querySelectorAll(".readiness-only").forEach(el=>el.hidden=!(user&&(user.roles.includes("super_admin")||user.roles.includes("executive"))));
 document.querySelectorAll(".report-only").forEach(el=>el.hidden=!(user&&(user.roles.includes("super_admin")||user.roles.includes("executive"))));
 document.querySelectorAll(".store-fulfilment-only").forEach(el=>el.hidden=!(user&&user.roles.some(r=>["super_admin","executive","division_lead","staff"].includes(r))));
 document.querySelectorAll(".pricing-only").forEach(el=>el.hidden=!(user&&user.roles.includes("super_admin")));
 document.querySelectorAll(".activation-only").forEach(el=>el.hidden=!(user&&user.roles.includes("staff")));
 document.querySelectorAll(".printing-prices-only").forEach(el=>el.hidden=!(user&&user.roles.some(role=>["staff","super_admin"].includes(role))));
 document.querySelectorAll(".customer-addresses-only").forEach(el=>el.hidden=!(user&&user.roles.includes("super_admin")));
}
async function refreshIdentity(){
 let identity;
 try{
  // The banner check is advisory. If it completed without an identity, make a fresh
  // same-origin session check rather than treating a transient first request as final.
  const sharedIdentity=window.__arftechIdentityPromise;
  if(sharedIdentity) identity=await sharedIdentity;
  if(!identity) identity=await api("/api/me");
  if(!identity || typeof identity.subject!=="string" || !Array.isArray(identity.roles)) throw new Error("identity_not_authenticated");
 }catch(error){
  setAuthenticated(null);
  $("#notificationBadge").hidden=true;
  executiveOverviewData=null;
  $("#connectionStatus").textContent="SIGN-IN REQUIRED";
  $("#connectionStatus").style.color="";
  $(".connection-dot").style.background="";
  if(error.message==="identity_provider_not_configured"||error.message.includes("Failed to fetch")){
   $("#connectionTitle").textContent="Secure sign-in is not connected";
   $("#connectionText").textContent="The Command Centre identity service could not be reached. Please retry secure sign-in.";
  }else{
   $("#connectionTitle").textContent="Sign-in required";
   $("#connectionText").textContent="Sign in through the configured identity provider to access authorised workspaces.";
  }
  return;
 }
 setAuthenticated(identity);
 $("#connectionTitle").textContent="Secure session active";
 $("#connectionText").textContent="Signed in. Access is determined by current organisation membership and server-side roles.";
 $("#connectionStatus").textContent="AUTHENTICATED";
 $("#connectionStatus").style.color="#a5d6a7";
 $(".connection-dot").style.background="#8fc99a";
 if(identity.roles.includes("super_admin")||identity.roles.includes("executive")){
  try{await loadExecutiveOverview();}
  catch(error){
   executiveOverviewData=null;
   const target=$("#executiveOverview");
   if(target)target.innerHTML='<div class="empty-state">Your session is active. Executive records could not be loaded; use Refresh to try again.</div>';
  }
 }
 await refreshNotificationCount();
}

// Restore the authenticated session before optional workspace initialisers run.
void refreshIdentity();

const notificationPreferenceLabels={
 crm_follow_up_due:["CRM follow-up reminders","Activities assigned to you that are due soon."],
 crm_assignment:["CRM assignments","New customer enquiries or CRM records assigned to you."],
 task_assignment:["Task assignments","Tasks assigned to you."],
 approval_requested:["Approval requests","Approvals waiting for your decision."],
 approval_decided:["Approval decisions","Updates when an approval is decided."],
 approval_escalated:["Escalated approvals","Approvals that have exceeded their review window."],
 project_update:["Project updates","Relevant changes to projects you are assigned to."],
 system_notice:["System notices","Important operational notices for your account."]
};
async function loadNotificationPreferences(){
 const target=$("#notificationPreferences");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading preferences…</div>';
 try{
  const data=await api("/api/notifications/preferences");
  const prefs=Array.isArray(data.preferences)?data.preferences:[];
  const byType=new Map(prefs.map(p=>[p.eventType,p.inAppEnabled]));
  target.innerHTML=Object.entries(notificationPreferenceLabels).map(([type,meta])=>{
   const enabled=byType.has(type)?byType.get(type)!==false:true;
   return '<div class="notification-preference-row"><div><b>'+esc(meta[0])+'</b><small>'+esc(meta[1])+'</small></div><button type="button" class="notification-switch" role="switch" aria-checked="'+String(enabled)+'" data-notification-preference="'+type+'" aria-label="'+esc(meta[0])+'">'+(enabled?"On":"Off")+'</button></div>';
  }).join("");
 }catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'<br>Preference settings require an active account and configured notification database.</div>';}
}

let notificationUnreadCount=0;
function notificationsView(){
 return '<div class="notification-toolbar"><div><div class="eyebrow">PERSONAL INBOX</div><h2>Notifications</h2><p class="panel-sub">Private updates for your signed-in ARFTECH account.</p></div><div class="notification-controls"><button type="button" class="secondary-button" id="notificationAll" aria-pressed="true">All</button><button type="button" class="secondary-button" id="notificationUnread" aria-pressed="false">Unread</button><button type="button" class="secondary-button" id="notificationRefresh">Refresh</button></div></div><div class="notification-summary" id="notificationSummary" role="status">Loading your inbox…</div><section class="notification-list" id="notificationList"><div class="empty-state">Loading notifications…</div></section><section class="notification-preferences"><div class="eyebrow">PERSONAL SETTINGS</div><h3>Notification preferences</h3><p class="panel-sub">Choose which updates appear in your in-app inbox. Essential account and security controls are not affected.</p><div id="notificationPreferences" class="notification-preference-list"><div class="empty-state">Loading preferences…</div></div></section>';
}
async function refreshNotificationCount(){
 if(!currentUser)return;
 try{
  const data=await api("/api/notifications/unread-count");
  notificationUnreadCount=Number(data.unreadCount)||0;
  const badge=$("#notificationBadge");
  badge.textContent=notificationUnreadCount>99?"99+":String(notificationUnreadCount);
  badge.hidden=notificationUnreadCount===0;
  $("#notificationTrigger").setAttribute("aria-label",notificationUnreadCount?notificationUnreadCount+" unread notifications":"Notifications");
 }catch{/* Keep the inbox badge quiet when notification storage is not configured. */}
}
let notificationUnreadOnly=false;
async function loadNotifications(unreadOnly=notificationUnreadOnly){
 notificationUnreadOnly=unreadOnly;
 const target=$("#notificationList"),summary=$("#notificationSummary");
 if(!target)return;
 target.innerHTML='<div class="empty-state">Loading notifications…</div>';
 try{
  const data=await api("/api/notifications"+(unreadOnly?"?unreadOnly=true":""));
  const items=Array.isArray(data.notifications)?data.notifications:[];
  summary.textContent=items.length+" notification"+(items.length===1?"":"s")+(unreadOnly?" · unread only":"");
  $("#notificationAll")?.setAttribute("aria-pressed",String(!unreadOnly));
  $("#notificationUnread")?.setAttribute("aria-pressed",String(unreadOnly));
  if(!items.length){target.innerHTML='<div class="empty-state">'+(unreadOnly?"You are all caught up. No unread notifications.":"No notifications yet. Important updates will appear here.")+'</div>';await refreshNotificationCount();return;}
  target.innerHTML=items.map(n=>{
   const urgent=n.eventType==="approval_escalated"||n.eventType==="crm_follow_up_due";
   const route=n.resourceType==="approval"||n.eventType.startsWith("approval_")?"approvals":n.resourceType==="crm_activity"||n.resourceType==="enquiry"||n.eventType.startsWith("crm_")?"crm":n.resourceType==="task"?"tasks":"";
   return '<article class="notification-card '+(n.readAt?'is-read':'is-unread')+'" data-notification-id="'+esc(n.id)+'"><div class="notification-card-top"><span class="notification-type '+(urgent?'priority':'')+'">'+esc(n.eventType.replaceAll("_"," "))+'</span><time>'+esc(new Date(n.createdAt).toLocaleString())+'</time></div><h3>'+esc(n.title)+'</h3><p>'+esc(n.body)+'</p><div class="notification-actions"><button type="button" class="secondary-button" data-notification-details="'+esc(n.id)+'" aria-expanded="false">View details</button>'+(route?'<button type="button" class="secondary-button" data-notification-open="'+esc(n.id)+'" data-notification-route="'+route+'">Open '+(route==="crm"?"CRM":route==="approvals"?"approvals":"tasks")+'</button>':'')+(!n.readAt?'<button type="button" class="secondary-button" data-notification-read="'+esc(n.id)+'">Mark as read</button>':'<span class="notification-read-label">Read</span>')+'</div><div class="notification-detail" id="notification-detail-'+esc(n.id)+'" hidden><dl><dt>Notification type</dt><dd>'+esc(n.eventType.replaceAll("_"," "))+'</dd><dt>Received</dt><dd>'+esc(new Date(n.createdAt).toLocaleString())+'</dd><dt>Related record</dt><dd>'+(n.resourceType?esc(n.resourceType.replaceAll("_"," ")):'General update')+(n.resourceId?' · '+esc(n.resourceId):'')+'</dd><dt>Status</dt><dd>'+(n.readAt?'Read':'Unread')+'</dd></dl><p>'+esc(n.body)+'</p></div></article>';
  }).join("");
  await refreshNotificationCount();
 }catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'<br>Notifications are available after secure sign-in and database configuration.</div>';summary.textContent="Inbox unavailable";}
}

function renderExecutiveOverview(data){
 const metrics={activeProjects:data.organisation.activeProjects,projectsAtRisk:data.organisation.projectsAtRisk,openTasks:data.organisation.openTasks,pendingApprovals:data.organisation.pendingApprovals};
 Object.entries(metrics).forEach(([key,value])=>{
  const target=document.querySelector('[data-overview-value="'+key+'"]');
  if(target){target.textContent=String(value);target.classList.remove("placeholder");}
  const note=document.querySelector('[data-overview-note="'+key+'"]');
  if(note)note.textContent="Verified live database count";
 });
 const delivery=$("#deliveryOverview");
 if(delivery){
  delivery.classList.remove("empty-state");
  delivery.textContent=data.organisation.openTasks+" open tasks · "+data.organisation.overdueTasks+" overdue tasks · "+data.organisation.openEnquiries+" open enquiries across "+data.divisions.length+" active divisions.";
 }
 const actions=$("#executiveActions");
 if(actions){
  actions.classList.remove("empty-state");
  actions.textContent=data.organisation.pendingApprovals===0?"No pending approvals are currently recorded.":data.organisation.pendingApprovals+" approval(s) are awaiting a decision.";
 }
}
async function loadExecutiveOverview(){
 try{
  const data=await api("/api/executive/overview");
  executiveOverviewData=data;
  if($("#viewContent")&&$("#viewContent").querySelector("[data-overview-value]"))renderExecutiveOverview(data);
  loadExecutiveFinanceSnapshot();
  loadExecutiveProviderBalances();
 }catch(error){
  executiveOverviewData=null;
  const delivery=$("#deliveryOverview");
  if(delivery)delivery.textContent="Live metrics could not be loaded ("+error.message+").";
  const actions=$("#executiveActions");
  if(actions)actions.textContent="Executive metrics are temporarily unavailable. Refresh after checking your secure session.";
  document.querySelectorAll("[data-overview-note]").forEach(el=>el.textContent="Live data unavailable");
 }
}
async function loadExecutiveFinanceSnapshot(){
 const values=document.querySelectorAll("[data-finance-value]");
 if(!values.length)return;
 try{
  const response=await api("/api/finance/summary?currency=NGN");
  const summary=response.summary||{};
  const money=value=>"₦"+Number(value||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
  const rows={pendingRequisitions:String(summary.pendingRequisitions??0),approvedCommitments:money(summary.approvedCommitments),recordedSpend:money(summary.recordedSpend)};
  Object.entries(rows).forEach(([key,value])=>{
   const target=document.querySelector('[data-finance-value="'+key+'"]');
   const note=document.querySelector('[data-finance-note="'+key+'"]');
   if(target){target.textContent=value;target.classList.remove("placeholder");}
   if(note)note.textContent="Verified organisation-scoped finance records";
  });
 }catch(error){
  document.querySelectorAll("[data-finance-value]").forEach(el=>{el.textContent="Unavailable";el.classList.remove("placeholder");});
  document.querySelectorAll("[data-finance-note]").forEach(el=>el.textContent="Finance summary could not be verified for this session.");
 }
}
async function loadExecutiveProviderBalances(){
 const paystackTarget=document.querySelector('[data-finance-status="paystack"]');
 const paystackNote=paystackTarget?.parentElement?.querySelector(".metric-note");
 const arewaTarget=document.querySelector('[data-finance-status="arewa"]');
 const arewaNote=arewaTarget?.parentElement?.querySelector(".metric-note");
 if(!paystackTarget&&!arewaTarget)return;
 try{
  const response=await api("/api/admin/provider-accounts");
  const paystack=response.paystack||{};
  if(paystackTarget){
   if(paystack.status==="available"&&Array.isArray(paystack.balances)&&paystack.balances.length){
    const formatted=paystack.balances.map(row=>{
     const amount=Number(row.balance);
     if(!Number.isFinite(amount)||amount<0)throw new Error("invalid_paystack_balance");
     const currency=typeof row.currency==="string"&&/^[A-Z]{3}$/.test(row.currency)?row.currency:"NGN";
     return new Intl.NumberFormat("en-NG",{style:"currency",currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(amount);
    });
    paystackTarget.textContent=formatted.join(" · ");
    if(paystackNote)paystackNote.textContent="Verified read-only Paystack merchant balance"+(formatted.length>1?"s":"")+" · not company cash";
   }else if(paystack.status==="not_configured"){
    paystackTarget.textContent="Credential not configured";
    if(paystackNote)paystackNote.textContent="The production API did not receive the Paystack secret.";
   }else{
    paystackTarget.textContent="Unavailable";
    if(paystackNote)paystackNote.textContent="Paystack merchant balance could not be verified. Check live API balance-read access.";
   }
  }
  const provider=response.arewaSmart||{};
  if(arewaTarget){
   if(provider.status==="available"&&provider.balance!==undefined&&provider.balance!==null){
    const amount=Number(provider.balance);
    if(!Number.isFinite(amount)||amount<0)throw new Error("invalid_provider_balance");
    const currency=typeof provider.currency==="string"&&/^[A-Z]{3}$/.test(provider.currency)?provider.currency:"NGN";
    arewaTarget.textContent=new Intl.NumberFormat("en-NG",{style:"currency",currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(amount);
    if(arewaNote)arewaNote.textContent="Verified read-only Arewa Smart wallet balance · "+(provider.accountStatus||"status unknown");
   }else if(provider.status==="not_configured"){
    arewaTarget.textContent="Credential not configured";
    if(arewaNote)arewaNote.textContent="The production API did not receive the Arewa Smart credential.";
   }else{
    arewaTarget.textContent="Unavailable";
    if(arewaNote)arewaNote.textContent="Arewa Smart wallet balance could not be verified. Catalogue access does not confirm wallet access.";
   }
  }
 }catch(error){
  if(paystackTarget){paystackTarget.textContent="Unavailable";if(paystackNote)paystackNote.textContent="Read-only Paystack balance check failed for this session.";}
  if(arewaTarget){arewaTarget.textContent="Unavailable";if(arewaNote)arewaNote.textContent="Read-only supplier balance check failed for this session.";}
 }
}
function administrationView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">ACCESS GOVERNANCE</div><h2>People & permissions</h2><p class="panel-sub">Provision authorised identities, manage roles and suspend access.</p></div><button class="primary-button" id="refreshUsers">Refresh directory</button></div>'+
 '<section class="panel admin-create"><h3>Provision an existing identity</h3><p class="panel-sub">Use the exact OIDC subject from the selected identity provider. This does not create an identity-provider account.</p>'+
 '<form id="createUserForm" class="admin-form"><label>Identity subject<input name="identitySubject" required maxlength="255" placeholder="Exact provider subject (sub)"></label>'+
 '<label>Full name<input name="displayName" required maxlength="160" placeholder="User display name"></label><label>Work email<input name="email" type="email" required maxlength="320" placeholder="name@company.com"></label>'+
 '<label>Initial role<select name="role" required><option value="" disabled selected>Choose initial role</option><option value="staff">Staff</option><option value="executive">Executive</option><option value="division_lead">Division lead</option><option value="project_manager">Project manager</option><option value="finance">Finance</option><option value="client_partner">Client / partner</option><option value="super_admin">Super administrator</option></select></label>'+
 '<label>Division ID <span class="muted">(required only for Division lead)</span><input name="divisionId" maxlength="120" placeholder="Existing active division ID"><small class="muted">Use the ID of an existing active division, not its display name. Leave blank for every other role.</small></label><button class="primary-button" type="submit">Provision user</button><p class="form-feedback" id="createUserFeedback" role="status"></p></form></section>'+
 '<section class="panel admin-create"><h3>Invite a team member</h3><p class="panel-sub">Create a time-limited onboarding record. If Resend is configured, the invitation email is sent automatically; otherwise the screen provides a secure manual-delivery fallback. Use a mailbox you control for the agreed delivery test.</p><form id="inviteUserForm" class="admin-form"><label>Work email<input name="email" type="email" required maxlength="320"></label><label>Initial role<select name="role" required><option value="" disabled selected>Choose initial role</option><option value="staff">Staff</option><option value="executive">Executive</option><option value="division_lead">Division lead</option><option value="project_manager">Project manager</option><option value="finance">Finance</option><option value="client_partner">Client / partner</option></select></label><label>Division ID (required only for Division lead)<input name="divisionId" maxlength="120" placeholder="Existing active division ID"><small class="muted">Use an existing active division ID. Leave blank for other roles.</small></label><label>Validity<select name="expiresInHours"><option value="24">24 hours</option><option value="72" selected>3 days</option><option value="168">7 days</option></select></label><button class="primary-button" type="submit">Create invitation / send email</button><p class="form-feedback" id="inviteUserFeedback" role="status"></p></form></section><section class="panel admin-create"><h3>Role permissions guide</h3><p class="panel-sub">Role labels describe intended scope. Actual access is enforced by the server and organisation membership.</p><div class="role-guide"><p><b>Super administrator:</b> organisation-wide account, invitation and security administration. Assign only with independent approval.</p><p><b>Executive:</b> leadership visibility and authorised executive operations; not automatically a super administrator.</p><p><b>Division lead:</b> manages work within the assigned active division.</p><p><b>Project manager:</b> coordinates assigned projects and delivery work.</p><p><b>Finance:</b> authorised finance, budget and procurement work within configured controls.</p><p><b>Staff:</b> standard internal operational access within assigned permissions.</p><p><b>Client / partner:</b> restricted external relationship access; no internal administration authority.</p></div><p class="panel-sub">Only super administrators can manage user accounts and invitations. The API enforces permissions; hiding a menu item is not a security boundary.</p></section><section class="panel directory-panel"><div class="directory-heading"><h3>Onboarding invitations</h3><span id="invitationCount">Loading...</span></div><div id="invitationDirectory" class="directory-wrap"></div></section><section class="panel directory-panel"><div class="directory-heading"><h3>Organisation user directory</h3><span id="userCount">Loading…</span></div><div id="userDirectory" class="directory-wrap"><div class="empty-state">Loading authorised user records…</div></div></section>'+
 '<div class="note"><b>Security:</b> Only verified, pre-existing identity-provider accounts should be provisioned. Role changes are audited. Never assign super-admin without independent approval.</div>';
}
async function loadInvitations(){
 const target=$("#invitationDirectory");if(!target)return;
 try{
  const data=await api("/api/admin/invitations"),items=Array.isArray(data.invitations)?data.invitations:[];
  $("#invitationCount").textContent=items.length+" records";target.textContent="";
  if(!items.length){target.textContent="No invitations have been issued.";return;}
  const table=document.createElement("table");table.className="user-table";
  const head=document.createElement("thead");head.innerHTML="<tr><th>Invitation reference</th><th>Recipient</th><th>Roles</th><th>Expires</th><th>Status</th><th>Email</th><th>Action</th></tr>";table.appendChild(head);
  const body=document.createElement("tbody");
  items.forEach(item=>{
   const tr=document.createElement("tr");tr.dataset.invitationId=item.id;
   [item.id,item.email,roleLabel(item.roles),new Date(item.expires_at).toLocaleString(),item.status.toUpperCase(),(item.email_delivery_status||"not_configured").replaceAll("_"," ").toUpperCase()].forEach(value=>{const td=document.createElement("td");td.textContent=value;tr.appendChild(td);});
   const action=document.createElement("td");
   if(item.status==="pending"){const revoke=document.createElement("button");revoke.className="small-button invitation-revoke";revoke.textContent="Revoke";action.appendChild(revoke);}
   tr.appendChild(action);body.appendChild(tr);
  });
  table.appendChild(body);target.appendChild(table);
 }catch(error){target.textContent=error.message;$("#invitationCount").textContent="Unavailable";}
}
function roleLabel(roles){return (roles||[]).map(r=>r.role+(r.divisionId?" · "+r.divisionId:"")).join(", ")||"No role assigned";}
async function loadUsers(){
 const target=$("#userDirectory");if(!target)return;target.innerHTML='<div class="empty-state">Loading authorised user records…</div>';
 try{
  const data=await api("/api/admin/users"),users=Array.isArray(data.users)?data.users:[];
  $("#userCount").textContent=users.length+" users";
  if(!users.length){target.innerHTML='<div class="empty-state">No provisioned users found for this organisation.</div>';return;}
  target.innerHTML='<table class="user-table"><thead><tr><th>Person</th><th>Identity</th><th>Roles</th><th>Membership</th><th>Access controls</th></tr></thead><tbody>'+
   users.map(u=>'<tr data-user-id="'+esc(u.id)+'"><td><b>'+esc(u.display_name)+'</b><small>'+esc(u.email)+'</small></td><td><code>'+esc(u.id)+'</code></td><td><code>'+esc(u.identity_subject)+'</code></td><td>'+esc(roleLabel(u.roles))+'</td>'+
   '<td><span class="membership-pill '+(u.membership_status==="active"&&u.is_active?"active":"suspended")+'">'+(u.membership_status==="active"&&u.is_active?"ACTIVE":"SUSPENDED")+'</span></td>'+
   '<td><div class="user-actions"><select class="role-choice" aria-label="New role"><option value="" selected>Choose role</option><option value="staff">Staff</option><option value="executive">Executive</option><option value="division_lead">Division lead</option><option value="project_manager">Project manager</option><option value="finance">Finance</option><option value="client_partner">Client / partner</option><option value="super_admin">Super administrator</option></select><input class="division-choice" aria-label="Division ID" placeholder="Division ID"><button class="small-button role-save">Update role</button><button class="small-button session-list">Sessions</button><button class="small-button status-toggle" data-active="'+(u.membership_status==="active"&&u.is_active?"false":"true")+'">'+(u.membership_status==="active"&&u.is_active?"Suspend":"Activate")+'</button></div></td></tr>').join("")+
   '</tbody></table>';
 }catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'. Directory unavailable until your authorised session and database are ready.</div>';$("#userCount").textContent="Unavailable";}
}
document.addEventListener("submit",async event=>{
 if(event.target.id!=="inviteUserForm")return;
 event.preventDefault();const form=event.target,v=Object.fromEntries(new FormData(form)),feedback=$("#inviteUserFeedback");
 const role={role:v.role,...(v.divisionId.trim()?{divisionId:v.divisionId.trim()}:{})};feedback.textContent="Creating secure invitation…";
 try{
  const result=await api("/api/admin/invitations",{method:"POST",body:JSON.stringify({email:v.email,roles:[role],expiresInHours:Number(v.expiresInHours)})});
  form.reset();if(result.delivery==="sent"){feedback.textContent="Invitation email accepted by the configured email provider.";await loadInvitations();return;}const token=result.invitation.invitationToken;if(typeof token!=="string")throw new Error("Invitation created but one-time token was not returned.");
  const url=location.origin+location.pathname+"#invite="+encodeURIComponent(token);
  feedback.textContent="Created. Copy and deliver this single-use link through your approved channel; it will not be shown again.";
  const link=document.createElement("a");link.href=url;link.textContent="Open acceptance page";link.target="_blank";link.rel="noopener noreferrer";feedback.append(document.createTextNode(" "),link);
  const copy=document.createElement("button");copy.type="button";copy.className="small-button";copy.textContent="Copy secure invitation link";copy.addEventListener("click",async()=>{await navigator.clipboard.writeText(url);copy.textContent="Copied";});feedback.append(document.createTextNode(" "),copy);await loadInvitations();
 }catch(error){feedback.textContent=error.message;}
});
document.addEventListener("submit",async event=>{
 if(event.target.id!=="createUserForm")return;event.preventDefault();
 const form=event.target,v=Object.fromEntries(new FormData(form)),roles=[{role:v.role,...(v.divisionId.trim()?{divisionId:v.divisionId.trim()}:{})}],feedback=$("#createUserFeedback");
 feedback.textContent="Submitting…";
 try{await api("/api/admin/users",{method:"POST",body:JSON.stringify({identitySubject:v.identitySubject,displayName:v.displayName,email:v.email,roles})});form.reset();feedback.textContent="User provisioned. The user must sign in through the configured identity provider.";await loadUsers();}
 catch(error){feedback.textContent=error.message;}
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("button");if(!button)return;
 if(button.id==="refreshUsers"){await loadUsers();await loadInvitations();return;}
 if(button.id==="signOutButton"){try{await api("/auth/logout",{method:"POST"});location.reload();}catch(error){alert(error.message);}return;}
 const invitationRow=button.closest("tr[data-invitation-id]");
 if(invitationRow&&button.classList.contains("invitation-revoke")){const id=invitationRow.dataset.invitationId;if(!confirm("Revoke this pending invitation?"))return;try{await api("/api/admin/invitations/"+encodeURIComponent(id),{method:"DELETE"});await loadInvitations();}catch(error){alert(error.message);}return;}

 const row=button.closest("tr[data-user-id]");if(!row)return;const id=row.dataset.userId;
 if(button.classList.contains("session-list")){
  const existing=row.nextElementSibling;if(existing&&existing.classList.contains("session-detail")){existing.remove();return;}
  try{
   const data=await api("/api/admin/users/"+encodeURIComponent(id)+"/sessions");
   const sessions=Array.isArray(data.sessions)?data.sessions:[];
   const detail=document.createElement("tr");detail.className="session-detail";
   const cell=document.createElement("td");cell.colSpan=6;
   if(!sessions.length){cell.textContent="No sessions recorded for this account."; }
   else{
    const table=document.createElement("table");table.className="session-table";
    table.innerHTML="<thead><tr><th>Created</th><th>Last seen</th><th>Expires</th><th>Status</th><th>Action</th></tr></thead>";
    const body=document.createElement("tbody");
    sessions.forEach(session=>{
     const tr=document.createElement("tr");
     const values=[new Date(session.created_at).toLocaleString(),new Date(session.last_seen_at).toLocaleString(),new Date(session.expires_at).toLocaleString(),session.revoked_at?"Revoked":new Date(session.expires_at)<=new Date()?"Expired":"Active"];
     values.forEach(value=>{const td=document.createElement("td");td.textContent=value;tr.appendChild(td);});
     const action=document.createElement("td");
     if(!session.revoked_at&&new Date(session.expires_at)>new Date()){
      const revoke=document.createElement("button");revoke.type="button";revoke.className="small-button revoke-session";revoke.textContent="Revoke";revoke.dataset.sessionId=session.session_id;action.appendChild(revoke);
     }else action.textContent="—";
     tr.appendChild(action);body.appendChild(tr);
    });
    table.appendChild(body);cell.appendChild(table);
   }
   detail.appendChild(cell);row.after(detail);
  }catch(error){alert(error.message);}
  return;
 }
 if(button.classList.contains("revoke-session")){
  const sessionId=button.dataset.sessionId;if(!confirm("Revoke this browser session immediately?"))return;
  try{await api("/api/admin/users/"+encodeURIComponent(id)+"/sessions/"+encodeURIComponent(sessionId),{method:"DELETE"});const detail=row.nextElementSibling;if(detail&&detail.classList.contains("session-detail"))detail.remove();row.querySelector(".session-list").click();}catch(error){alert(error.message);}
  return;
 }
 if(button.classList.contains("status-toggle")){
  const active=button.dataset.active==="true";if(!active&&!confirm("Suspend this user's ARFTECH access and revoke active sessions?"))return;
  try{await api("/api/admin/users/"+encodeURIComponent(id)+"/status",{method:"PATCH",body:JSON.stringify({isActive:active})});await loadUsers();}catch(error){alert(error.message);}return;
 }
 if(button.classList.contains("role-save")){
  const role=row.querySelector(".role-choice").value,divisionId=row.querySelector(".division-choice").value.trim();
  if(!role){alert("Choose a role before updating this user.");return;}
  if(role==="division_lead"&&!divisionId){alert("Enter the active division ID for a division lead.");return;}
  if(role!=="division_lead"&&divisionId){alert("Clear the Division ID unless the selected role is Division lead.");return;}
  if(!confirm("Replace this user's current role assignments with the selected role?"))return;
  try{await api("/api/admin/users/"+encodeURIComponent(id)+"/roles",{method:"PUT",body:JSON.stringify({roles:[{role,...(divisionId?{divisionId}:{})}]})});await loadUsers();}catch(error){alert(error.message);}
 }
});



function approvalGovernanceView(){
 if(!currentUser||!currentUser.roles.includes("super_admin")) return '<section class="panel"><h3>Approval authority register</h3><div class="empty-state">Only a super administrator can view or change approval authority policies.</div></section>';
 return '<section class="panel"><div class="admin-toolbar"><div><div class="eyebrow">ADMIN-ONLY DECISIONS</div><h2>Digital Services Approval Centre</h2><p class="panel-sub">Review service activation proposals here. Only an Admin can approve or reject a request. Activation remains subject to provider readiness and approved category pricing.</p></div><button class="secondary-button" type="button" data-open-digital-pricing>Open full price control</button></div><h3>Service activation requests</h3><div id="serviceActivationRequests" class="directory-wrap"><div class="empty-state">Loading activation requests…</div></div><h3>NIN & BVN printing markup approvals</h3><p class="panel-sub">Review pending option-specific NIN/BVN slip markup proposals. Decisions require a recorded reason. The sole-Super-Admin exception is enforced by the API.</p><div id="identityPrintingMarkupApprovals" class="directory-wrap"><div class="empty-state">Loading printing markup proposals…</div></div><h3>Other service proposals</h3><div id="serviceCategoryRows" class="directory-wrap"><div class="empty-state">Loading pending service decisions…</div></div><h3>Decision audit history</h3><div id="serviceApprovalAudit" class="directory-wrap"><div class="empty-state">Loading decision history…</div></div></section>'+
 '<div class="admin-toolbar"><div><div class="eyebrow">GOVERNANCE CONTROLS</div><h2>Approval authority register</h2><p class="panel-sub">Configure permitted approver roles, sequential stages and optional currency-specific financial ceilings.</p></div><button class="primary-button" id="refreshApprovalPolicies">Refresh policies</button></div>'+
 '<section class="panel admin-create"><h3 id="approvalPolicyEditorHeading">Create a category policy</h3><form id="approvalPolicyForm" class="admin-form">'+
 '<label>Approval category<select name="approvalType" required><option value="">Choose an approval category</option><option value="purchase">Procurement / purchase</option><option value="expense">Operating expense</option><option value="payment">Payment authorisation</option><option value="budget">Budget allocation</option><option value="contract">Contracts and agreements</option><option value="recruitment">Recruitment and staffing</option><option value="project">Project approval</option><option value="vendor">Supplier / partner onboarding</option><option value="asset_disposal">Asset disposal</option><option value="travel">Business travel</option><option value="other">Other / custom category</option></select></label><label id="approvalCustomCategoryWrap" hidden>Custom category name<input name="customApprovalType" maxlength="80" placeholder="Enter a clear category name"></label>'+
 '<label>Escalation window (hours)<input name="escalationHours" type="number" min="1" max="720" value="24" required></label><fieldset><legend>Sequential approval stages</legend><p class="panel-sub">Add approval stages in the order they must be completed. Separate multiple permitted roles with commas.</p><div id="approvalStageRows"><label>Stage 1 roles<input name="approvalStageRow" placeholder="finance" value="finance"></label></div><div class="button-row"><button type="button" class="secondary-button" id="addApprovalStage">Add stage</button><button type="button" class="secondary-button" id="clearApprovalStages">Use category default</button></div><textarea name="stages" hidden></textarea></fieldset>'+
 '<fieldset><legend>Authorised approver roles</legend><label><input type="checkbox" name="approverRoles" value="super_admin" checked> Super administrator</label><label><input type="checkbox" name="approverRoles" value="executive" checked> Executive</label><label><input type="checkbox" name="approverRoles" value="finance"> Finance</label><label><input type="checkbox" name="approverRoles" value="division_lead"> Division lead</label></fieldset>'+
 '<fieldset><legend>Tiered financial authority</legend><label>Currency<input name="limitCurrency" maxlength="3" value="NGN" pattern="[A-Z]{3}" required></label><div id="approvalTierRows"><div class="approval-tier-row"><label>Ceiling<input name="approvalTierAmount" inputmode="decimal" placeholder="100000.00"></label><label>Required roles<input name="approvalTierRoles" placeholder="finance"></label><button type="button" class="secondary-button" data-remove-approval-row>Remove</button></div></div><div class="button-row"><button type="button" class="secondary-button" id="addApprovalTier">Add authority band</button></div><textarea name="financialTiers" hidden></textarea><small>Enter ceilings in strictly increasing order. Each request uses the first ceiling at or above its amount; amounts above the final ceiling are blocked. Every tier role must also be included in the authorised approver roles above.</small></fieldset>'+
 '<label><input type="checkbox" name="active" checked> Policy active</label><div class="button-row"><button class="primary-button" id="saveApprovalPolicy" type="submit">Save authority policy</button><button class="secondary-button" id="cancelApprovalPolicyEdit" type="button" hidden>Cancel editing</button></div><p class="form-feedback" id="approvalPolicyFeedback" role="status"></p></form></section>'+
 '<section class="panel directory-panel"><div class="directory-heading"><h3>Configured approval categories</h3><span id="approvalPolicyCount">Loading…</span></div><div id="approvalPolicies" class="directory-wrap"><div class="empty-state">Loading policies…</div></div></section>'+
 '<section class="panel"><h3>How approval control works</h3><div class="readiness-live"><div><span>1 · Submit</span><b>Request is recorded</b><small>Requester, amount, reason and supporting reference are retained.</small></div><div><span>2 · Review</span><b>Authorised roles decide</b><small>Configured stages and financial limits are checked by the API.</small></div><div><span>3 · Record</span><b>Decision is auditable</b><small>Approval or rejection is recorded against the request.</small></div></div><p class="panel-sub">Saving a policy does not create a request or move money. It changes the rules applied to matching approval requests.</p></section><div class="note"><b>Control boundary:</b> A configured policy is enforced by the API when a decision is made. The escalation window is stored for future escalation automation; automatic escalation reminders are not enabled in this release. Financial ceilings apply to requests submitted with an amount and matching currency. Do not activate financial limits until the authorised roles and ceilings have been formally approved.</div>';
}
let approvalPolicyCache=[];
function approvalPolicyLabel(value){const labels={purchase:"Procurement / purchase",expense:"Operating expense",payment:"Payment authorisation",budget:"Budget allocation",contract:"Contracts and agreements",recruitment:"Recruitment and staffing",project:"Project approval",vendor:"Supplier / partner onboarding",asset_disposal:"Asset disposal",travel:"Business travel"};return labels[value]||value;}
function approvalPolicySummary(p){const stages=(p.stages||[]).map((s,i)=>"Stage "+(i+1)+": "+(s.approverRoles||[]).join(", "));const tiers=p.financialTiers?.length?p.financialTiers.map(t=>t.maxAmount+" "+t.currency+" · "+(t.requiredRoles||[]).join(", ")):p.financialLimit?[p.financialLimit.maxAmount+" "+p.financialLimit.currency+" · "+(p.financialLimit.requiredRoles||[]).join(", ")]:[];return {stages:stages.length?stages:["Category default authority"],tiers:tiers.length?tiers:["No financial ceiling configured"]};}
async function loadApprovalPolicies(){
 const target=$("#approvalPolicies");if(!target)return;
 try{
  const data=await api("/api/approvals/policies");approvalPolicyCache=Array.isArray(data.policies)?data.policies:[];
  const policies=approvalPolicyCache,active=policies.filter(p=>p.active).length,inactive=policies.length-active;
  $("#approvalPolicyCount").textContent=policies.length+" policies · "+active+" active · "+inactive+" inactive";
  if(!policies.length){target.innerHTML='<div class="empty-state">No category policies configured. Existing baseline approver rules remain in effect. No new policy has been activated.</div>';return;}
  target.innerHTML='<div class="readiness-live"><div><span>Configured policies</span><b>'+policies.length+'</b><small>Approval categories with a saved policy</small></div><div><span>Active</span><b>'+active+'</b><small>Applied to matching approval decisions</small></div><div><span>Inactive</span><b>'+inactive+'</b><small>Saved but not currently applied</small></div></div><table class="audit-table"><thead><tr><th>Category</th><th>Permitted roles</th><th>Stages</th><th>Financial authority</th><th>Escalation</th><th>Status</th><th>Action</th></tr></thead><tbody>'+
   policies.map((p,i)=>{const summary=approvalPolicySummary(p);return '<tr><td><b>'+esc(approvalPolicyLabel(p.approvalType))+'</b></td><td>'+esc((p.approverRoles||[]).join(", "))+'</td><td>'+esc(summary.stages.join(" → "))+'</td><td>'+esc(summary.tiers.join("; "))+'</td><td>'+esc(p.escalationHours)+' hours</td><td>'+(p.active?'<span class="audit-outcome success">ACTIVE</span>':'<span class="audit-outcome denied">INACTIVE</span>')+'</td><td><button type="button" class="secondary-button" data-edit-approval-policy="'+i+'">Review / edit</button></td></tr>';}).join("")+'</tbody></table><p class="panel-sub">Policy changes affect future approval decisions. Existing approval history is retained. Policies with financial limits should be reviewed carefully before activation.</p>';
 }catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'</div>';$("#approvalPolicyCount").textContent="Unavailable";}
}
function resetApprovalPolicyEditor(){
 const form=$("#approvalPolicyForm");if(!form)return;form.reset();form.elements.escalationHours.value="24";form.elements.limitCurrency.value="NGN";
 $("#approvalStageRows").innerHTML='<label>Stage 1 roles<input name="approvalStageRow" placeholder="finance" value="finance"></label>';
 $("#approvalTierRows").innerHTML='<div class="approval-tier-row"><label>Ceiling<input name="approvalTierAmount" inputmode="decimal" placeholder="100000.00"></label><label>Required roles<input name="approvalTierRoles" placeholder="finance"></label><button type="button" class="secondary-button" data-remove-approval-row>Remove</button></div>';
 $("#approvalCustomCategoryWrap").hidden=true;$("#cancelApprovalPolicyEdit").hidden=true;$("#saveApprovalPolicy").textContent="Save authority policy";$("#approvalPolicyEditorHeading").textContent="Create a category policy";form.dataset.editingCategory="";
}
function editApprovalPolicy(index){
 const p=approvalPolicyCache[Number(index)];if(!p)return;const form=$("#approvalPolicyForm");if(!form)return;
 const known=["purchase","expense","payment","budget","contract","recruitment","project","vendor","asset_disposal","travel"];
 form.dataset.editingCategory=p.approvalType;form.elements.approvalType.value=known.includes(p.approvalType)?p.approvalType:"other";
 $("#approvalCustomCategoryWrap").hidden=form.elements.approvalType.value!=="other";form.elements.customApprovalType.value=known.includes(p.approvalType)?"":p.approvalType;
 form.elements.escalationHours.value=p.escalationHours||24;
 form.querySelectorAll('input[name="approverRoles"]').forEach(input=>input.checked=(p.approverRoles||[]).includes(input.value));
 $("#approvalStageRows").innerHTML="";(p.stages||[]).forEach((stage,i)=>{const label=document.createElement("label");label.textContent="Stage "+(i+1)+" roles";const input=document.createElement("input");input.name="approvalStageRow";input.value=(stage.approverRoles||[]).join(",");input.placeholder="finance,executive";label.appendChild(input);$("#approvalStageRows").appendChild(label);});
 if(!(p.stages||[]).length)$("#approvalStageRows").innerHTML="";
 $("#approvalTierRows").innerHTML="";const tiers=p.financialTiers?.length?p.financialTiers:(p.financialLimit?[p.financialLimit]:[]);
 if(tiers.length){form.elements.limitCurrency.value=tiers[0].currency||"NGN";tiers.forEach(t=>{const row=document.createElement("div");row.className="approval-tier-row";const amount=document.createElement("input");amount.name="approvalTierAmount";amount.inputMode="decimal";amount.value=t.maxAmount||"";const roles=document.createElement("input");roles.name="approvalTierRoles";roles.value=(t.requiredRoles||[]).join(",");row.innerHTML="<label>Ceiling</label><label>Required roles</label>";row.children[0].appendChild(amount);row.children[1].appendChild(roles);const remove=document.createElement("button");remove.type="button";remove.className="secondary-button";remove.dataset.removeApprovalRow="";remove.textContent="Remove";row.appendChild(remove);$("#approvalTierRows").appendChild(row);});}else{form.elements.limitCurrency.value="NGN";}
 form.elements.active.checked=!!p.active;$("#approvalPolicyEditorHeading").textContent="Editing policy: "+approvalPolicyLabel(p.approvalType);$("#saveApprovalPolicy").textContent="Update authority policy";$("#cancelApprovalPolicyEdit").hidden=false;
 const feedback=$("#approvalPolicyFeedback");feedback.textContent="Review the existing authority settings below. Saving will update this category's policy.";
 form.scrollIntoView({behavior:"smooth",block:"start"});
}
document.addEventListener("submit",async event=>{
 if(event.target.id!=="approvalPolicyForm")return;
 event.preventDefault();const form=event.target,feedback=$("#approvalPolicyFeedback");
 const roles=[...form.querySelectorAll('input[name="approverRoles"]:checked')].map(x=>x.value);const stageRows=[...form.querySelectorAll('input[name="approvalStageRow"]')].map(x=>x.value.trim()).filter(Boolean);form.elements.stages.value=stageRows.join("\n");const tierRows=[...form.querySelectorAll(".approval-tier-row")].map(row=>{const amount=row.querySelector('input[name="approvalTierAmount"]').value.trim();const roles=row.querySelector('input[name="approvalTierRoles"]').value.trim();return amount&&roles?amount+":"+roles:"";}).filter(Boolean);form.elements.financialTiers.value=tierRows.join("\n");
 if(!roles.length){feedback.textContent="Select at least one authorised role.";return;}
 const rawStages=form.elements.stages.value.trim();const stages=rawStages?rawStages.split(/\r?\n/).map(line=>({approverRoles:line.split(",").map(role=>role.trim()).filter(Boolean)})):undefined;const rawTiers=form.elements.financialTiers.value.trim();const financialTiers=rawTiers?{currency:form.elements.limitCurrency.value.trim().toUpperCase(),tiers:rawTiers.split(/\r?\n/).map(line=>{const [maxAmount,rawRoles]=line.split(":");return {maxAmount:(maxAmount||"").trim(),requiredRoles:(rawRoles||"").split(",").map(role=>role.trim()).filter(Boolean)};})}:undefined;if(financialTiers&&!/^[A-Z]{3}$/.test(financialTiers.currency)){feedback.textContent="Enter a three-letter uppercase currency code.";return;}if(financialTiers&&financialTiers.tiers.some(t=>!/^(0|[1-9]\d{0,17})\.\d{2}$/.test(t.maxAmount)||!t.requiredRoles.length)){feedback.textContent="Each authority band needs a valid amount with two decimal places and at least one required role.";return;}if(financialTiers&&financialTiers.tiers.some((t,i,a)=>i>0&&Number(t.maxAmount)<=Number(a[i-1].maxAmount))){feedback.textContent="Financial ceilings must be strictly increasing.";return;}if(financialTiers&&financialTiers.tiers.some(t=>t.requiredRoles.some(role=>!roles.includes(role)))){feedback.textContent="Every tier authority role must also be selected in the authorised approver roles above.";return;}const selectedCategory=form.elements.approvalType.value;const approvalType=selectedCategory==="other"?form.elements.customApprovalType.value.trim():selectedCategory;if(approvalType.length<2){feedback.textContent="Choose a category or enter a custom category name.";return;}const payload={approvalType,approverRoles:roles,escalationHours:Number(form.elements.escalationHours.value),active:form.elements.active.checked,...(stages?{stages}:{}),...(financialTiers?{financialTiers}:{})};
 const editing=!!form.dataset.editingCategory;const action=editing?"update":"create";const confirmation=(editing?"Update":"Create")+" the "+approvalType+" approval policy? "+(payload.active?"This policy will be active and enforced for matching future approval decisions.":"This policy will be saved as inactive.");if(!confirm(confirmation))return;try{await api("/api/approvals/policies",{method:"PUT",body:JSON.stringify(payload)});feedback.textContent="Policy "+(editing?"updated":"created")+" and audited.";resetApprovalPolicyEditor();await loadApprovalPolicies();}
 catch(error){feedback.textContent=error.message;}
});
function addApprovalStageRow(){const host=$("#approvalStageRows");if(!host)return;const n=host.querySelectorAll('input[name="approvalStageRow"]').length+1;const label=document.createElement("label");label.innerHTML="Stage "+n+" roles<input name=\"approvalStageRow\" placeholder=\"finance,executive\">";host.appendChild(label);}function addApprovalTierRow(){const host=$("#approvalTierRows");if(!host)return;const row=document.createElement("div");row.className="approval-tier-row";row.innerHTML="<label>Ceiling<input name=\"approvalTierAmount\" inputmode=\"decimal\" placeholder=\"100000.00\"></label><label>Required roles<input name=\"approvalTierRoles\" placeholder=\"finance,executive\"></label><button type=\"button\" class=\"secondary-button\" data-remove-approval-row>Remove</button>";host.appendChild(row);}document.addEventListener("click",event=>{if(event.target.closest("#addApprovalStage")){addApprovalStageRow();return;}if(event.target.closest("#clearApprovalStages")){$("#approvalStageRows").innerHTML="";return;}if(event.target.closest("#addApprovalTier")){addApprovalTierRow();return;}if(event.target.closest("[data-remove-approval-row]")){const row=event.target.closest(".approval-tier-row");if(row&&$("#approvalTierRows").contains(row)){row.remove();return;}}});document.addEventListener("change",event=>{if(event.target.matches("#approvalPolicyForm select[name=approvalType]")){const wrap=$("#approvalCustomCategoryWrap");if(wrap)wrap.hidden=event.target.value!=="other";}});
document.addEventListener("click",event=>{if(event.target.closest("[data-open-digital-pricing]")){$('[data-view="digital-pricing"]')?.click();return;}if(event.target.closest("#refreshApprovalPolicies")){loadApprovalPolicies();return;}const edit=event.target.closest("[data-edit-approval-policy]");if(edit){editApprovalPolicy(edit.dataset.editApprovalPolicy);return;}if(event.target.closest("#cancelApprovalPolicyEdit")){resetApprovalPolicyEditor();return;}});
function readinessView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">LEADERSHIP CONTROL ROOM</div><h2>Production activation checklist</h2><p class="panel-sub">Live configuration preflight. This screen never displays secret values or changes production infrastructure.</p></div><button class="primary-button" id="refreshReadiness">Run checks again</button>'+(currentUser&&currentUser.roles.includes("super_admin")?'<button class="small-button" id="openEmailTest" type="button">Test email delivery</button>':'')+'</div>'+
 '<section class="panel readiness-panel" id="emailTestPanel" hidden><h3>Send a test email</h3><p class="panel-sub">Send a delivery check to an inbox you control. This does not create a user account or invitation.</p><form class="admin-form" id="emailTestForm"><label>Recipient email<input name="email" type="email" maxlength="320" autocomplete="email" placeholder="you@example.com" required></label><button class="primary-button" type="submit">Send test email</button><p class="form-feedback" id="emailTestFeedback" role="status" aria-live="polite"></p></form></section>'+
 '<div id="readinessSummary" class="readiness-summary"><div class="empty-state">Checking configuration…</div></div>'+
 '<section class="panel readiness-panel"><div class="directory-heading"><h3>Configuration controls</h3><span id="readinessCheckedAt">Checking…</span></div><div id="readinessItems" class="readiness-list"><div class="empty-state">Loading readiness checks…</div></div></section>'+
 '<section class="panel readiness-panel"><h3>Production activation sequence</h3><ol class="readiness-steps"><li>Select an OIDC provider and register the exact HTTPS callback URL.</li><li>Provision PostgreSQL with verified TLS, backups and a tested restore procedure.</li><li>Set credentials only in the hosting provider’s encrypted environment settings.</li><li>Run migration CI against a disposable database; obtain change approval and backup confirmation before any production migration.</li><li>Test sign-in, invitation acceptance, role boundaries, CSRF protection and audit records with controlled accounts.</li><li>Verify the email sender domain and run a controlled invitation delivery test.</li></ol></section>'+
 '<div class="note"><b>Safety boundary:</b> A green configuration check is not a live provider authentication test or production launch approval. Sending a test email requires a separate explicit action. This dashboard does not create resources, reveal secrets or run migrations.</div>';
}
async function loadProductionReadiness(){
 const summary=$("#readinessSummary"),items=$("#readinessItems");if(!summary||!items)return;
 summary.innerHTML='<div class="empty-state">Checking protected configuration…</div>';items.innerHTML="";
 try{
  const data=await api("/api/admin/production-readiness");
  const status=data.status||"blocked";
  const title=status==="ready"?"Configuration preflight passed":status==="ready_with_warnings"?"Configuration present with outstanding warnings":"Production activation blocked";
  summary.innerHTML='<article class="readiness-status '+esc(status)+'"><div><span class="eyebrow">OVERALL STATUS</span><h3>'+esc(title)+'</h3><p>Browser login: '+(data.readyForBrowserLogin?"Structurally configured":"Not ready")+' · Invitation email: '+(data.readyForInvitationEmail?"Structurally configured":"Not ready")+'</p></div><span class="readiness-pill">'+esc(status.replaceAll("_"," ").toUpperCase())+'</span></article>'+
   '<div class="readiness-live"><div><span>PostgreSQL connectivity</span><b class="'+(data.databaseConnectivity==="reachable"?"ready":"blocked")+'">'+esc((data.databaseConnectivity||"not_configured").replaceAll("_"," ").toUpperCase())+'</b></div><div><span>Browser sign-in</span><b class="'+(data.readyForBrowserLogin?"ready":"blocked")+'">'+(data.readyForBrowserLogin?"CONFIGURED":"BLOCKED")+'</b></div><div><span>Invitation email</span><b class="'+(data.readyForInvitationEmail?"ready":"warning")+'">'+(data.readyForInvitationEmail?"CONFIGURED":"NOT READY")+'</b></div></div>';
  $("#readinessCheckedAt").textContent="Checked "+new Date(data.checkedAt).toLocaleString();
  const rows=Array.isArray(data.items)?data.items:[];
  items.innerHTML=rows.map(item=>'<article class="readiness-item"><span class="readiness-indicator '+(item.ready?"ready":item.severity==="blocker"?"blocked":"warning")+'"></span><div><b>'+esc(item.code.replaceAll("_"," "))+'</b><p>'+esc(item.message)+'</p></div><span class="readiness-result '+(item.ready?"ready":item.severity==="blocker"?"blocked":"warning")+'">'+(item.ready?"READY":item.severity.toUpperCase())+'</span></article>').join("")||'<div class="empty-state">No configuration checks returned.</div>';
 }catch(error){
  summary.innerHTML='<div class="empty-state">'+esc(error.message)+'. Sign in with an authorised executive or super-administrator account and confirm the API is connected.</div>';
  items.innerHTML="";
  $("#readinessCheckedAt").textContent="Unavailable";
 }
}
document.addEventListener("click",event=>{if(event.target.closest("#refreshReadiness"))loadProductionReadiness();if(event.target.closest("#openEmailTest")){const panel=$("#emailTestPanel");if(panel){panel.hidden=!panel.hidden;if(!panel.hidden)panel.querySelector("input")?.focus();}}});
function arewaReadinessView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">PROVIDER CONTROL · SUPER ADMIN ONLY</div><h2>Arewa provider readiness</h2><p class="panel-sub">Read-only checks of provider authentication, price catalogue and all four data-network catalogues.</p></div><button class="primary-button" id="refreshArewaReadiness" type="button">Run provider checks</button></div>'+
 '<div id="arewaReadinessSummary" class="readiness-summary"><div class="empty-state">Provider checks have not yet been run in this view.</div></div>'+
 '<section class="panel readiness-panel"><div class="directory-heading"><h3>Provider diagnostics</h3><span id="arewaCheckedAt">Not checked</span></div><div id="arewaReadinessItems" class="readiness-list"><div class="empty-state">Select “Run provider checks” to request a fresh diagnostic.</div></div></section>'+
 '<div class="note"><b>Safety boundary:</b> These checks do not purchase airtime or data, reserve customer funds, or access customer wallets. Provider readiness is separate from service activation; Airtime and Data remain disabled until separately approved.</div>';
}
function arewaCheckRow(label,check){
 const available=!!(check&&check.available),code=check&&typeof check.error_code==="string"?check.error_code:null;
 return '<article class="readiness-item"><span class="readiness-indicator '+(available?"ready":"blocked")+'"></span><div><b>'+esc(label)+'</b><p>'+ (available?"Provider check passed.":("Not ready"+(code?" · "+esc(code.replaceAll("_"," ")):" · No provider confirmation.")))+'</p></div><span class="readiness-result '+(available?"ready":"blocked")+'">'+(available?"AVAILABLE":"NOT READY")+'</span></article>';
}
async function loadArewaReadiness(){
 const summary=$("#arewaReadinessSummary"),items=$("#arewaReadinessItems"),checked=$("#arewaCheckedAt"),button=$("#refreshArewaReadiness");
 if(!summary||!items)return;
 if(button)button.disabled=true;
 summary.innerHTML='<div class="empty-state">Contacting the protected provider diagnostics endpoint…</div>';
 items.innerHTML="";
 try{
  const data=await api("/api/admin/arewa-readiness");
  const services=data.services||{},checks=data.checks||{},catalogues=checks.data_catalogues||{};
  const allReady=!!(services.airtime?.available&&services.data?.available);
  summary.innerHTML='<article class="readiness-status '+(allReady?"ready":"blocked")+'"><div><span class="eyebrow">AREWA SERVICE READINESS</span><h3>'+(allReady?"Provider checks passed":"Provider checks need attention")+'</h3><p>Authentication, pricing and catalogue availability are shown below. This is not an activation approval.</p></div><span class="readiness-pill">'+(allReady?"CHECKS PASSED":"NOT READY")+'</span></article>'+
   '<div class="readiness-live"><div><span>Airtime preflight</span><b class="'+(services.airtime?.available?"ready":"blocked")+'">'+(services.airtime?.available?"AVAILABLE":"BLOCKED")+'</b></div><div><span>Data preflight</span><b class="'+(services.data?.available?"ready":"blocked")+'">'+(services.data?.available?"AVAILABLE":"BLOCKED")+'</b></div><div><span>Purchase requests sent</span><b class="ready">0</b></div></div>';
  const rows=[["Arewa authentication & wallet access",checks.authentication_and_wallet_access],["Airtime price catalogue",checks.airtime_price_catalogue],["MTN data catalogue",catalogues["mtn-data"]],["Airtel data catalogue",catalogues["airtel-data"]],["Glo data catalogue",catalogues["glo-data"]],["9mobile data catalogue",catalogues["etisalat-data"]]];
  items.innerHTML=rows.map(([label,check])=>arewaCheckRow(label,check)).join("")+
   '<article class="readiness-item"><span class="readiness-indicator ready"></span><div><b>Customer wallet isolation</b><p>Customer wallets were not accessed during these checks.</p></div><span class="readiness-result ready">CONFIRMED</span></article>';
  checked.textContent="Checked "+(data.checkedAt?new Date(data.checkedAt).toLocaleString():"just now")+(data.providerResponded?"":" · provider returned a non-success response");
 }catch(error){
  summary.innerHTML='<div class="empty-state">'+esc(error.message||"Arewa readiness checks are unavailable.")+'</div>';
  items.innerHTML="";
  checked.textContent="Check unavailable";
 }finally{if(button)button.disabled=false;}
}
document.addEventListener("click",event=>{if(event.target.closest("#refreshArewaReadiness"))loadArewaReadiness();});
function auditView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">SECURITY & GOVERNANCE</div><h2>Audit event register</h2><p class="panel-sub">Organisation-scoped, chronological activity records. Read-only access.</p></div><div class="admin-actions"><button class="small-button" id="exportAudit" disabled>Export current page CSV</button><button class="primary-button" id="refreshAudit">Refresh events</button></div></div>'+
 '<section class="panel audit-org-summary"><div class="directory-heading"><div><h3>Organisation accountability</h3><p class="panel-sub">All matching organisation events, grouped by recorded staff identity.</p></div><button class="small-button" id="refreshAuditSummary">Refresh summary</button></div><div class="audit-summary" aria-live="polite"><div><b id="auditOrgTotal">—</b><span>Total events</span></div><div><b id="auditOrgActors">—</b><span>Distinct staff actors</span></div><div><b id="auditOrgDenied">—</b><span>Denied events</span></div><div><b id="auditOrgFailures">—</b><span>Failed events</span></div></div><div id="auditActorTable" class="directory-wrap"><div class="empty-state">Loading staff activity…</div></div></section>'+
 '<section class="audit-summary" aria-live="polite"><div><b id="auditPageTotal">—</b><span>Events on this page</span></div><div><b id="auditPageActors">—</b><span>Distinct actors on this page</span></div><div><b id="auditPageDenied">—</b><span>Denied events on this page</span></div><div><b id="auditPageFailures">—</b><span>Failed events on this page</span></div></section>'+
 '<section class="panel audit-filter-panel"><form id="auditFilterForm" class="audit-filters"><label>Search<input name="q" maxlength="160" placeholder="Action, resource, actor or request ID"></label>'+
 '<label>Outcome<select name="outcome"><option value="">All outcomes</option><option value="success">Success</option><option value="denied">Denied</option><option value="failure">Failure</option></select></label>'+
 '<label>From<input type="date" name="from"></label><label>To<input type="date" name="to"></label><button class="primary-button" type="submit">Apply filters</button></form></section>'+
 '<section class="panel audit-panel"><div class="directory-heading"><h3>Recorded events</h3><span id="auditCount">Loading…</span></div><div id="auditEvents" class="directory-wrap"><div class="empty-state">Loading audit records…</div></div><div class="audit-pagination"><button class="small-button" id="auditPrevious" disabled>Previous</button><span id="auditPageLabel">Page 1</span><button class="small-button" id="auditNext" disabled>Next</button></div></section>'+
 '<div class="note"><b>Audit integrity:</b> Records are read from the append-only audit event store and filtered by the authenticated organisation. This interface cannot edit or delete events.</div>';
}
let auditPage=1,auditPages=1,auditCurrentEvents=[];
function exportAuditCurrentPage(){
 if(!auditCurrentEvents.length)return;
 const columns=["occurred_at","actor_name","actor_email","action","resource_type","resource_id","outcome","request_id","ip_address"];
 const quote=value=>'"'+String(value??"").replace(/"/g,'""')+'"';
 const csv=[columns.join(","),...auditCurrentEvents.map(event=>columns.map(key=>quote(event[key])).join(","))].join("\r\n");
 const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),link=document.createElement("a");
 link.href=url;link.download="arftech-audit-page-"+new Date().toISOString().slice(0,10)+".csv";link.click();URL.revokeObjectURL(url);
}
async function loadAuditSummary(from="",to=""){
 const target=$("#auditActorTable");if(!target)return;
 const params=new URLSearchParams();if(from)params.set("from",String(from));if(to)params.set("to",String(to));
 target.innerHTML='<div class="empty-state">Loading staff activity…</div>';
 try{
  const data=await api("/api/admin/audit-summary"+(params.size?"?"+params.toString():""));
  const totals=data.totals||{};
  $("#auditOrgTotal").textContent=String(totals.totalEvents??0);
  $("#auditOrgActors").textContent=String(totals.distinctActors??0);
  $("#auditOrgDenied").textContent=String(totals.deniedEvents??0);
  $("#auditOrgFailures").textContent=String(totals.failureEvents??0);
  const actors=Array.isArray(data.actors)?data.actors:[];
  if(!actors.length){target.innerHTML='<div class="empty-state">No staff-attributed audit events in this date range.</div>';return;}
  target.innerHTML='<table class="audit-table"><thead><tr><th>Staff member</th><th>Total events</th><th>Success</th><th>Denied</th><th>Failed</th><th>Last activity</th></tr></thead><tbody>'+
   actors.map(a=>'<tr><td><b>'+esc(a.actor_name||"Unresolved staff")+'</b><small>'+esc(a.actor_email||"")+'</small></td><td>'+esc(a.total_events??"0")+'</td><td>'+esc(a.success_events??"0")+'</td><td>'+esc(a.denied_events??"0")+'</td><td>'+esc(a.failure_events??"0")+'</td><td>'+esc(a.last_activity_at?new Date(a.last_activity_at).toLocaleString():"—")+'</td></tr>').join("")+'</tbody></table>';
 }catch(error){
  $("#auditOrgTotal").textContent="—";$("#auditOrgActors").textContent="—";$("#auditOrgDenied").textContent="—";$("#auditOrgFailures").textContent="—";
  target.innerHTML='<div class="empty-state">'+esc(error.message)+'. Organisation summary is unavailable until the audit database is configured.</div>';
 }
}
async function loadAudit(){
 const target=$("#auditEvents");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading audit records…</div>';
 const form=$("#auditFilterForm"),filters=form?Object.fromEntries(new FormData(form)):{};
 loadAuditSummary(filters.from||"",filters.to||"");
 const params=new URLSearchParams({page:String(auditPage),limit:"25"});
 Object.entries(filters).forEach(([key,value])=>{if(value)params.set(key,String(value));});
 try{
  const data=await api("/api/admin/audit-events?"+params.toString());
  const events=Array.isArray(data.events)?data.events:[];
  auditCurrentEvents=events;
  const actors=new Set(events.map(e=>e.actor_email||e.actor_name||"System / unresolved"));
  $("#auditPageTotal").textContent=String(events.length);$("#auditPageActors").textContent=String(actors.size);
  $("#auditPageDenied").textContent=String(events.filter(e=>e.outcome==="denied").length);$("#auditPageFailures").textContent=String(events.filter(e=>e.outcome==="failure").length);
  $("#exportAudit").disabled=!events.length;
  auditPages=Math.max(1,data.pagination?.pages||1);
  $("#auditCount").textContent=(data.pagination?.total??events.length)+" events";
  $("#auditPageLabel").textContent="Page "+auditPage+" of "+auditPages;
  $("#auditPrevious").disabled=auditPage<=1;$("#auditNext").disabled=auditPage>=auditPages;
  if(!events.length){target.innerHTML='<div class="empty-state">No audit events match these filters.</div>';return;}
  target.innerHTML='<table class="audit-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Resource</th><th>Outcome</th><th>Request ID</th></tr></thead><tbody>'+
   events.map(e=>'<tr><td>'+esc(new Date(e.occurred_at).toLocaleString())+'</td><td><b>'+esc(e.actor_name||"System / unresolved")+'</b><small>'+esc(e.actor_email||"")+'</small></td><td><code>'+esc(e.action)+'</code></td><td>'+esc(e.resource_type)+(e.resource_id?'<small>'+esc(e.resource_id)+'</small>':"")+'</td><td><span class="audit-outcome '+esc(e.outcome)+'">'+esc(e.outcome).toUpperCase()+'</span></td><td><code>'+esc(e.request_id||"—")+'</code></td></tr>').join("")+
   '</tbody></table>';
 }catch(error){
  auditCurrentEvents=[];$("#exportAudit").disabled=true;$("#auditPageTotal").textContent="—";$("#auditPageActors").textContent="—";$("#auditPageDenied").textContent="—";$("#auditPageFailures").textContent="—";
  target.innerHTML='<div class="empty-state">'+esc(error.message)+'. Audit data is available only to authorised executives or super administrators when PostgreSQL is configured.</div>';
  $("#auditCount").textContent="Unavailable";$("#auditPageLabel").textContent="Page "+auditPage;
  $("#auditPrevious").disabled=true;$("#auditNext").disabled=true;
 }
}
document.addEventListener("submit",event=>{
 if(event.target.id!=="auditFilterForm")return;
 event.preventDefault();auditPage=1;loadAudit();
});
document.addEventListener("click",async event=>{
 const button=event.target.closest("button");if(!button)return;
 if(button.id==="refreshStoreFulfilment"){loadDeliveryRates();loadFreeDeliveryEntitlements();loadStoreGovernance();loadDeliveryAgreements();loadStoreFulfilment();loadStoreReceiptStatus();return;}
 if(button.id==="refreshStoreReceipts"){loadStoreReceiptStatus();return;}
 const deleteControl=button.closest("[data-store-delete]");
 if(deleteControl){
  const path=deleteControl.dataset.storeDelete,id=deleteControl.dataset.recordId;
  if(!confirm("Permanently delete this inactive, unapproved "+({ "collection-points":"collection point","logistics-partners":"logistics partner","delivery-agreements":"delivery agreement","delivery-rates":"delivery rate"}[path]||"record")+"?"))return;
  deleteControl.disabled=true;
  try{
   await api("/api/store-fulfilment/"+path+"/"+encodeURIComponent(id),{method:"DELETE"});
   if(path==="delivery-rates")await loadDeliveryRates();
   else if(path==="delivery-agreements")await loadDeliveryAgreements();
   else await loadStoreGovernance();
  }catch(error){alert(error.message);}finally{deleteControl.disabled=false;}
  return;
 }
 const rateStatus=button.closest("[data-store-rate-status]");
 if(rateStatus){
  const id=rateStatus.dataset.recordId,isActive=rateStatus.dataset.active==="true";
  rateStatus.disabled=true;
  const reason=prompt("Enter the reason for "+(isActive?"activating":"deactivating")+" this delivery route (at least 8 characters):");
  if(!reason||reason.trim().length<8){rateStatus.disabled=false;return;}
  try{await api("/api/store-fulfilment/delivery-rates/"+encodeURIComponent(id)+"/status",{method:"PATCH",body:JSON.stringify({isActive,reason:reason.trim()})});await loadDeliveryRates();if(typeof window.loadNationalDeliveryPricing==="function")await window.loadNationalDeliveryPricing();}
  catch(error){alert(error.message);}finally{rateStatus.disabled=false;}
  return;
 }
 const governanceControl=button.closest("[data-store-governance]");
 if(governanceControl){
  const path=governanceControl.dataset.storeGovernance,id=governanceControl.dataset.governanceId,status=governanceControl.dataset.governanceStatus;
  governanceControl.disabled=true;
  try{await api("/api/store-fulfilment/"+path+"/"+encodeURIComponent(id)+"/status",{method:"PATCH",body:JSON.stringify({status})});await loadStoreGovernance();}
  catch(error){alert(error.message);}finally{governanceControl.disabled=false;}
  return;
 }
 if(button.id==="refreshAudit"){loadAudit();return;}
 if(button.id==="refreshAuditSummary"){const form=$("#auditFilterForm"),filters=form?Object.fromEntries(new FormData(form)):{};loadAuditSummary(filters.from||"",filters.to||"");return;}
 if(button.id==="exportAudit"){exportAuditCurrentPage();return;}
 if(button.id==="auditPrevious"&&auditPage>1){auditPage--;loadAudit();return;}
 if(button.id==="auditNext"&&auditPage<auditPages){auditPage++;loadAudit();}
});


document.addEventListener("click",async event=>{
 const trigger=event.target.closest("#notificationTrigger");
 if(trigger){setView("notifications");return;}
 if(event.target.closest("#notificationAll")){loadNotifications(false);return;}
 if(event.target.closest("#notificationUnread")){loadNotifications(true);return;}
 if(event.target.closest("#notificationRefresh")){loadNotifications(notificationUnreadOnly);return;}
 const detail=event.target.closest("[data-notification-details]");
 if(detail){const panel=$("#notification-detail-"+detail.dataset.notificationDetails);if(panel){const expanded=detail.getAttribute("aria-expanded")!=="true";detail.setAttribute("aria-expanded",String(expanded));detail.textContent=expanded?"Hide details":"View details";panel.hidden=!expanded;}return;}
 const read=event.target.closest("[data-notification-read]");
 const open=event.target.closest("[data-notification-open]");
 if(!read&&!open)return;
 const id=(read||open).dataset.notificationRead||(open&&open.dataset.notificationOpen);
 try{
  if(read||open){await api("/api/notifications/"+encodeURIComponent(id)+"/read",{method:"PATCH",body:JSON.stringify({read:true})});}
  await refreshNotificationCount();
  if(open){setView(open.dataset.notificationRoute);return;}
  await loadNotifications(notificationUnreadOnly);
 }catch(error){alert(error.message);}
});


document.addEventListener("click",async event=>{
 const toggle=event.target.closest("[data-notification-preference]");
 if(!toggle)return;
 const type=toggle.dataset.notificationPreference;
 const enabled=toggle.getAttribute("aria-checked")!=="true";
 toggle.disabled=true;
 try{
  const data=await api("/api/notifications/preferences/"+encodeURIComponent(type),{method:"PUT",body:JSON.stringify({inAppEnabled:enabled})});
  const saved=data.preference;
  const actual=saved? saved.inAppEnabled===true:enabled;
  toggle.setAttribute("aria-checked",String(actual));toggle.textContent=actual?"On":"Off";
 }catch(error){alert(error.message);await loadNotificationPreferences();}
 finally{toggle.disabled=false;}
});

document.addEventListener("click",event=>{if(event.target.closest("#refreshActionCentre")){loadActionCentre();return;}const nav=event.target.closest("[data-action-view]");if(nav)setView(nav.dataset.actionView);});


document.addEventListener("click",event=>{
 const button=event.target.closest("#exportExecutiveReport");if(!button)return;
 if(!executiveReportExportData){alert("Load the report before exporting.");return;}
 const data=executiveReportExportData,rows=[["Organisation","ARFTECH LIMITED"],["Motto","Innovating Africa. Empowering the World."],["Report","Executive Operations Report"],["Report reference",data.reference],["Classification","INTERNAL - CONFIDENTIAL"],["Generated at",data.generatedAt],[],["Organisation metric","Value"],...Object.entries({activeProjects:data.organisation.activeProjects,projectsAtRisk:data.organisation.projectsAtRisk,openTasks:data.organisation.openTasks,overdueTasks:data.organisation.overdueTasks,openEnquiries:data.organisation.openEnquiries,pendingApprovals:data.organisation.pendingApprovals}),[],["Division","Active projects","Open tasks","Open enquiries"],...data.divisions.map(d=>[d.divisionName||d.name||d.divisionId,d.activeProjects,d.openTasks,d.openEnquiries])];
 const csv=rows.map(row=>row.map(value=>{const text=String(value??"");return '"'+text.replace(/"/g,'""')+'"';}).join(",")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));const anchor=document.createElement("a");anchor.href=url;anchor.download="arftech-executive-report.csv";document.body.append(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
});


document.addEventListener("click",event=>{const button=event.target.closest("#printExecutiveReport");if(!button)return;if(!executiveReportExportData){alert("Load the report before printing.");return;}window.print();});


// Nigeria-wide fulfilment location selectors (37 states / 774 LGAs).
let nigeriaLocationsCache = null;
async function enhanceFulfilmentLocationFields(root=document){
 const forms = root.querySelectorAll ? root.querySelectorAll("#deliveryRateForm,#collectionPointForm,#deliveryAgreementForm,#bulkDeliveryQuoteForm,#logisticsPartnerForm,[data-store-record-edit]") : [];
 if(!forms.length)return;
 if(!nigeriaLocationsCache){
  try{const response=await fetch("./nigeria-locations.json",{cache:"force-cache"});if(!response.ok)throw new Error("Location list unavailable");nigeriaLocationsCache=await response.json();}
  catch(error){console.warn("Nigeria location selectors unavailable",error);return;}
 }
 const states=nigeriaLocationsCache.states||[];
 const stateValue=name=>name==="Federal Capital Territory"?"FCT":name;

 const stateOptions=(current)=>'<option value="">Select state</option>'+states.map(s=>'<option value="'+esc(stateValue(s.name))+'" '+(nigeriaStateName(current)===s.name?"selected":"")+'>'+(s.name==="Federal Capital Territory"?"Federal Capital Territory (FCT)":esc(s.name))+'</option>').join("");
 for(const form of forms){
  for(const fieldName of ["state","dispatchState","destinationState"]){
   const field=form.querySelector('[name="'+fieldName+'"]');
   if(field && field.tagName!=="SELECT"){
    const select=document.createElement("select");select.name=fieldName;select.required=field.required;select.innerHTML=stateOptions(field.value);select.dataset.ngState="true";field.replaceWith(select);
   }
  }
  for(const [stateName,lgaName] of [["dispatchState","dispatchLga"],["destinationState","destinationLga"]]){
   const state=form.querySelector('[name="'+stateName+'"]');
   if(state && !form.querySelector('[name="'+lgaName+'"]')){
    const label=document.createElement("label");label.textContent=(stateName==="dispatchState"?"Dispatch":"Destination")+" local government area (optional)";
    const select=document.createElement("select");select.name=lgaName;select.innerHTML='<option value="">Any LGA / state-wide</option>';label.append(select);state.closest("label")?.insertAdjacentElement("afterend",label);
    const fill=()=>{const chosen=nigeriaStateName(state.value),items=statesForLga(chosen);select.innerHTML='<option value="">Any LGA / state-wide</option>'+items.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");};
    fill();select.value=stateName==="dispatchState"?(form.dataset.dispatchLga||""):(form.dataset.destinationLga||"");state.addEventListener("change",()=>{fill();});
   }
  }
  const stateField=form.querySelector('[name="state"]'), cityField=form.querySelector('[name="city"]');
  if(stateField && cityField && cityField.tagName!=="SELECT"){
   const select=document.createElement("select");select.name="city";select.required=cityField.required;select.dataset.ngLga="true";
   const selectedState=nigeriaStateName(stateField.value);
   const lg=states.find(s=>s.name===selectedState)?.lgas||[];
   select.innerHTML='<option value="">Select local government area</option>'+lg.map(v=>'<option value="'+esc(v)+'" '+(v.toLowerCase()===String(cityField.value||"").toLowerCase()?"selected":"")+'>'+esc(v)+'</option>').join("");
   cityField.replaceWith(select);
  }
  const areas=form.querySelector('[name="serviceAreas"]');
  if(areas && areas.tagName!=="SELECT"){
   const select=document.createElement("select");select.name="serviceAreas";select.multiple=true;select.required=true;select.size=7;select.dataset.ngStates="true";
   const existing=String(areas.value||"").split(",").map(v=>nigeriaStateName(v)).filter(Boolean);
   select.innerHTML=states.map(s=>'<option value="'+esc(stateValue(s.name))+'" '+(existing.includes(s.name)?"selected":"")+'>'+esc(s.name==="Federal Capital Territory"?"Federal Capital Territory (FCT)":s.name)+'</option>').join("");
   areas.replaceWith(select);
  }
  if(areas && areas.tagName==="SELECT" && !form.querySelector('[name="serviceLgas"]')){
   const label=document.createElement("label");label.textContent="Service LGAs (optional; choose after selecting service states)";
   const lgaSelect=document.createElement("select");lgaSelect.name="serviceLgas";lgaSelect.multiple=true;lgaSelect.size=8;label.append(lgaSelect);
   areas.closest("label")?.insertAdjacentElement("afterend",label);
   let saved=[];try{saved=JSON.parse(form.dataset.serviceLgas||"[]");}catch{}
   const refresh=()=>{const chosen=Array.from(areas.selectedOptions).map(o=>nigeriaStateName(o.value)).filter(Boolean);
    const valid=states.filter(s=>chosen.includes(s.name)).flatMap(s=>s.lgas.map(lga=>({value:s.name+"|"+lga,label:(s.name==="Federal Capital Territory"?"FCT":s.name)+" — "+lga})));
    lgaSelect.innerHTML=valid.map(x=>'<option value="'+esc(x.value)+'" '+(saved.includes(x.value)?"selected":"")+'>'+esc(x.label)+'</option>').join("");
    saved=Array.from(lgaSelect.selectedOptions).map(o=>o.value);
   };
   refresh();areas.addEventListener("change",refresh);
  }
  form.querySelectorAll('select[name="serviceLevel"]').forEach(sel=>{
   if(sel.dataset.levelHelp)return;sel.dataset.levelHelp="true";
   const help=document.createElement("small");help.className="panel-sub";help.dataset.serviceLevelHelp="true";
   help.textContent=sel.value==="free"?"Free: ₦0.00 only; requires approved entitlement or executive-approved zero-fee agreement.":sel.value==="fast"?"Fast: priority service; only use an approved partner and verified route.":"Normal: standard delivery; a configured route rate is required.";
   sel.insertAdjacentElement("afterend",help);
  });
 }

  for(const select of form.querySelectorAll('select[multiple][name="serviceAreas"],select[multiple][name="serviceLgas"]')){
   if(select.dataset.coverageSearchReady)continue;
   select.dataset.coverageSearchReady="true";
   select.size=6;
   select.setAttribute("aria-label",select.name==="serviceAreas"?"Choose states covered by this partner":"Choose specific local government areas covered by this partner");
   const tools=document.createElement("div");tools.className="coverage-picker-tools";
   const search=document.createElement("input");search.type="search";search.placeholder=select.name==="serviceAreas"?"Search all 37 states…":"Search selected states' LGAs…";search.setAttribute("aria-label","Search coverage options");
   const count=document.createElement("span");count.className="coverage-picker-count";
   const clear=document.createElement("button");clear.type="button";clear.className="small-button";clear.textContent="Clear selection";
   const updateCount=()=>{const selected=Array.from(select.selectedOptions).length;count.textContent=selected+" selected";};
   search.addEventListener("input",()=>{const q=search.value.trim().toLocaleLowerCase();Array.from(select.options).forEach(option=>{option.hidden=!!q&&!option.textContent.toLocaleLowerCase().includes(q);});});
   clear.addEventListener("click",()=>{Array.from(select.options).forEach(option=>option.selected=false);select.dispatchEvent(new Event("change",{bubbles:true}));updateCount();});
   select.addEventListener("change",updateCount);
   tools.append(search,count,clear);select.insertAdjacentElement("beforebegin",tools);updateCount();
  }
}
document.addEventListener("change",event=>{
 const field=event.target;
 if(field.matches('select[data-ng-state]')){
  const form=field.closest("form"),state=nigeriaStateName(field.value),lgas=statesForLga(state);
  const collectionLga=form?.querySelector('select[data-ng-lga]');
  if(collectionLga)collectionLga.innerHTML='<option value="">Select local government area</option>'+lgas.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");
  for(const [stateName,lgaName] of [["dispatchState","dispatchLga"],["destinationState","destinationLga"]]){
   if(field.name!==stateName)continue;
   const lga=form?.querySelector('select[name="'+lgaName+'"]');
   if(lga)lga.innerHTML='<option value="">Any LGA / state-wide</option>'+lgas.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");
  }
 }
 if(field.matches('select[name="serviceLevel"]')){
  const help=field.parentElement.querySelector('[data-service-level-help]');if(help)help.textContent=field.value==="free"?"Free: ₦0.00 only; requires approved entitlement or executive-approved zero-fee agreement.":field.value==="fast"?"Fast: priority service; only use an approved partner and verified route.":"Normal: standard delivery; a configured route rate is required.";
 }
});
function nigeriaStateName(value){const v=String(value||"").trim().toUpperCase();return v==="FCT"||v==="FCT ABUJA"||v==="FEDERAL CAPITAL TERRITORY"?"Federal Capital Territory":(nigeriaLocationsCache?.states||[]).find(s=>s.name.toUpperCase()===v)?.name||"";}
function statesForLga(name){return (nigeriaLocationsCache?.states||[]).find(s=>s.name===name)?.lgas||[];}

let customerAddressCursorStack = [];
let customerAddressCurrentCursor = null;
let customerAddressCurrentQuery = "";

function customerShippingAddressesView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">CUSTOMER OPERATIONS · READ ONLY</div><h2>Customer Saved Addresses</h2><p class="panel-sub">Current saved delivery details from the Store customer platform. Guest and registered records remain separate.</p></div><button class="primary-button" type="button" id="refreshCustomerAddresses">Refresh records</button></div>'+
 '<section class="panel customer-address-search"><form id="customerAddressSearchForm" class="admin-form"><label>Search name, email, phone or location<input name="q" maxlength="100" placeholder="Search customer or delivery location"></label><button class="primary-button" type="submit">Search addresses</button><span id="customerAddressStatus" class="form-feedback" role="status"></span></form></section>'+
 '<section class="panel directory-panel"><div class="directory-heading"><h3>Saved delivery addresses</h3><span id="customerAddressCount">Loading…</span></div><div id="customerAddressRecords" class="customer-address-records"><div class="empty-state">Loading authorised address records…</div></div><div class="customer-address-pagination"><button class="small-button" type="button" id="customerAddressPrevious" disabled>Previous</button><button class="small-button" type="button" id="customerAddressNext" disabled>Next</button><span id="customerAddressCheckedAt" class="panel-sub"></span></div></section>';
}

function renderCustomerShippingAddresses(data){
 const target=$("#customerAddressRecords");if(!target)return;
 const rows=Array.isArray(data.records)?data.records:[];
 $("#customerAddressCount").textContent=rows.length+" records on this page";
 $("#customerAddressCheckedAt").textContent="Checked "+new Date(data.checkedAt).toLocaleString();
 $("#customerAddressPrevious").disabled=customerAddressCursorStack.length===0;
 $("#customerAddressNext").disabled=!data.nextCursor;
 $("#customerAddressNext").dataset.cursor=data.nextCursor||"";
 target.innerHTML=rows.length?rows.map(row=>{
  const location=[row.street,row.city,row.lga,row.state,row.postcode].filter(Boolean).join(", ");
  const updated=row.updatedAt?new Date(row.updatedAt).toLocaleString():"—";
  return '<article class="customer-address-record"><div class="customer-address-record-head"><div><span class="crm-reference">'+(row.sourceType==="guest"?"GUEST CUSTOMER":"REGISTERED CUSTOMER")+'</span><h3>'+esc(row.recipientName||"Customer")+'</h3></div><span class="customer-address-updated">Updated '+esc(updated)+'</span></div><div class="customer-address-contact"><span>'+esc(row.email||"No verified email")+'</span><span>'+esc(row.phone||"No phone")+'</span></div><p class="customer-address-location">'+esc(location||"No saved address")+'</p>'+(row.deliveryNote?'<p class="customer-address-note"><b>Delivery instructions:</b> '+esc(row.deliveryNote)+'</p>':'')+(row.expiresAt?'<small>Guest address expires '+esc(new Date(row.expiresAt).toLocaleString())+'</small>':'')+'</article>';
 }).join(""):'<div class="empty-state">No current saved addresses match this search.</div>';
}

async function loadCustomerShippingAddresses(cursor){
 const target=$("#customerAddressRecords");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading current saved addresses…</div>';
 $("#customerAddressStatus").textContent="";
 try{
  const params=new URLSearchParams({limit:"50"});
  if(customerAddressCurrentQuery)params.set("q",customerAddressCurrentQuery);
  if(cursor)params.set("cursor",cursor);
  const data=await api("/api/admin/customer-shipping-addresses?"+params.toString());
  renderCustomerShippingAddresses(data);
  customerAddressCurrentCursor=cursor||null;
 }catch(error){
  target.innerHTML='<div class="empty-state">Customer address records are temporarily unavailable. Refresh to try again.</div>';
  $("#customerAddressCount").textContent="Unavailable";
  $("#customerAddressStatus").textContent="The secure address service could not be reached.";
  $("#customerAddressNext").disabled=true;
 }
}

document.addEventListener("submit",event=>{
 const form=event.target;
 if(form?.id!=="customerAddressSearchForm")return;
 event.preventDefault();
 customerAddressCurrentQuery=String(new FormData(form).get("q")||"").trim().slice(0,100);
 customerAddressCursorStack=[];
 customerAddressCurrentCursor=null;
 loadCustomerShippingAddresses(null);
});
document.addEventListener("click",event=>{
 const refresh=event.target.closest?.("#refreshCustomerAddresses");
 if(refresh){customerAddressCursorStack=[];customerAddressCurrentCursor=null;loadCustomerShippingAddresses(null);return;}
 const next=event.target.closest?.("#customerAddressNext");
 if(next&&!next.disabled){
  const cursor=next.dataset.cursor||null;
  if(cursor){customerAddressCursorStack.push(customerAddressCurrentCursor);loadCustomerShippingAddresses(cursor);}
  return;
 }
 const previous=event.target.closest?.("#customerAddressPrevious");
 if(previous&&!previous.disabled){const cursor=customerAddressCursorStack.pop()||null;loadCustomerShippingAddresses(cursor);}
});

const fulfilmentLocationObserver=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1){if(node.matches?.("#deliveryRateForm,#collectionPointForm,#deliveryAgreementForm,#bulkDeliveryQuoteForm,#logisticsPartnerForm,[data-store-record-edit]")||node.querySelector?.("#deliveryRateForm,#collectionPointForm,#deliveryAgreementForm,#bulkDeliveryQuoteForm,#logisticsPartnerForm,[data-store-record-edit]"))enhanceFulfilmentLocationFields(node.parentElement||document);}});
fulfilmentLocationObserver.observe(document.documentElement,{childList:true,subtree:true});
document.addEventListener("DOMContentLoaded",()=>enhanceFulfilmentLocationFields());

let promotionalPostCache=[];
let editingPromotionalPostId=null;
function promotionalPostsView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">HOMEPAGE + STORE</div><h2>Promotional Posts</h2><p class="panel-sub">Share an image or video and a short message. Choose where it should appear, then post.</p></div><button class="secondary-button" id="refreshPromotionalPosts" type="button">Refresh</button></div>'+
 '<section class="panel promo-admin-panel"><form id="promotionalPostForm" class="promo-admin-form">'+
 '<div class="promo-admin-form-heading"><h3 id="promoFormTitle">Create a promotion</h3><span class="status-tag">ADMIN ONLY</span></div>'+
 '<label>Media type<select name="mediaType"><option value="image">Image</option><option value="video">Video</option><option value="animation">Animation / GIF</option></select></label>'+
 '<label>Upload image or video<input name="mediaFile" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,video/quicktime"></label>'+
 '<small class="promo-upload-help">Uploaded media is securely stored in ARFTECH media storage for faster native playback. Videos: up to 200 MB; images: up to 15 MB.</small>'+
 '<details class="promo-legacy-link"><summary>Or use an existing Google Drive link</summary><label>Google Drive media link<input name="mediaUrl" type="url" maxlength="2048" placeholder="https://drive.google.com/file/d/.../view"></label><small>Drive videos may still load more slowly than uploaded videos.</small></details>'+
 '<small class="promo-upload-help">Set Google Drive access to Anyone with the link — Viewer. Videos start muted; customers can choose to unmute.</small>'+
 '<label>Motivational comment / promotional message<textarea name="body" maxlength="500" rows="3" required placeholder="Write a short motivational or promotional message…"></textarea></label>'+
 '<label>Destination link (optional)<input name="destinationUrl" type="url" maxlength="2048" placeholder="https://arftech.com.ng/store/product"></label><small class="promo-upload-help">When customers tap the promotional image or video, this link opens. Leave blank if the post should not link anywhere.</small>'+
 '<label>Post to<select name="destinationScope"><option value="homepage">Homepage promotion</option><option value="store">Store promotion</option></select></label>'+
 '<div class="promo-admin-preview-wrap"><b>Preview</b><div id="promotionalPostPreview" class="promo-admin-preview"><span>Paste a media link and write your message to preview.</span></div></div>'+
 '<div class="promo-admin-actions"><button class="primary-button" type="submit" id="savePromotionalPost">Post</button><button class="secondary-button" type="button" id="cancelPromotionalEdit" hidden>Cancel edit</button><span id="promotionalPostFeedback" role="status"></span></div></form></section>'+
 '<section class="panel"><div class="directory-heading"><div><h3>Post History</h3><p class="panel-sub">Every saved post appears here with its destination and publishing status.</p></div><span id="promotionalPostCount">0 posts</span></div><div id="promotionalPostList" class="promo-admin-list"><div class="empty-state">Loading post history…</div></div></section>';
}
function promoFormData(form){
 const v=Object.fromEntries(new FormData(form).entries()),message=String(v.body||"").trim();
 return {title:message.slice(0,160)||"ARFTECH Promotion",body:message,mediaType:v.mediaType,mediaUrl:String(v.mediaUrl||"").trim(),destinationScope:v.destinationScope,destinationUrl:String(v.destinationUrl||"").trim()||null,buttonLabel:null,imageAlt:message.slice(0,240),mediaFit:"cover",status:"published",displayOrder:0,startsAt:null,endsAt:null};
}
function promotionalDriveFileId(value){
 try{const url=new URL(String(value||""));if(!/(^|\.)drive\.google\.com$/i.test(url.hostname))return "";return url.pathname.match(/\/file\/d\/([^/]+)/)?.[1]||url.searchParams.get("id")||"";}catch{return "";}
}
function promotionalMediaSource(value,mediaType){
 try{const url=new URL(String(value||""));if(url.protocol!=="https:")return "";const id=promotionalDriveFileId(url.href);if(!id)return url.href;return mediaType==="video"?"https://drive.google.com/uc?export=download&id="+encodeURIComponent(id):"https://drive.google.com/thumbnail?id="+encodeURIComponent(id)+"&sz=w2000";}catch{return "";}
}
function renderPromotionalPreview(){
 const form=$("#promotionalPostForm"),host=$("#promotionalPostPreview");if(!form||!host)return;
 const v=promoFormData(form),file=form.elements.mediaFile?.files?.[0]||null;
 let source=promotionalMediaSource(v.mediaUrl,v.mediaType);
 if(host.dataset.previewObjectUrl){URL.revokeObjectURL(host.dataset.previewObjectUrl);delete host.dataset.previewObjectUrl;}
 if(file){source=URL.createObjectURL(file);host.dataset.previewObjectUrl=source;}
 host.innerHTML="";
 const media=document.createElement("div");media.className="promo-admin-preview-media";
 if((v.mediaType==="image"||v.mediaType==="animation")&&source){const img=document.createElement("img");img.src=source;img.alt=v.imageAlt;img.loading="lazy";img.decoding="async";img.style.objectFit="contain";media.append(img);}
 else if(v.mediaType==="video"&&source){const driveId=file?"":promotionalDriveFileId(v.mediaUrl);if(driveId){const frame=document.createElement("iframe");frame.src="https://drive.google.com/file/d/"+encodeURIComponent(driveId)+"/preview";frame.title=v.title||"ARFTECH promotional video preview";frame.allow="fullscreen; picture-in-picture";frame.allowFullscreen=true;frame.loading="lazy";media.append(frame);}else{const video=document.createElement("video");video.src=source;video.controls=true;video.preload="metadata";video.playsInline=true;video.muted=true;video.defaultMuted=true;video.setAttribute("muted","");video.setAttribute("aria-label",v.title||"ARFTECH promotional video preview");media.append(video);}}
 else{media.classList.add("text-only");media.textContent="Paste a Google Drive media link to preview.";}
 const copy=document.createElement("div");copy.className="promo-admin-preview-copy";
 const body=document.createElement("p");body.textContent=v.body||"Your short message will appear here.";copy.append(body);
 host.append(media,copy);
}
async function uploadPromotionalMedia(file){
 const mime=String(file?.type||"").toLowerCase();
 const isVideo=mime.startsWith("video/");
 const maxBytes=isVideo?200*1024*1024:15*1024*1024;
 if(!file||!mime)throw new Error("Choose a supported media file first.");
 if(file.size<=0||file.size>maxBytes)throw new Error(isVideo?"Video must be no larger than 200 MB.":"Image must be no larger than 15 MB.");
 const token=csrfToken();if(!token)throw new Error("Secure session token missing. Sign in again.");
 const response=await fetch("/api/admin/promotional-posts/media",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json","Content-Type":"application/octet-stream","X-Media-Content-Type":mime,"X-CSRF-Token":token},body:file});
 const data=await response.json().catch(()=>({}));
 if(!response.ok||typeof data.mediaUrl!=="string")throw new Error(data.message||data.error||"Media upload failed. Please try again.");
 return data;
}
async function loadPromotionalPosts(){
 const host=$("#promotionalPostList");if(!host)return;host.innerHTML='<div class="empty-state">Loading post history…</div>';
 try{
  const data=await api("/api/admin/promotional-posts");promotionalPostCache=Array.isArray(data.posts)?data.posts:[];
  $("#promotionalPostCount").textContent=promotionalPostCache.length+" posts";
  host.innerHTML=promotionalPostCache.length?promotionalPostCache.map(p=>'<article class="promo-admin-row"><div><b>'+esc(p.title||p.body||"ARFTECH Promotion")+'</b><small>'+esc(p.destinationScope==="store"?"Store promotion":"Homepage promotion")+' · '+esc(p.status)+'</small><small>'+esc(p.mediaType)+' · '+esc(p.createdAt?new Date(p.createdAt).toLocaleString():"Saved")+'</small></div><div class="promo-admin-row-actions"><button type="button" class="small-button" data-promo-edit="'+esc(p.id)+'">Edit</button><button type="button" class="small-button" data-promo-status="'+esc(p.id)+'" data-next-status="'+(p.status==="published"?"paused":"published")+'">'+(p.status==="published"?"Pause":"Publish")+'</button><button type="button" class="small-button" data-promo-delete="'+esc(p.id)+'">Delete</button></div></article>').join(""):'<div class="empty-state">No posts yet. Create your first promotion above.</div>';
 }catch(error){host.innerHTML='<div class="empty-state">Could not load post history: '+esc(error.message)+'</div>';}
}
function resetPromotionalForm(){
 const form=$("#promotionalPostForm");if(!form)return;form.reset();editingPromotionalPostId=null;$("#promoFormTitle").textContent="Create a promotion";$("#savePromotionalPost").textContent="Post";$("#cancelPromotionalEdit").hidden=true;$("#promotionalPostFeedback").textContent="";renderPromotionalPreview();
}
document.addEventListener("input",event=>{if(event.target.closest("#promotionalPostForm"))renderPromotionalPreview();});
document.addEventListener("change",event=>{if(event.target.closest("#promotionalPostForm"))renderPromotionalPreview();});
document.addEventListener("submit",async event=>{
 const form=event.target;if(!form.matches("#promotionalPostForm"))return;event.preventDefault();
 const feedback=$("#promotionalPostFeedback"),button=$("#savePromotionalPost");button.disabled=true;feedback.textContent="Posting…";
 try{
  const payload=promoFormData(form);
  const mediaFile=form.elements.mediaFile?.files?.[0]||null;
  if(mediaFile){
   feedback.textContent="Uploading media securely…";
   const uploaded=await uploadPromotionalMedia(mediaFile);
   payload.mediaUrl=uploaded.mediaUrl;
   payload.mediaType=uploaded.mediaType.startsWith("video/")?"video":(uploaded.mediaType==="image/gif"?"animation":"image");
  }else if(!payload.mediaUrl){
   throw new Error("Upload a media file or provide an existing Google Drive link.");
  }
  const data=await api(editingPromotionalPostId?"/api/admin/promotional-posts/"+encodeURIComponent(editingPromotionalPostId):"/api/admin/promotional-posts",{method:editingPromotionalPostId?"PATCH":"POST",body:JSON.stringify(payload)});
  if(!data?.post?.id)throw new Error("The post was not confirmed as saved. Refresh Post History before trying again.");
  feedback.textContent="Posted successfully.";
  resetPromotionalForm();
  await loadPromotionalPosts();
 }catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}
});
document.addEventListener("click",async event=>{
 if(event.target.closest("#refreshPromotionalPosts")){void loadPromotionalPosts();return;}
 if(event.target.closest("#cancelPromotionalEdit")){resetPromotionalForm();return;}
 const edit=event.target.closest("[data-promo-edit]");
 if(edit){const p=promotionalPostCache.find(x=>x.id===edit.dataset.promoEdit);if(!p)return;const f=$("#promotionalPostForm");editingPromotionalPostId=p.id;f.elements.body.value=p.body||"";f.elements.mediaType.value=p.mediaType||"image";f.elements.mediaUrl.value=p.mediaUrl||"";f.elements.destinationUrl.value=p.destinationUrl||"";f.elements.destinationScope.value=p.destinationScope||"homepage";$("#promoFormTitle").textContent="Edit promotion";$("#savePromotionalPost").textContent="Save changes";$("#cancelPromotionalEdit").hidden=false;renderPromotionalPreview();f.scrollIntoView({behavior:"smooth",block:"start"});return;}
 const status=event.target.closest("[data-promo-status]");
 if(status){status.disabled=true;try{const p=promotionalPostCache.find(x=>x.id===status.dataset.promoStatus);if(p){await api("/api/admin/promotional-posts/"+encodeURIComponent(p.id),{method:"PATCH",body:JSON.stringify({...p,status:status.dataset.nextStatus})});await loadPromotionalPosts();}}catch(error){alert(error.message);}finally{status.disabled=false;}return;}
 const del=event.target.closest("[data-promo-delete]");
 if(del){const p=promotionalPostCache.find(x=>x.id===del.dataset.promoDelete);if(!p||!confirm("Delete this promotional post?"))return;del.disabled=true;try{await api("/api/admin/promotional-posts/"+encodeURIComponent(p.id),{method:"DELETE"});await loadPromotionalPosts();}catch(error){alert(error.message);}finally{del.disabled=false;}}
});
