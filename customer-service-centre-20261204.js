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
      dialog("wallet-funding-dialog","Add money to your wallet","Choose an amount, continue to Paystack, then verify your payment.");
      // Resolve the live dialog on each click: the wallet renderer may replace it after balance loads.
      add.addEventListener("click",()=>document.querySelector("#wallet-funding-dialog")?.showModal());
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
    const items=[...dialogElement.querySelectorAll(".identity-service-item")];
    if(!items.length)return;
    items.forEach(item=>{
      const output=item.querySelector(".identity-service-price");
      if(output)output.textContent="Loading ARFTECH approved customer price…";
      item.dataset.priceConfirmed="false";
    });
    try{
      if(typeof window.arftechGetIdentityCatalogue!=="function")throw new Error("Secure customer session is still loading. Please reopen this service.");
      const catalogue=await window.arftechGetIdentityCatalogue();
      const serviceCode=key==="nin"?"nin_verification":"bvn_verification";
      const amountKobo=Number(catalogue.customer_prices?.[serviceCode]);
      const valid=Number.isSafeInteger(amountKobo)&&amountKobo>0;
      items.forEach(item=>{
        const output=item.querySelector(".identity-service-price");
        if(!output)return;
        const codes=(item.dataset.priceCodes||"").split(",").filter(Boolean);
        const verificationCode=key==="nin"?"610":"600";
        if(codes.includes(verificationCode)){
          if(valid){
            const amount=amountKobo/100;
            output.textContent="ARFTECH customer charge: ₦"+amount.toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
            item.dataset.customerPriceKobo=String(amountKobo);
            item.dataset.priceConfirmed="true";
          }else{
            output.textContent="ARFTECH approved customer price is not available. This service is temporarily unavailable.";
          }
        }else{
          output.textContent="Request-based service. Pricing and availability will be confirmed before any submission.";
        }
        const consent=item.querySelector('input[type="checkbox"]');
        const confirm=item.querySelector(".identity-service-confirm");
        if(confirm)confirm.disabled=!valid||!consent?.checked||!codes.includes(verificationCode);
      });
    }catch(error){
      items.forEach(item=>{
        const output=item.querySelector(".identity-service-price");
        if(output)output.textContent="Approved customer pricing is temporarily unavailable. No request or wallet charge was made.";
      });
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
              const consentLabel=make("label",{for:consentId},"I confirm I am the identity holder and authorise ARFTECH to send the required identity number securely to Arewa Smart for this verification.");
              const verificationService=(key==="nin"&&codes.includes("610"))||(key==="bvn"&&codes.includes("600"));
              const identityLabel=verificationService?make("label",{},"Your "+(key==="nin"?"NIN":"BVN")+" (11 digits)"):null;
              const identityInput=verificationService?make("input",{type:"text",inputmode:"numeric",maxlength:"11",autocomplete:"off",placeholder:"Enter 11-digit "+(key==="nin"?"NIN":"BVN"),"aria-label":"11-digit "+(key==="nin"?"NIN":"BVN")}):null;
              if(identityInput)identityInput.style.cssText="display:block;width:100%;box-sizing:border-box;margin:8px 0;padding:12px;border:1px solid var(--dash-line);border-radius:9px;font:inherit";
              const fee=make("p",{class:"identity-service-fee"},"Your final ARFTECH customer charge will be confirmed above. No supplier cost is displayed.");
              const confirm=make("button",{type:"button",class:"identity-service-confirm",disabled:""},verificationService?"Submit secure verification":"Confirm consent");
              const note=make("p",{class:"identity-service-note","aria-live":"polite",hidden:""});
              if(identityLabel)review.append(identityLabel,identityInput);
              review.append(consentLabel,fee,confirm);
              consent.addEventListener("change",()=>{confirm.disabled=!consent.checked||item.dataset.priceConfirmed!=="true";});
              proceed.addEventListener("click",()=>{
                review.hidden=!review.hidden;
                if(!review.hidden){
                  const price=Number(item.dataset.providerPrice);
                  fee.textContent=item.dataset.priceConfirmed==="true"?"Provider catalogue price: ₦"+price.toLocaleString("en-NG")+". This is not a guaranteed final charge. Provider charge confirmation and transaction safeguards are required before activation. No charge will be made at this stage.":"A single provider catalogue price is not available. You cannot proceed yet.";
                  consent.checked=false;confirm.disabled=true;
                  note.hidden=true;
                }
              });
              confirm.addEventListener("click",async()=>{
                if(!consent.checked)return;
                if(verificationService){
                  const identityNumber=identityInput.value.trim();
                  if(!/^\d{11}$/.test(identityNumber)){
                    note.textContent="Enter a valid 11-digit "+(key==="nin"?"NIN":"BVN")+".";
                    note.hidden=false;return;
                  }
                  if(item.dataset.priceConfirmed!=="true")return;
                  const requestId=item.dataset.requestId||crypto.randomUUID();
                  item.dataset.requestId=requestId;
                  confirm.disabled=true;confirm.textContent="Submitting securely…";
                  note.hidden=true;
                  try{
                    if(typeof window.arftechSubmitIdentityVerification!=="function")throw new Error("Secure verification connection is not ready. Please refresh and try again.");
                    const result=await window.arftechSubmitIdentityVerification({
                        service_code:key==="nin"?"nin_verification":"bvn_verification",
                        request_id:requestId,
                        identity_number:identityNumber,
                      consent:true
                    });
                    const status=result.order?.status||"pending";
                    note.textContent=status==="success"
                      ?"Verification request completed successfully. Reference: "+(result.order?.provider_reference||"confirmed")+"."
                      :"Your request is still being confirmed. Do not submit another verification; your wallet reservation remains protected.";
                    note.hidden=false;
                    confirm.textContent=status==="success"?"Verification completed":"Request pending — do not resubmit";
                    identityInput.value="";
                    if(status==="success")delete item.dataset.requestId;
                  }catch(error){
                    identityInput.value="";
                    note.textContent=error.message||"Verification could not be confirmed. Do not submit a second request until the status is checked.";
                    note.hidden=false;
                    confirm.textContent="Request status needs checking";
                  }
                  return;
                }
                if(item.dataset.priceConfirmed!=="true"&& !request)return;
                note.textContent="This request-based service is not enabled for online submission yet. No identity details were sent and no wallet charge was made.";
                note.hidden=false;confirm.disabled=true;
                confirm.textContent="Online request not yet available";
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
