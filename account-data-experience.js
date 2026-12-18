import { getDataNetworkPrefixWarning } from "./data-network-prefix-warning.js";

/* ARFTECH customer data network picker — presentation layer only.
   Existing catalogue endpoints, pricing validation and wallet purchase handler remain authoritative. */
(() => {
  "use strict";
  const $ = (s, root=document) => root.querySelector(s);
  const networks = [
    {key:"mtn-data", name:"MTN", tone:"mtn", logo:"assets/network-logos/mtn.svg"},
    {key:"airtel-data", name:"Airtel", tone:"airtel", logo:"assets/network-logos/airtel.svg"},
    {key:"glo-data", name:"Glo", tone:"glo", logo:"assets/network-logos/glo.svg"},
    {key:"etisalat-data", name:"9mobile", tone:"9mobile", logo:"assets/network-logos/9mobile.svg"}
  ];
  function ensurePurchaseConfirmation() {
    let dialog = $("#arf-data-confirm-dialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "arf-data-confirm-dialog";
    dialog.className = "arf-data-confirm-dialog";
    dialog.setAttribute("aria-labelledby", "arf-data-confirm-title");
    dialog.innerHTML = `
      <div class="arf-data-confirm-head">
        <span class="arf-data-eyebrow">ARFTECH WALLET CHECKOUT</span>
        <button class="arf-data-confirm-close" type="button" aria-label="Close">×</button>
      </div>
      <div class="arf-data-confirm-icon" aria-hidden="true">✓</div>
      <h2 id="arf-data-confirm-title">Review data purchase</h2>
      <p class="arf-data-confirm-copy">Check these details before confirming your wallet payment.</p>
      <div class="arf-data-network-warning" data-network-warning hidden role="alert"></div>
      <label class="arf-data-network-ack" data-network-ack hidden><input type="checkbox" data-network-ack-checkbox> <span data-network-ack-copy></span></label>
      <dl class="arf-data-confirm-summary">
        <div><dt>Network</dt><dd data-confirm-network></dd></div>
        <div><dt>Bundle</dt><dd data-confirm-plan></dd></div>
        <div><dt>Recipient</dt><dd data-confirm-mobile></dd></div>
        <div class="arf-data-confirm-total"><dt>Total wallet charge</dt><dd data-confirm-total></dd></div>
      </dl>
      <p class="arf-data-confirm-note">Your wallet will only be charged after you choose “Confirm and pay”. The approved price is checked again by ARFTECH before processing.</p>
      <div class="arf-data-confirm-actions">
        <button class="arf-data-confirm-cancel" type="button">Cancel</button>
        <button class="arf-data-confirm-yes" type="button">Confirm and pay</button>
      </div>`;
    document.body.append(dialog);
    const close = () => dialog.close("cancel");
    $(".arf-data-confirm-close", dialog).addEventListener("click", close);
    $(".arf-data-confirm-cancel", dialog).addEventListener("click", close);
    dialog.addEventListener("click", event => { if (event.target === dialog) close(); });
    return dialog;
  }

  window.arftechConfirmData = ({networkKey, networkName, planName, mobileno, total}) => new Promise(resolve => {
    const dialog = ensurePurchaseConfirmation();
    $("[data-confirm-network]", dialog).textContent = String(networkName || "");
    $("[data-confirm-plan]", dialog).textContent = String(planName || "");
    $("[data-confirm-mobile]", dialog).textContent = String(mobileno || "");
    $("[data-confirm-total]", dialog).textContent = String(total || "");
    const confirm = $(".arf-data-confirm-yes", dialog);
    const warning = $("[data-network-warning]", dialog);
    const acknowledgement = $("[data-network-ack]", dialog);
    const acknowledgementCheckbox = $("[data-network-ack-checkbox]", dialog);
    const acknowledgementCopy = $("[data-network-ack-copy]", dialog);
    const prefixWarning = getDataNetworkPrefixWarning({ networkKey, mobile: mobileno });
    warning.hidden = !prefixWarning;
    acknowledgement.hidden = !prefixWarning;
    acknowledgementCheckbox.checked = false;
    confirm.disabled = Boolean(prefixWarning);
    if (prefixWarning) {
      warning.textContent = "This number starts with " + prefixWarning.prefix + ", a prefix commonly associated with " + prefixWarning.hintedNetwork + ", not " + prefixWarning.selectedNetwork + ". Nigerian numbers can be ported, so this is only a hint—not a live carrier check. Please verify the recipient’s current network before continuing.";
      acknowledgementCopy.textContent = "I have checked with the recipient and confirm this number currently uses " + prefixWarning.selectedNetwork + ".";
    }
    const onAcknowledgementChange = () => { confirm.disabled = Boolean(prefixWarning) && !acknowledgementCheckbox.checked; };
    acknowledgementCheckbox.addEventListener("change", onAcknowledgementChange);
    const onConfirm = () => dialog.close("confirm");
    confirm.addEventListener("click", onConfirm);
    dialog.addEventListener("close", () => {
      confirm.removeEventListener("click", onConfirm);
      acknowledgementCheckbox.removeEventListener("change", onAcknowledgementChange);
      resolve(dialog.returnValue === "confirm");
    }, {once:true});
    dialog.showModal();
  });

  let observer;
  let selectedNetwork = networks[0];
  let selectedCategory = "data";
  let selectedPlanValue = "";

  function ensureDialog() {
    let dialog = $("#arf-data-dialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "arf-data-dialog";
    dialog.className = "arf-data-dialog";
    dialog.setAttribute("aria-labelledby","arf-data-dialog-title");
    dialog.innerHTML = `
      <div class="arf-data-dialog-head">
        <div><span class="arf-data-eyebrow">ARFTECH DATA</span><h2 id="arf-data-dialog-title">Choose a data category</h2><p id="arf-data-dialog-subtitle">Select the type of bundle you need.</p></div>
        <button class="arf-data-close" type="button" aria-label="Close">×</button>
      </div>
      <div id="arf-data-dialog-content"></div>`;
    document.body.append(dialog);
    $(".arf-data-close",dialog).addEventListener("click",()=>dialog.close());
    dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close();});
    return dialog;
  }

  function getControls() {
    return {
      network:$("#data-network-select"),
      category:$("#data-category-select"),
      plan:$("#data-plan-select"),
      mobile:$("#data-mobile"),
      form:$("#data-checkout-form")
    };
  }
  function setNativeSelect(select,value) {
    if (!select) return;
    select.value=value;
    select.dispatchEvent(new Event("change",{bubbles:true}));
  }
  function syncPlanOptions(network,category) {
    const c=getControls();
    if(!c.network||!c.category||!c.plan) return [];
    setNativeSelect(c.network,network.key);
    setNativeSelect(c.category,category);
    return [...c.plan.options].filter(o=>o.value);
  }
  function cleanDataPlanDisplayName(value) {
    return String(value || "")
      .replace(/\s*[-–—|:]\s*(?:₦|#|\bN)\s*[\d,]+(?:\.\d{1,2})?/gi, "")
      .replace(/(?:₦|#|\bN)\s*[\d,]+(?:\.\d{1,2})?/gi, "")
      .replace(/\b[\d,]+(?:\.\d{1,2})?\s*Naira\b/gi, "")
      .replace(/\s*[-–—|:]\s*$/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function openDialog(network) {
    selectedNetwork=network;
    selectedCategory="data";
    const options=syncPlanOptions(network,"data");
    const dialog=ensureDialog();
    $("#arf-data-dialog-title",dialog).textContent=network.name+" data";
    $("#arf-data-dialog-subtitle",dialog).textContent="Browse current data bundles and prices.";
    const content=$("#arf-data-dialog-content",dialog);
    content.replaceChildren();
    const choices=[
      {key:"data",title:"Data bundles",desc:"Browse current bundles across this network."}
    ];
    const categoryGrid=document.createElement("div");
    categoryGrid.className="arf-data-category-grid";
    for(const item of choices){
      const available=syncPlanOptions(network,item.key).length>0;
      const button=document.createElement("button");
      button.type="button";button.className="arf-data-category-card";button.disabled=!available;
      button.innerHTML=`<span class="arf-data-category-symbol">D</span><span><strong>${item.title}</strong><small>${available?item.desc:"Current bundles will appear when available."}</small></span><span class="arf-data-chevron">›</span>`;
      button.addEventListener("click",()=>openPlans(network,item.key));
      categoryGrid.append(button);
    }
    content.append(categoryGrid);
    dialog.showModal();
  }
  function openPlans(network,category) {
    selectedNetwork=network;selectedCategory=category;
    const options=syncPlanOptions(network,category);
    const dialog=ensureDialog();
    $("#arf-data-dialog-title",dialog).textContent=network.name+" · Data bundles";
    $("#arf-data-dialog-subtitle",dialog).textContent="Choose a bundle to view its details and price.";
    const content=$("#arf-data-dialog-content",dialog);
    content.replaceChildren();
    const back=document.createElement("button");
    back.type="button";back.className="arf-data-back";back.textContent="← Networks";
    back.addEventListener("click",()=>openDialog(network));
    content.append(back);
    const list=document.createElement("div");list.className="arf-data-plan-list";
    for(const option of options){
      const row=document.createElement("div");row.className="arf-data-plan-row";
      const name=document.createElement("strong");name.textContent=cleanDataPlanDisplayName(option.textContent.split(" — ")[0]);
      const price=document.createElement("span");price.textContent=option.textContent.includes(" — ")?option.textContent.split(" — ").slice(1).join(" — "):"Price shown at review";
      const view=document.createElement("button");view.type="button";view.className="arf-data-view";view.textContent=option.disabled?"View status":"View";
      view.addEventListener("click",()=>openPlanDetail(network,category,option.value,option.textContent,option.disabled));
      row.append(name,price,view);list.append(row);
    }
    if(!options.length){const empty=document.createElement("p");empty.className="arf-data-empty";empty.textContent="There are currently no approved plans in this category. Please check again later.";list.append(empty);}
    content.append(list);
  }
  function openPlanDetail(network,category,value,label,purchaseDisabled=false) {
    selectedNetwork=network;selectedCategory=category;selectedPlanValue=value;
    const dialog=ensureDialog();
    $("#arf-data-dialog-title",dialog).textContent="Review selected bundle";
    $("#arf-data-dialog-subtitle",dialog).textContent=network.name+" · Data bundle";
    const content=$("#arf-data-dialog-content",dialog);content.replaceChildren();
    const detail=document.createElement("div");detail.className="arf-data-plan-detail";
    const planName=document.createElement("strong");planName.textContent=cleanDataPlanDisplayName(label.split(" — ")[0]);
    const price=document.createElement("span");price.className="arf-data-detail-price";price.textContent=label.includes(" — ")?label.split(" — ").slice(1).join(" — "):"Price will be confirmed before purchase";
    const note=document.createElement("p");note.textContent=purchaseDisabled?"This bundle is visible for reference, but purchases are paused until this network is verified and activated. No wallet funds can be used.":"The final approved price is checked again before your wallet is charged. No payment is made at this stage.";
    const actions=document.createElement("div");actions.className="arf-data-detail-actions";
    const back=document.createElement("button");back.type="button";back.className="arf-data-back";back.textContent="← Back to plans";back.addEventListener("click",()=>openPlans(network,category));
    const go=document.createElement("button");go.type="button";go.className="arf-data-continue";go.textContent=purchaseDisabled?"Purchases unavailable":"Continue";go.disabled=purchaseDisabled;
    go.addEventListener("click",()=>{
      const c=getControls();
      setNativeSelect(c.network,network.key);setNativeSelect(c.category,category);
      if(c.plan){c.plan.value=value;}
      if(c.form){
        c.form.classList.add("arf-data-checkout-active");
        for(const el of c.form.querySelectorAll("label,select")) el.closest("div")?.setAttribute("hidden","");
        const recipient=$("#data-recipient-field",c.form);
        if(recipient)recipient.hidden=false;
        const submit=$("#data-purchase-submit");if(submit)submit.textContent="Review data purchase";
      }
      dialog.close();
      const panel=$("#data-catalogue-panel");
      panel?.classList.add("arf-data-checkout-ready");
      c.mobile?.focus({preventScroll:true});
      c.mobile?.scrollIntoView({behavior:"smooth",block:"center"});
    });
    actions.append(back,go);detail.append(planName,price,note,actions);content.append(detail);
  }
  function buildNetworkCards(grid) {
    const root=document.createElement("div");root.id="arf-data-network-grid";root.className="arf-data-network-grid";
    for(const network of networks){
      const card=document.createElement("button");card.type="button";card.className="arf-data-network-card";
      const mark=document.createElement("span");mark.className="arf-data-brand-mark "+network.tone;
      const logo=document.createElement("img");logo.src=network.logo;logo.alt=network.name+" logo";logo.loading="lazy";logo.decoding="async";mark.append(logo);
      const body=document.createElement("span");body.className="arf-data-network-copy";
      const title=document.createElement("strong");title.textContent=network.name;
      const sub=document.createElement("small");sub.textContent="View data bundles";
      const arrow=document.createElement("span");arrow.className="arf-data-chevron";arrow.textContent="›";
      body.append(title,sub);card.append(mark,body,arrow);
      card.addEventListener("click",()=>openDialog(network));root.append(card);
    }
    if(observer)observer.disconnect();
    grid.replaceChildren(root);
    if(observer)observer.observe(grid,{childList:true});
  }
  function initialize() {
    const grid=$("#data-network-catalogues");
    const c=getControls();
    if(!grid||!c.network||!c.category||!c.plan) return false;
    if(!$("#arf-data-network-grid",grid)) buildNetworkCards(grid);
    if(c.form&&!c.form.dataset.arfDataStyled){
      c.form.dataset.arfDataStyled="true";
      c.form.classList.add("arf-data-checkout-form");
      c.form.querySelectorAll("label,select").forEach(el=>el.closest("div")?.setAttribute("hidden",""));
    }
    return true;
  }
  function start() {
    const grid=$("#data-network-catalogues");
    if(!grid) return;
    observer=new MutationObserver(()=>{
      if(!$("#arf-data-network-grid",grid)) initialize();
    });
    observer.observe(grid,{childList:true});
    const timer=setInterval(()=>{if(initialize())clearInterval(timer);},350);
    $("#data-plans-refresh")?.addEventListener("click",()=>setTimeout(initialize,900));
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
