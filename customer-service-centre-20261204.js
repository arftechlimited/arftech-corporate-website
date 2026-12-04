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
  async function loadIdentityPrices(dialogElement,key){
    const prices=[...dialogElement.querySelectorAll(".identity-service-item")];
    if(!prices.length)return;
    prices.forEach(item=>{
      const output=item.querySelector(".identity-service-price");
      if(output)output.textContent="Checking ARFTECH approved customer pricing…";
    });
    try{
      if(typeof window.arftechGetIdentityCatalogue!=="function")throw new Error("Secure customer session is still loading. Please reopen this service.");
      const catalogue=await window.arftechGetIdentityCatalogue();
      const consentVersion=typeof catalogue.consent_version==="string"?catalogue.consent_version.trim():"";
      if(!consentVersion)throw new Error("The current identity consent version is unavailable. No request or charge was made.");
      prices.forEach(item=>{
        item.dataset.consentVersion=consentVersion;
        const output=item.querySelector(".identity-service-price");
        if(!output)return;
        const codes=(item.dataset.priceCodes||"").split(",").filter(Boolean);
        const serviceKey=key==="nin"?"nin_verification":"bvn_verification";
        const customerPriceKobo=Number(catalogue.customer_prices?.[serviceKey]);
        const isVerification=codes.includes(key==="nin"?"610":"600");
        if(isVerification&&Number.isSafeInteger(customerPriceKobo)&&customerPriceKobo>0){
          const customerPrice=customerPriceKobo/100;
          output.textContent="ARFTECH approved customer price: ₦"+customerPrice.toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
          item.dataset.customerPrice=String(customerPrice);
          item.dataset.priceConfirmed="true";
        }else if(item.querySelector("strong")?.textContent.toLowerCase().includes("modification")){
          const mods=(catalogue.prices?.modifications||[]).filter(row=>row.active===true);
          output.textContent=mods.length?"Live options: "+mods.length+" available; customer fee not configured.":"Live modification options not confirmed for this account.";
          item.dataset.priceConfirmed="false";
        }else{
          output.textContent="ARFTECH customer price is not configured. You cannot proceed yet.";
          item.dataset.priceConfirmed="false";
        }
      });
      const state=make("p",{class:"identity-catalogue-status","role":"status"},"ARFTECH approved customer pricing and the current consent version were checked. No identity details were submitted and no wallet charge was made.");
      const prior=dialogElement.querySelector(".identity-catalogue-status");prior?.remove();
      dialogElement.append(state);
    }catch(error){
      prices.forEach(item=>{
        const output=item.querySelector(".identity-service-price");
        if(output)output.textContent="Live pricing unavailable. No request or charge was made.";
      });
      const state=make("p",{class:"identity-catalogue-status","role":"status"},error.message||"Could not load provider pricing.");
      const prior=dialogElement.querySelector(".identity-catalogue-status");prior?.remove();
      dialogElement.append(state);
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
            items.forEach(([name,description,codes=[]])=>{
              const item=make("article",{class:"identity-service-item"});
              const copy=make("div");
              copy.append(make("strong",{},name),make("small",{},description));
              const price=make("small",{class:"identity-service-price","aria-live":"polite"},"Checking live provider price…");
              copy.append(price);
              const proceed=make("button",{type:"button",class:"identity-service-proceed"},request?"Review request":"Review");
              const review=make("div",{class:"identity-service-review",hidden:""});
              const consentId="identity-consent-"+key+"-"+codes.join("-").replace(/[^a-z0-9-]/gi,"");
              const consent=make("input",{type:"checkbox",id:consentId});
              const consentVersionNote=make("small",{class:"identity-consent-version"},"Checking current consent terms version…");
              const consentLabel=make("label",{for:consentId},"I confirm I am the identity holder and, if this service is activated, I authorise ARFTECH to send only the information required to the identity service provider disclosed before submission.");
              const fee=make("p",{class:"identity-service-fee"},"Fee confirmation will appear after the live provider price is confirmed.");
              const confirm=make("button",{type:"button",class:"identity-service-confirm",disabled:""},"Confirm consent");
              const note=make("p",{class:"identity-service-note","aria-live":"polite",hidden:""});
              review.append(consentVersionNote,consentLabel,fee,confirm);
              consent.addEventListener("change",()=>{confirm.disabled=!consent.checked||item.dataset.priceConfirmed!=="true";});
              proceed.addEventListener("click",()=>{
                review.hidden=!review.hidden;
                if(!review.hidden){
                  const price=Number(item.dataset.customerPrice);
                  consentVersionNote.textContent=item.dataset.consentVersion?"Consent terms version: "+item.dataset.consentVersion+". Please read and accept this current version.":"Current consent terms version unavailable. You cannot proceed.";
                  fee.textContent=item.dataset.priceConfirmed==="true"?"ARFTECH customer price: ₦"+price.toLocaleString("en-NG")+". Final charge remains subject to provider confirmation and transaction safeguards. No charge will be made at this stage.":"ARFTECH customer price is not configured. You cannot proceed yet.";
                  consent.checked=false;confirm.disabled=true;
                  note.hidden=true;
                }
              });
              confirm.addEventListener("click",()=>{
                if(!consent.checked||item.dataset.priceConfirmed!=="true")return;
                note.textContent="Consent preview confirmed for version "+(item.dataset.consentVersion||"unavailable")+". It has not been submitted or stored. Identity submission, provider processing and wallet deductions are still disabled; no identity details were collected and no charge was made.";
                note.hidden=false;
                confirm.disabled=true;
                confirm.textContent="Preview confirmed — activation disabled";
              });
              item.append(copy,proceed,review,note);item.dataset.priceCodes=codes.join(",");list.append(item);
            });
            section.append(list);d.append(section);
          };
          group("Self-service",key==="nin"?[
            ["NIN verification","Verify your NIN details with your explicit consent.",["610"]],
            ["NIN slip / printout","Choose an eligible NIN slip format after successful verification.",["S701","S702","S703","S704"]]
          ]:[
            ["BVN verification","Verify your BVN details with your explicit consent.",["600"]],
            ["BVN slip / printout","Choose an eligible BVN slip format after successful verification.",["S705","S706","S707","S708"]]
          ]);
          group("Request-based services",key==="nin"?[
            ["NIN personalisation request","Requires your NIMC enrolment tracking ID.",["005"]]
          ]:[
            ["BVN modification request","Available options and fees depend on the supported banking pipeline.",[]]
          ],true);
          d.addEventListener("click",e=>{if(e.target===d)d.close();});
        }
        button.addEventListener("click",()=>{
          d.showModal();
          if(key==="nin"||key==="bvn")loadIdentityPrices(d,key);
        });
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
