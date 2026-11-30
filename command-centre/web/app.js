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
 reports:["Reports","Management reporting and operational performance."],
 security:["Security audit centre","Review organisation-scoped administrative and security activity."],
 readiness:["Production readiness","Leadership view of identity, database and communications activation requirements."]
};
const $=s=>document.querySelector(s);
let executiveOverviewData = null;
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
 const [title,description]=pages[key]||pages.overview;
 $("#pageTitle").textContent=title;$("#pageDescription").textContent=description;$("#crumbCurrent").textContent=title;
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===key));
 const view=$("#viewContent");
 if(key==="overview"){ view.innerHTML=overview(); if(executiveOverviewData) renderExecutiveOverview(executiveOverviewData); }
 else if(key==="divisions") view.innerHTML=divisionView();
 else if(key==="administration") { view.innerHTML=administrationView(); loadUsers(); loadInvitations(); }
 else if(key==="security") { view.innerHTML=auditView(); loadAudit(); }
 else if(key==="readiness") { view.innerHTML=readinessView(); loadProductionReadiness(); }
 else if(key==="approvals") { view.innerHTML=approvalGovernanceView(); loadApprovalPolicies(); }
 else if(key==="projects"){ view.innerHTML=projectsView(); loadProjectsWorkspace(); }\n else if(key==="tasks"){ view.innerHTML=tasksView(); loadTasksWorkspace(); }\n else view.innerHTML=moduleView(key);
 $("#sidebar").classList.remove("open");
}
function overview(){return `
 <div class="section-head"><h2>Organisation snapshot</h2><span>LIVE DATABASE METRICS</span></div>
 <div class="metric-grid">
 ${[["Active projects","activeProjects"],["Projects at risk","projectsAtRisk"],["Open tasks","openTasks"],["Pending approvals","pendingApprovals"]].map(x=>`<article class="metric-card"><div class="metric-label">${x[0]}</div><div class="metric-value placeholder" data-overview-value="${x[1]}">—</div><div class="metric-note" data-overview-note="${x[1]}">Waiting for secure data…</div></article>`).join("")}
 </div>
 <div class="section-head"><h2>Operational intelligence</h2><span>LIVE · ORGANISATION SCOPED</span></div>
 <div class="overview-grid"><section class="panel"><h3>Delivery overview</h3><p class="panel-sub">Projects and tasks across authorised divisions</p><div class="empty-state" id="deliveryOverview">Live delivery metrics will load after secure sign-in.</div></section>
 <section class="panel"><h3>Executive actions</h3><p class="panel-sub">Items requiring leadership attention</p><div class="empty-state" id="executiveActions">Checking pending approvals…</div></section></div>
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
 return \`<section class="panel"><h3>\${heading}</h3><p class="panel-sub">\${desc}</p><div class="empty-state">This workspace is scaffolded in the Command Centre interface.<br>Live records are not available until the relevant API repository is connected.</div></section><div class="note"><b>Access model:</b> Data access is authorised by the API using organisation membership, role and division scope. This screen does not grant permissions or create records.</div>\`;}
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
async function loadWorkspaceDivisions(){const data=await api("/api/divisions");workspaceDivisions=Array.isArray(data.divisions)?data.divisions:[];document.querySelectorAll('#createProjectForm select[name="divisionId"],#createTaskForm select[name="divisionId"]').forEach(select=>{const current=select.value;select.innerHTML=divisionOptions(current);});}
async function loadProjectsWorkspace(){const target=$("#projectDirectory");if(!target)return;target.innerHTML='<div class="empty-state">Loading project records…</div>';try{await loadWorkspaceDivisions();const data=await api("/api/projects");workspaceProjects=Array.isArray(data.projects)?data.projects:[];$("#projectCount").textContent=workspaceProjects.length+" records";if(!workspaceProjects.length){target.innerHTML='<div class="empty-state">No projects have been recorded for your authorised scope. Create the first project when ready.</div>';return;}target.innerHTML='<table class="user-table work-table"><thead><tr><th>Reference</th><th>Project</th><th>Division</th><th>Status</th><th>Start</th><th>Target</th><th>Owner</th></tr></thead><tbody>'+workspaceProjects.map(p=>'<tr><td><code>'+esc(p.referenceCode)+'</code></td><td><b>'+esc(p.title)+'</b></td><td>'+esc(divisionLabel(p.divisionId))+'</td><td><span class="work-status '+esc(p.status)+'">'+esc(p.status.replaceAll("_"," ").toUpperCase())+'</span></td><td>'+esc(p.startDate||"—")+'</td><td>'+esc(p.targetDate||"—")+'</td><td>'+esc(p.ownerUserId?"Assigned":"Unassigned")+'</td></tr>').join("")+'</tbody></table>';}catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'. Confirm your secure session and try again.</div>';$("#projectCount").textContent="Unavailable";}}
async function loadTasksWorkspace(){const target=$("#taskDirectory");if(!target)return;target.innerHTML='<div class="empty-state">Loading task records…</div>';try{await loadWorkspaceDivisions();const [taskData,projectData]=await Promise.all([api("/api/tasks"),api("/api/projects")]);workspaceTasks=Array.isArray(taskData.tasks)?taskData.tasks:[];workspaceProjects=Array.isArray(projectData.projects)?projectData.projects:[];refreshTaskProjectOptions();renderTaskDirectory();}catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'. Confirm your secure session and try again.</div>';$("#taskCount").textContent="Unavailable";}}
function refreshTaskProjectOptions(){const form=$("#createTaskForm");if(!form)return;const select=form.elements.projectId,division=form.elements.divisionId.value,current=select.value;select.innerHTML='<option value="">No project link</option>'+workspaceProjects.filter(p=>p.divisionId===division&&p.status!=="cancelled").map(p=>'<option value="'+esc(p.id)+'"'+(p.id===current?' selected':'')+'>'+esc(p.referenceCode+" · "+p.title)+'</option>').join("");}
function renderTaskDirectory(){const target=$("#taskDirectory");if(!target)return;const status=$("#taskStatusFilter")?.value||"";const items=workspaceTasks.filter(t=>!status||t.status===status);$("#taskCount").textContent=items.length+" of "+workspaceTasks.length+" records";if(!items.length){target.innerHTML='<div class="empty-state">'+(workspaceTasks.length?"No tasks match this status filter.":"No tasks have been recorded for your authorised scope.")+'</div>';return;}target.innerHTML='<table class="user-table work-table"><thead><tr><th>Task</th><th>Division / project</th><th>Priority</th><th>Due</th><th>Status</th><th>Update</th></tr></thead><tbody>'+items.map(t=>'<tr><td><b>'+esc(t.title)+'</b><small>'+esc(t.description||"No description")+'</small></td><td>'+esc(divisionLabel(t.divisionId))+'<small>'+esc(projectLabel(t.projectId))+'</small></td><td><span class="work-priority '+esc(t.priority)+'">'+esc(t.priority.toUpperCase())+'</span></td><td>'+esc(t.dueAt?new Date(t.dueAt).toLocaleString():"—")+'</td><td><span class="work-status '+esc(t.status)+'">'+esc(t.status.replaceAll("_"," ").toUpperCase())+'</span></td><td><div class="task-update"><select aria-label="New task status" data-task-status="'+esc(t.id)+'">'+["todo","in_progress","blocked","done","cancelled"].map(v=>'<option value="'+v+'"'+(v===t.status?' selected':'')+'>'+v.replaceAll("_"," ")+'</option>').join("")+'</select><button class="small-button task-save" data-task-id="'+esc(t.id)+'">Save</button></div></td></tr>').join("")+'</tbody></table>';}
document.addEventListener("submit",async event=>{const form=event.target;if(form.id==="createProjectForm"){event.preventDefault();const v=Object.fromEntries(new FormData(form));const feedback=$("#projectFeedback");feedback.textContent="Saving project…";const payload={referenceCode:v.referenceCode.trim(),divisionId:v.divisionId,title:v.title.trim(),status:v.status,startDate:v.startDate||null,targetDate:v.targetDate||null};try{await api("/api/projects",{method:"POST",body:JSON.stringify(payload)});feedback.textContent="Project created and audit event recorded.";form.reset();await loadProjectsWorkspace();if(currentUser?.roles?.some(r=>["super_admin","executive"].includes(r)))await loadExecutiveOverview();}catch(error){feedback.textContent=error.message;}}if(form.id==="createTaskForm"){event.preventDefault();const v=Object.fromEntries(new FormData(form));const feedback=$("#taskFeedback");feedback.textContent="Saving task…";const payload={divisionId:v.divisionId,projectId:v.projectId||null,title:v.title.trim(),description:v.description.trim()||null,priority:v.priority,dueAt:v.dueAt?new Date(v.dueAt).toISOString():null};try{await api("/api/tasks",{method:"POST",body:JSON.stringify(payload)});feedback.textContent="Task created and audit event recorded.";form.reset();refreshTaskProjectOptions();await loadTasksWorkspace();if(currentUser?.roles?.some(r=>["super_admin","executive"].includes(r)))await loadExecutiveOverview();}catch(error){feedback.textContent=error.message;}}});
document.addEventListener("change",event=>{if(event.target.matches('#createTaskForm select[name="divisionId"]'))refreshTaskProjectOptions();if(event.target.id==="taskStatusFilter")renderTaskDirectory();});
document.addEventListener("click",async event=>{const button=event.target.closest("button");if(!button)return;if(button.id==="refreshProjects"){loadProjectsWorkspace();return;}if(button.id==="refreshTasks"){loadTasksWorkspace();return;}if(button.classList.contains("task-save")){const id=button.dataset.taskId,select=document.querySelector('[data-task-status="'+CSS.escape(id)+'"]');if(!select)return;button.disabled=true;try{await api("/api/tasks/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status:select.value})});await loadTasksWorkspace();if(currentUser?.roles?.some(r=>["super_admin","executive"].includes(r)))await loadExecutiveOverview();}catch(error){alert(error.message);}finally{button.disabled=false;}}});
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.view)));
$("#menuToggle").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#todayLabel").textContent=new Intl.DateTimeFormat("en-NG",{weekday:"short",day:"numeric",month:"short",year:"numeric"}).format(new Date());
setView("overview");
(async()=>{try{const response=await fetch("/healthz",{headers:{accept:"application/json"},cache:"no-store"});if(response.ok){$("#connectionTitle").textContent="API health endpoint reachable";$("#connectionText").textContent="The API process responds to health checks. Authentication and live business data remain separately gated.";$("#connectionStatus").textContent="API ONLINE";$("#connectionStatus").style.color="#a5d6a7";$(".connection-dot").style.background="#8fc99a";}}catch{/* Keep the truthful offline state; this static workspace may be hosted separately. */}})();

// Authenticated administration client. The API is expected behind this same trusted origin.
let currentUser = null;
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
function csrfToken(){const c=document.cookie.split(";").map(x=>x.trim()).find(x=>x.startsWith("__Host-arftech_csrf="));return c?decodeURIComponent(c.slice(c.indexOf("=")+1)):"";}
async function api(path,options={}){
 const headers=new Headers(options.headers||{});headers.set("Accept","application/json");
 if(options.body)headers.set("Content-Type","application/json");
 if(!["GET","HEAD","OPTIONS"].includes((options.method||"GET").toUpperCase())){
  const token=csrfToken();if(!token)throw new Error("Secure session token missing. Sign in again.");headers.set("X-CSRF-Token",token);
 }
 const response=await fetch(path,{...options,headers,credentials:"same-origin",cache:"no-store"});
 if(response.status===204)return null;
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"Request failed ("+response.status+")");
 return data;
}
function setAuthenticated(user){
 currentUser=user;$("#signInLink").hidden=!!user;$("#signOutButton").hidden=!user;
 $("#userAvatar").textContent=user?String(user.subject||"A").slice(0,1).toUpperCase():"—";
 document.querySelectorAll(".admin-only").forEach(el=>el.hidden=!(user&&user.roles.includes("super_admin")));
 document.querySelectorAll(".audit-only").forEach(el=>el.hidden=!(user&&(user.roles.includes("super_admin")||user.roles.includes("executive"))));
 document.querySelectorAll(".readiness-only").forEach(el=>el.hidden=!(user&&(user.roles.includes("super_admin")||user.roles.includes("executive"))));
}
async function refreshIdentity(){
 try{
  const data=await api("/api/me");setAuthenticated(data);
  $("#connectionTitle").textContent="Secure session active";
  $("#connectionText").textContent="Signed in. Access is determined by current organisation membership and server-side roles.";
  $("#connectionStatus").textContent="AUTHENTICATED";$("#connectionStatus").style.color="#a5d6a7";$(".connection-dot").style.background="#8fc99a";
  if(data.roles.includes("super_admin")||data.roles.includes("executive")) await loadExecutiveOverview();
 }catch(error){
  setAuthenticated(null);
  executiveOverviewData = null;
  if(error.message==="identity_provider_not_configured"||error.message.includes("Failed to fetch")){
   $("#connectionTitle").textContent="Secure sign-in is not connected";
   $("#connectionText").textContent="The interface needs the Command Centre API and identity provider behind the same trusted origin before live records can be accessed.";
  }else{$("#connectionTitle").textContent="Sign-in required";$("#connectionText").textContent="Sign in through the configured identity provider to access authorised workspaces.";}
 }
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
 }catch(error){
  executiveOverviewData=null;
  const delivery=$("#deliveryOverview");
  if(delivery)delivery.textContent="Live metrics could not be loaded ("+error.message+").";
  const actions=$("#executiveActions");
  if(actions)actions.textContent="Executive metrics are temporarily unavailable. Refresh after checking your secure session.";
  document.querySelectorAll("[data-overview-note]").forEach(el=>el.textContent="Live data unavailable");
 }
}
function administrationView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">ACCESS GOVERNANCE</div><h2>People & permissions</h2><p class="panel-sub">Provision authorised identities, manage roles and suspend access.</p></div><button class="primary-button" id="refreshUsers">Refresh directory</button></div>'+
 '<section class="panel admin-create"><h3>Provision an existing identity</h3><p class="panel-sub">Use the exact OIDC subject from the selected identity provider. This does not create an identity-provider account.</p>'+
 '<form id="createUserForm" class="admin-form"><label>Identity subject<input name="identitySubject" required maxlength="255" placeholder="Exact provider subject (sub)"></label>'+
 '<label>Full name<input name="displayName" required maxlength="160" placeholder="User display name"></label><label>Work email<input name="email" type="email" required maxlength="320" placeholder="name@company.com"></label>'+
 '<label>Initial role<select name="role"><option value="staff">Staff</option><option value="executive">Executive</option><option value="division_lead">Division lead</option><option value="project_manager">Project manager</option><option value="finance">Finance</option><option value="client_partner">Client / partner</option><option value="super_admin">Super administrator</option></select></label>'+
 '<label>Division ID <span class="muted">(required for division lead)</span><input name="divisionId" maxlength="120" placeholder="Existing active division ID"></label><button class="primary-button" type="submit">Provision user</button><p class="form-feedback" id="createUserFeedback" role="status"></p></form></section>'+
 '<section class="panel admin-create"><h3>Invite a team member</h3><p class="panel-sub">Create a time-limited onboarding record. No email is sent automatically. Verify the existing identity-provider account before activation.</p><form id="inviteUserForm" class="admin-form"><label>Work email<input name="email" type="email" required maxlength="320"></label><label>Initial role<select name="role"><option value="staff">Staff</option><option value="executive">Executive</option><option value="division_lead">Division lead</option><option value="project_manager">Project manager</option><option value="finance">Finance</option><option value="client_partner">Client / partner</option></select></label><label>Division ID (required for division lead)<input name="divisionId" maxlength="120"></label><label>Validity<select name="expiresInHours"><option value="24">24 hours</option><option value="72" selected>3 days</option><option value="168">7 days</option></select></label><button class="primary-button" type="submit">Create invitation</button><p class="form-feedback" id="inviteUserFeedback" role="status"></p></form></section><section class="panel directory-panel"><div class="directory-heading"><h3>Onboarding invitations</h3><span id="invitationCount">Loading...</span></div><div id="invitationDirectory" class="directory-wrap"></div></section><section class="panel directory-panel"><div class="directory-heading"><h3>Organisation user directory</h3><span id="userCount">Loading…</span></div><div id="userDirectory" class="directory-wrap"><div class="empty-state">Loading authorised user records…</div></div></section>'+
 '<div class="note"><b>Security:</b> Only verified, pre-existing identity-provider accounts should be provisioned. Role changes are audited. Never assign super-admin without independent approval.</div>';
}
async function loadInvitations(){
 const target=$("#invitationDirectory");if(!target)return;
 try{
  const data=await api("/api/admin/invitations"),items=Array.isArray(data.invitations)?data.invitations:[];
  $("#invitationCount").textContent=items.length+" records";target.textContent="";
  if(!items.length){target.textContent="No invitations have been issued.";return;}
  const table=document.createElement("table");table.className="user-table";
  const head=document.createElement("thead");head.innerHTML="<tr><th>Recipient</th><th>Roles</th><th>Expires</th><th>Status</th><th>Email</th><th>Action</th></tr>";table.appendChild(head);
  const body=document.createElement("tbody");
  items.forEach(item=>{
   const tr=document.createElement("tr");tr.dataset.invitationId=item.id;
   [item.email,roleLabel(item.roles),new Date(item.expires_at).toLocaleString(),item.status.toUpperCase(),(item.email_delivery_status||"not_configured").replaceAll("_"," ").toUpperCase()].forEach(value=>{const td=document.createElement("td");td.textContent=value;tr.appendChild(td);});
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
   users.map(u=>'<tr data-user-id="'+esc(u.id)+'"><td><b>'+esc(u.display_name)+'</b><small>'+esc(u.email)+'</small></td><td><code>'+esc(u.identity_subject)+'</code></td><td>'+esc(roleLabel(u.roles))+'</td>'+
   '<td><span class="membership-pill '+(u.membership_status==="active"&&u.is_active?"active":"suspended")+'">'+(u.membership_status==="active"&&u.is_active?"ACTIVE":"SUSPENDED")+'</span></td>'+
   '<td><div class="user-actions"><select class="role-choice" aria-label="New role"><option value="staff">Staff</option><option value="executive">Executive</option><option value="division_lead">Division lead</option><option value="project_manager">Project manager</option><option value="finance">Finance</option><option value="client_partner">Client / partner</option><option value="super_admin">Super administrator</option></select><input class="division-choice" aria-label="Division ID" placeholder="Division ID"><button class="small-button role-save">Update role</button><button class="small-button session-list">Sessions</button><button class="small-button status-toggle" data-active="'+(u.membership_status==="active"&&u.is_active?"false":"true")+'">'+(u.membership_status==="active"&&u.is_active?"Suspend":"Activate")+'</button></div></td></tr>').join("")+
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
   const cell=document.createElement("td");cell.colSpan=5;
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
  if(role==="division_lead"&&!divisionId){alert("Enter the active division ID for a division lead.");return;}
  if(!confirm("Replace this user's current role assignments with the selected role?"))return;
  try{await api("/api/admin/users/"+encodeURIComponent(id)+"/roles",{method:"PUT",body:JSON.stringify({roles:[{role,...(divisionId?{divisionId}:{})}]})});await loadUsers();}catch(error){alert(error.message);}
 }
});
refreshIdentity();



function approvalGovernanceView(){
 if(!currentUser||!currentUser.roles.includes("super_admin")) return '<section class="panel"><h3>Approval authority register</h3><div class="empty-state">Only a super administrator can view or change approval authority policies.</div></section>';
 return '<div class="admin-toolbar"><div><div class="eyebrow">GOVERNANCE CONTROLS</div><h2>Approval authority register</h2><p class="panel-sub">Configure permitted approver roles, sequential stages and optional currency-specific financial ceilings.</p></div><button class="primary-button" id="refreshApprovalPolicies">Refresh policies</button></div>'+
 '<section class="panel admin-create"><h3>Create or update a category policy</h3><form id="approvalPolicyForm" class="admin-form">'+
 '<label>Approval category<input name="approvalType" required maxlength="80" placeholder="e.g. purchase"></label>'+
 '<label>Escalation window (hours)<input name="escalationHours" type="number" min="1" max="720" value="24" required></label><label>Sequential stages (one per line; comma-separated roles)<textarea name="stages" rows="3" placeholder="finance\nexecutive"></textarea><small>Leave blank to use the category default single-stage authority.</small></label>'+
 '<fieldset><legend>Authorised approver roles</legend><label><input type="checkbox" name="approverRoles" value="super_admin" checked> Super administrator</label><label><input type="checkbox" name="approverRoles" value="executive" checked> Executive</label><label><input type="checkbox" name="approverRoles" value="finance"> Finance</label><label><input type="checkbox" name="approverRoles" value="division_lead"> Division lead</label></fieldset>'+
 '<fieldset><legend>Tiered financial authority</legend><label>Currency<input name="limitCurrency" maxlength="3" value="NGN" pattern="[A-Z]{3}" required></label><label>Authority bands (one per line: ceiling:role,role)<textarea name="financialTiers" rows="4" placeholder="100000.00:finance&#10;1000000.00:finance,executive&#10;5000000.00:executive,super_admin"></textarea><small>Enter ceilings in strictly increasing order. Each request uses the first ceiling at or above its amount; amounts above the final ceiling are blocked. Every tier role must also be included in the authorised approver roles above.</small></label></fieldset>'+
 '<label><input type="checkbox" name="active" checked> Policy active</label><button class="primary-button" type="submit">Save authority policy</button><p class="form-feedback" id="approvalPolicyFeedback" role="status"></p></form></section>'+
 '<section class="panel directory-panel"><div class="directory-heading"><h3>Configured approval categories</h3><span id="approvalPolicyCount">Loading…</span></div><div id="approvalPolicies" class="directory-wrap"><div class="empty-state">Loading policies…</div></div></section>'+
 '<div class="note"><b>Control boundary:</b> A configured policy is enforced by the API when a decision is made. The escalation window is stored for future escalation automation; automatic escalation reminders are not enabled in this release. Financial ceilings apply to requests submitted with an amount and matching currency.</div>';
}
async function loadApprovalPolicies(){
 const target=$("#approvalPolicies");if(!target)return;
 try{
  const data=await api("/api/approvals/policies");const policies=Array.isArray(data.policies)?data.policies:[];
  $("#approvalPolicyCount").textContent=policies.length+" policies";
  if(!policies.length){target.innerHTML='<div class="empty-state">No category policies configured. Existing baseline approver rules remain in effect.</div>';return;}
  target.innerHTML='<table class="audit-table"><thead><tr><th>Category</th><th>Permitted roles</th><th>Escalation window</th><th>Financial ceiling</th><th>Status</th></tr></thead><tbody>'+
   policies.map(p=>'<tr><td><b>'+esc(p.approvalType)+'</b></td><td>'+esc((p.approverRoles||[]).join(", "))+'</td><td>'+esc(p.escalationHours)+' hours</td><td>'+ (p.financialTiers&&p.financialTiers.length?p.financialTiers.map(t=>esc(t.maxAmount)+' '+esc(t.currency)+' · '+esc((t.requiredRoles||[]).join("/"))).join('<br>'):(p.financialLimit?esc(p.financialLimit.maxAmount)+' '+esc(p.financialLimit.currency)+' · '+esc((p.financialLimit.requiredRoles||[]).join(", ")):'Not configured'))+'</td><td>'+ (p.active?'<span class="audit-outcome success">ACTIVE</span>':'<span class="audit-outcome denied">INACTIVE</span>')+'</td></tr>').join("")+'</tbody></table>';
 }catch(error){target.innerHTML='<div class="empty-state">'+esc(error.message)+'</div>';$("#approvalPolicyCount").textContent="Unavailable";}
}
document.addEventListener("submit",async event=>{
 if(event.target.id!=="approvalPolicyForm")return;
 event.preventDefault();const form=event.target,feedback=$("#approvalPolicyFeedback");
 const roles=[...form.querySelectorAll('input[name="approverRoles"]:checked')].map(x=>x.value);
 if(!roles.length){feedback.textContent="Select at least one authorised role.";return;}
 const rawStages=form.elements.stages.value.trim();const stages=rawStages?rawStages.split(/\r?\n/).map(line=>({approverRoles:line.split(",").map(role=>role.trim()).filter(Boolean)})):undefined;const rawTiers=form.elements.financialTiers.value.trim();const financialTiers=rawTiers?{currency:form.elements.limitCurrency.value.trim().toUpperCase(),tiers:rawTiers.split(/\r?\n/).map(line=>{const [maxAmount,rawRoles]=line.split(":");return {maxAmount:(maxAmount||"").trim(),requiredRoles:(rawRoles||"").split(",").map(role=>role.trim()).filter(Boolean)};})}:undefined;if(financialTiers&&!/^[A-Z]{3}$/.test(financialTiers.currency)){feedback.textContent="Enter a three-letter uppercase currency code.";return;}if(financialTiers&&financialTiers.tiers.some(t=>t.requiredRoles.some(role=>!roles.includes(role)))){feedback.textContent="Every tier authority role must also be selected in the authorised approver roles above.";return;}const payload={approvalType:form.elements.approvalType.value,approverRoles:roles,escalationHours:Number(form.elements.escalationHours.value),active:form.elements.active.checked,...(stages?{stages}:{}),...(financialTiers?{financialTiers}:{})};
 try{await api("/api/approvals/policies",{method:"PUT",body:JSON.stringify(payload)});feedback.textContent="Policy saved and audited.";form.reset();form.elements.escalationHours.value="24";loadApprovalPolicies();}
 catch(error){feedback.textContent=error.message;}
});
document.addEventListener("click",event=>{if(event.target.closest("#refreshApprovalPolicies"))loadApprovalPolicies();});
function readinessView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">LEADERSHIP CONTROL ROOM</div><h2>Production activation checklist</h2><p class="panel-sub">Live configuration preflight. This screen never displays secret values or changes production infrastructure.</p></div><button class="primary-button" id="refreshReadiness">Run checks again</button></div>'+
 '<div id="readinessSummary" class="readiness-summary"><div class="empty-state">Checking configuration…</div></div>'+
 '<section class="panel readiness-panel"><div class="directory-heading"><h3>Configuration controls</h3><span id="readinessCheckedAt">Checking…</span></div><div id="readinessItems" class="readiness-list"><div class="empty-state">Loading readiness checks…</div></div></section>'+
 '<section class="panel readiness-panel"><h3>Production activation sequence</h3><ol class="readiness-steps"><li>Select an OIDC provider and register the exact HTTPS callback URL.</li><li>Provision PostgreSQL with verified TLS, backups and a tested restore procedure.</li><li>Set credentials only in the hosting provider’s encrypted environment settings.</li><li>Run migration CI against a disposable database; obtain change approval and backup confirmation before any production migration.</li><li>Test sign-in, invitation acceptance, role boundaries, CSRF protection and audit records with controlled accounts.</li><li>Verify the email sender domain and run a controlled invitation delivery test.</li></ol></section>'+
 '<div class="note"><b>Safety boundary:</b> A green configuration check is not a live provider authentication test or production launch approval. This dashboard does not create resources, send email, reveal secrets or run migrations.</div>';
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
document.addEventListener("click",event=>{if(event.target.closest("#refreshReadiness"))loadProductionReadiness();});
function auditView(){
 return '<div class="admin-toolbar"><div><div class="eyebrow">SECURITY & GOVERNANCE</div><h2>Audit event register</h2><p class="panel-sub">Organisation-scoped, chronological activity records. Read-only access.</p></div><button class="primary-button" id="refreshAudit">Refresh events</button></div>'+
 '<section class="panel audit-filter-panel"><form id="auditFilterForm" class="audit-filters"><label>Search<input name="q" maxlength="160" placeholder="Action, resource, actor or request ID"></label>'+
 '<label>Outcome<select name="outcome"><option value="">All outcomes</option><option value="success">Success</option><option value="denied">Denied</option><option value="failure">Failure</option></select></label>'+
 '<label>From<input type="date" name="from"></label><label>To<input type="date" name="to"></label><button class="primary-button" type="submit">Apply filters</button></form></section>'+
 '<section class="panel audit-panel"><div class="directory-heading"><h3>Recorded events</h3><span id="auditCount">Loading…</span></div><div id="auditEvents" class="directory-wrap"><div class="empty-state">Loading audit records…</div></div><div class="audit-pagination"><button class="small-button" id="auditPrevious" disabled>Previous</button><span id="auditPageLabel">Page 1</span><button class="small-button" id="auditNext" disabled>Next</button></div></section>'+
 '<div class="note"><b>Audit integrity:</b> Records are read from the append-only audit event store and filtered by the authenticated organisation. This interface cannot edit or delete events.</div>';
}
let auditPage=1,auditPages=1;
async function loadAudit(){
 const target=$("#auditEvents");if(!target)return;
 target.innerHTML='<div class="empty-state">Loading audit records…</div>';
 const form=$("#auditFilterForm"),filters=form?Object.fromEntries(new FormData(form)):{};
 const params=new URLSearchParams({page:String(auditPage),limit:"25"});
 Object.entries(filters).forEach(([key,value])=>{if(value)params.set(key,String(value));});
 try{
  const data=await api("/api/admin/audit-events?"+params.toString());
  const events=Array.isArray(data.events)?data.events:[];
  auditPages=Math.max(1,data.pagination?.pages||1);
  $("#auditCount").textContent=(data.pagination?.total??events.length)+" events";
  $("#auditPageLabel").textContent="Page "+auditPage+" of "+auditPages;
  $("#auditPrevious").disabled=auditPage<=1;$("#auditNext").disabled=auditPage>=auditPages;
  if(!events.length){target.innerHTML='<div class="empty-state">No audit events match these filters.</div>';return;}
  target.innerHTML='<table class="audit-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Resource</th><th>Outcome</th><th>Request ID</th></tr></thead><tbody>'+
   events.map(e=>'<tr><td>'+esc(new Date(e.occurred_at).toLocaleString())+'</td><td><b>'+esc(e.actor_name||"System / unresolved")+'</b><small>'+esc(e.actor_email||"")+'</small></td><td><code>'+esc(e.action)+'</code></td><td>'+esc(e.resource_type)+(e.resource_id?'<small>'+esc(e.resource_id)+'</small>':"")+'</td><td><span class="audit-outcome '+esc(e.outcome)+'">'+esc(e.outcome).toUpperCase()+'</span></td><td><code>'+esc(e.request_id||"—")+'</code></td></tr>').join("")+
   '</tbody></table>';
 }catch(error){
  target.innerHTML='<div class="empty-state">'+esc(error.message)+'. Audit data is available only to authorised executives or super administrators when PostgreSQL is configured.</div>';
  $("#auditCount").textContent="Unavailable";$("#auditPageLabel").textContent="Page "+auditPage;
  $("#auditPrevious").disabled=true;$("#auditNext").disabled=true;
 }
}
document.addEventListener("submit",event=>{
 if(event.target.id!=="auditFilterForm")return;
 event.preventDefault();auditPage=1;loadAudit();
});
document.addEventListener("click",event=>{
 const button=event.target.closest("button");if(!button)return;
 if(button.id==="refreshAudit"){loadAudit();return;}
 if(button.id==="auditPrevious"&&auditPage>1){auditPage--;loadAudit();return;}
 if(button.id==="auditNext"&&auditPage<auditPages){auditPage++;loadAudit();}
});
