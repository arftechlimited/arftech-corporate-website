/* ARFTECH compact customer workspace and modal service flows */
(() => {
  const $=(s,r=document)=>r.querySelector(s);
  const make=(tag,attrs={},text="")=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text)n.textContent=text;return n;};
  const dialog=(id,title,subtitle)=>{
    let d=$("#"+id);if(d)return d;
    d=make("dialog",{id,class:"customer-service-dialog","aria-labelledby":id+"-title"});
    const head=make("div",{class:"customer-dialog-head"});
    const copy=make("div");
    copy.append(make("span",{class:"dash-eyebrow"},"ARFTECH CUSTOMER SERVICES"),make("h2",{id:id+"-title"},title),make("p",{},subtitle));
    const close=make("button",{type:"button",class:"customer-dialog-close","aria-label":"Close dialog"},"×");
    close.addEventListener("click",()=>d.close());
    head.append(copy,close);d.append(head);
    d.addEventListener("click",e=>{if(e.target===d)d.close();});
    document.body.append(d);return d;
  };
  function placeWalletAccount(){
    const hero=$(".dash-hero"),panel=$("#wallet-account-panel");
    if(!hero||!panel)return;
    panel.dataset.unavailable=String(!panel.querySelector('[data-account-number="true"]'));
    if(panel.previousElementSibling!==hero)hero.insertAdjacentElement("afterend",panel);
    const strip=$(".customer-wallet-strip");
    if(strip&&panel.nextElementSibling!==strip)panel.insertAdjacentElement("afterend",strip);
  }
  function setupWallet(){
    const hero=$(".dash-hero"),stats=$("#wallet>.dash-stats"),balance=stats?.querySelector(".dash-stat");
    if(!hero||!stats||!balance)return;
    let strip=$(".customer-wallet-strip");
    if(!strip){
      strip=make("div",{class:"customer-wallet-strip","aria-label":"Wallet balance and funding"});
      balance.remove();strip.append(balance);
      const add=make("button",{type:"button",class:"account-action",id:"open-wallet-funding"},"＋ Add money");
      strip.append(add);
      const fundingDialog=dialog("wallet-funding-dialog","Add money to your wallet","Choose an amount, continue to Paystack, then verify your payment.");
      add.addEventListener("click",()=>fundingDialog.showModal());
      hero.insertAdjacentElement("afterend",strip);
    }
    const panel=$("#wallet-account-panel");
    if(panel)placeWalletAccount();
    const funding=$("#wallet-funding-panel");
    if(funding){
      const d=dialog("wallet-funding-dialog","Add money to your wallet","Choose an amount, continue to Paystack, then verify your payment.");
      if(funding.parentElement!==d)d.append(funding);
    }
    if(!$("#wallet-retry")){
      const retry=make("button",{type:"button",id:"wallet-retry",class:"signout"},"Retry wallet connection");
      retry.addEventListener("click",()=>{const status=$("#wallet-status");if(status)status.textContent="Checking secure wallet service…";const list=$("#wallet-transactions");if(list)list.innerHTML='<div class="dash-empty"><p>Refreshing wallet activity…</p></div>';window.dispatchEvent(new CustomEvent("arftech:wallet-retry"));});
      const note=$("#wallet-note");if(note)note.insertAdjacentElement("afterend",retry);
    }
  }
  function setupServiceDialogs(){
    const wallet=$("#wallet"),transactions=$("#wallet-transactions");
    if(!wallet||!transactions||$("#customer-service-actions"))return;
    const actions=make("div",{id:"customer-service-actions",class:"customer-service-actions","aria-label":"Quick purchase actions"});
    const definitions=[["airtime","Airtime","Buy mobile credit","↗"],["data","Data","Browse data bundles","⌁"]];
    definitions.forEach(([key,label,detail,icon])=>{
      const button=make("button",{type:"button",class:"customer-service-launch","aria-haspopup":"dialog","aria-controls":key+"-service-dialog"});
      button.append(make("span",{class:"launch-icon","aria-hidden":"true"},icon));
      const copy=make("span");copy.append(make("strong",{},label),make("small",{},detail));button.append(copy);
      const d=dialog(key+"-service-dialog",key==="airtime"?"Buy mobile airtime":"Buy mobile data",key==="airtime"?"Select a network and enter the recipient and amount.":"Choose a network, find a bundle and review the purchase.");
      const section=$("#"+(key==="airtime"?"airtime-purchase":"data-purchase"));
      if(section)d.append(section);
      button.addEventListener("click",()=>d.showModal());
      actions.append(button);
    });
    transactions.insertAdjacentElement("afterend",actions);
    const funding=$("#wallet-funding-panel");
    if(funding){const d=dialog("wallet-funding-dialog","Add money to your wallet","Choose an amount, continue to Paystack, then verify your payment.");d.append(funding);}
    const refresh=$("#data-plans-refresh");
    if(refresh)refresh.title="Refresh all networks";
  }
  function watchDynamicPanels(){
    const wallet=$("#wallet");if(!wallet)return;
    const observer=new MutationObserver(()=>{
      setupWallet();
      const panel=$("#wallet-account-panel");
      if(panel)placeWalletAccount();
      const funding=$("#wallet-funding-panel");
      if(funding){const d=dialog("wallet-funding-dialog","Add money to your wallet","Choose an amount, continue to Paystack, then verify your payment.");if(funding.parentElement!==d)d.append(funding);}
      setupServiceDialogs();
    });
    observer.observe(wallet,{childList:true,subtree:true});
    setupWallet();setupServiceDialogs();
  }
  document.addEventListener("DOMContentLoaded",watchDynamicPanels,{once:true});
  if(document.readyState!=="loading")watchDynamicPanels();
  window.addEventListener("arftech:wallet-retry",()=>{const retry=$("#wallet-retry");if(retry){retry.disabled=true;retry.textContent="Refreshing…";}setTimeout(()=>{if(retry){retry.disabled=false;retry.textContent="Retry wallet connection";}},2500);});
})();
