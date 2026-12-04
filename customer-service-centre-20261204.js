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
    const balanceCard=$(".customer-wallet-strip .dash-stat");
    if(balanceCard&&!panel.contains(balanceCard))panel.insertBefore(balanceCard,panel.firstChild);
    if(panel.previousElementSibling!==hero)hero.insertAdjacentElement("afterend",panel);
    // Keep the account, activity entry and balance in one stable first-screen sequence.
    const activity=$("#open-my-activity");
    if(activity&&panel.nextElementSibling!==activity)panel.insertAdjacentElement("afterend",activity);
    const strip=$(".customer-wallet-strip");
    const stripAnchor=activity||panel;
    if(strip&&stripAnchor.nextElementSibling!==strip)stripAnchor.insertAdjacentElement("afterend",strip);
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
      retry.addEventListener("click",()=>window.location.reload());
      const note=$("#wallet-note");if(note)note.insertAdjacentElement("afterend",retry);
    }
  }
  function setupServiceDialogs(){
    const wallet=$("#wallet"),transactions=$("#wallet-transactions");
    if(!wallet||!transactions)return;
    let actions=$("#customer-service-actions");
    if(!actions){
      actions=make("div",{id:"customer-service-actions",class:"customer-service-actions","aria-label":"Quick purchase actions"});
      const definitions=[["airtime","Airtime","Buy mobile credit","↗"],["data","Data","Browse data bundles","⌁"],["nin","NIN","Verification and related requests","ID"],["bvn","BVN","Verification and related requests","ID"]];
      definitions.forEach(([key,label,detail,icon])=>{
        const button=make("button",{type:"button",class:"customer-service-launch","aria-haspopup":"dialog","aria-controls":key+"-service-dialog"});
        button.append(make("span",{class:"launch-icon","aria-hidden":"true"},icon));
        const copy=make("span");copy.append(make("strong",{},label),make("small",{},detail));button.append(copy);
        const d=dialog(key+"-service-dialog",key==="airtime"?"Buy mobile airtime":key==="data"?"Buy mobile data":key+" services",key==="airtime"?"Select a network and enter the recipient and amount.":key==="data"?"Choose a network, find a bundle and review the purchase.":"Choose a self-service option or submit a request for an assisted identity service.");
        if(key==="airtime"||key==="data"){
          const section=$("#"+(key==="airtime"?"airtime-purchase":"data-purchase"));
          if(section)d.append(section);
        }else{
          const group=(heading,items,request=false)=>{
            const section=make("section",{class:"identity-service-group"});
            section.append(make("h3",{},heading));
            const list=make("div",{class:"identity-service-list"});
            items.forEach(([name,description])=>{
              const item=make("article",{class:"identity-service-item"});
              const copy=make("div");copy.append(make("strong",{},name),make("small",{},description));
              const proceed=make("button",{type:"button",class:"identity-service-proceed"},request?"Request":"Proceed");
              const note=make("p",{class:"identity-service-note","aria-live":"polite"});
              proceed.addEventListener("click",()=>{
                note.textContent="This service is not yet enabled for customer transactions. ARFTECH is confirming provider access, pricing and secure processing before accepting identity details or requests.";
                note.hidden=false;
              });
              item.append(copy,proceed,note);list.append(item);
            });
            section.append(list);d.append(section);
          };
          group("Self-service",key==="nin"?[["NIN verification","Verify your NIN details with your consent."],["NIN slip / printout","Request an eligible NIN verification slip."]]:[["BVN verification","Verify your BVN details with your consent."],["BVN slip / printout","Request an eligible BVN verification slip."]]);
          group("Request-based services",key==="nin"?[["NIN personalisation request","Submit an eligible NIN personalisation request for processing."]]:[["BVN modification request","Request an eligible BVN modification service."]],true);
          d.addEventListener("click",e=>{if(e.target===d)d.close();});
        }
        button.addEventListener("click",()=>d.showModal());
        actions.append(button);
      });
    }
    const balanceStrip=$(".customer-wallet-strip");
    if(balanceStrip&&balanceStrip.nextElementSibling!==actions)balanceStrip.insertAdjacentElement("afterend",actions);
    else if(!balanceStrip&&transactions.nextElementSibling!==actions)transactions.insertAdjacentElement("afterend",actions);
    const funding=$("#wallet-funding-panel");
    if(funding){const d=dialog("wallet-funding-dialog","Add money to your wallet","Choose an amount, continue to Paystack, then verify your payment.");d.append(funding);}
    const refresh=$("#data-plans-refresh");
    if(refresh){refresh.title="Refresh all networks";refresh.setAttribute("aria-label","Refresh all networks");}
  }
  let observerStarted=false;
  function watchDynamicPanels(){
    if(observerStarted)return;
    const wallet=$("#wallet");if(!wallet)return;
    observerStarted=true;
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
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",watchDynamicPanels,{once:true});
  else watchDynamicPanels();
})();
