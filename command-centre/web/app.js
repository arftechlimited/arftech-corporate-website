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
 divisions:["Division workspaces","Eight operating divisions aligned to ARFTECH's approved business architecture."],
 projects:["Projects","Project portfolio, ownership, milestones and delivery health."],
 tasks:["Tasks","Work allocation, priorities, blockers and completion tracking."],
 crm:["CRM & enquiries","Enquiry pipeline, prospective clients and relationship follow-up."],
 partnerships:["Partnerships","Partner directory, opportunities and proposal management."],
 contracts:["Contracts & delivery","Contract obligations, renewal windows and delivery milestones."],
 finance:["Finance & procurement","Budgets, suppliers, requisitions, expenses and financial controls."],
 people:["People & HR","Staff records, leave, attendance and internal communications."],
 approvals:["Approvals","Controlled review and decision workflows."],
 reports:["Reports","Management reporting and operational performance."]
};
const $=s=>document.querySelector(s);
function setView(key){
 const [title,description]=pages[key]||pages.overview;
 $("#pageTitle").textContent=title;$("#pageDescription").textContent=description;$("#crumbCurrent").textContent=title;
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===key));
 const view=$("#viewContent");
 if(key==="overview") view.innerHTML=overview();
 else if(key==="divisions") view.innerHTML=divisionView();
 else view.innerHTML=moduleView(key);
 $("#sidebar").classList.remove("open");
}
function overview(){return `
 <div class="section-head"><h2>Organisation snapshot</h2><span>LIVE DATA · LOCKED UNTIL SETUP</span></div>
 <div class="metric-grid">
 ${[["Active projects","—","Awaiting database"],["Projects at risk","—","Awaiting database"],["Open tasks","—","Awaiting database"],["Pending approvals","—","Awaiting database"]].map(x=>`<article class="metric-card"><div class="metric-label">${x[0]}</div><div class="metric-value placeholder">${x[1]}</div><div class="metric-note">${x[2]}</div></article>`).join("")}
 </div>
 <div class="section-head"><h2>Operational intelligence</h2><span>NO DEMO FIGURES</span></div>
 <div class="overview-grid"><section class="panel"><h3>Delivery overview</h3><p class="panel-sub">Projects and tasks across authorised divisions</p><div class="empty-state">Live delivery metrics will appear here after secure sign-in and database activation.<br>No sample figures are being presented as real company data.</div></section>
 <section class="panel"><h3>Executive actions</h3><p class="panel-sub">Items requiring leadership attention</p><div class="empty-state">No live approval or risk feed is connected yet.</div></section></div>
 <div class="section-head"><h2>Eight operating divisions</h2><span>APPROVED BUSINESS STRUCTURE</span></div><div class="division-grid">${divisionCards()}</div>`;}
function divisionCards(){return divisions.map(d=>`<article class="division-card"><div class="division-number">${d[0]}</div><div><h3>${d[1]}</h3><p>${d[2]}</p></div></article>`).join("");}
function divisionView(){return `<div class="section-head"><h2>Division directory</h2><span>8 DIVISIONS</span></div><div class="division-grid">${divisionCards()}</div><div class="note">Division data visibility will be filtered by the signed-in user's assigned permissions. Executive access and division-level access are enforced by the API, not by this interface.</div>`;}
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
function moduleView(key){const [heading,desc]=moduleInfo[key]||["Workspace","Operational workspace"];
 return `<section class="panel"><h3>${heading}</h3><p class="panel-sub">${desc}</p><div class="empty-state">This workspace is scaffolded in the Command Centre interface.<br>Live records are not available until the API identity provider and PostgreSQL repositories are configured.</div></section><div class="note"><b>Access model:</b> Data access must be authorised by the API using organisation membership, role and division scope. This screen does not grant permissions or create records.</div>`;}
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.view)));
$("#menuToggle").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#todayLabel").textContent=new Intl.DateTimeFormat("en-NG",{weekday:"short",day:"numeric",month:"short",year:"numeric"}).format(new Date());
setView("overview");
(async()=>{try{const response=await fetch("/healthz",{headers:{accept:"application/json"},cache:"no-store"});if(response.ok){$("#connectionTitle").textContent="API health endpoint reachable";$("#connectionText").textContent="The API process responds to health checks. Authentication and live business data remain separately gated.";$("#connectionStatus").textContent="API ONLINE";$("#connectionStatus").style.color="#a5d6a7";$(".connection-dot").style.background="#8fc99a";}}catch{/* Keep the truthful offline state; this static workspace may be hosted separately. */}})();