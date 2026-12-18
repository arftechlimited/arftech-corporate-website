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
    // Keep bank details after the recent-transactions panel, regardless of script timing.
    const recent=$("#wallet-recent-panel");
    const anchor=recent||hero;
    if(anchor.nextElementSibling!==panel)anchor.insertAdjacentElement("afterend",panel);
    const activity=$("#open-my-activity");
    if(activity&&panel.nextElementSibling!==activity)panel.insertAdjacentElement("afterend",activity);
  }
  function setupWallet(){
    const hero=$(".dash-hero"),walletHero=$("#wallet-hero-wallet"),stats=$("#wallet>.dash-stats");
    if(!hero||!walletHero||!stats)return;
    // The welcome panel owns the first-screen wallet balance; do not leave it down in Wallet.
    const balance=stats.querySelector(".dash-stat")||walletHero.querySelector("#wallet-balance")?.closest(".dash-stat");
    if(balance&&balance.parentElement!==walletHero){
      balance.remove();
      walletHero.insertBefore(balance,walletHero.querySelector("#open-wallet-funding"));
    }
    let add=$("#open-wallet-funding");
    if(!add){
      add=make("button",{type:"button",class:"account-action",id:"open-wallet-funding"},"＋ Add money");
      add.addEventListener("click",()=>document.querySelector("#wallet-funding-dialog")?.showModal());
      walletHero.append(add);
    }
    dialog("wallet-funding-dialog","Add money to your wallet","Choose an amount, continue to Paystack, then verify your payment.");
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
      if(output)output.textContent="Checking current provider pricing…";
    });
    try{
      if(typeof window.arftechGetIdentityCatalogue!=="function")throw new Error("Secure customer session is still loading. Please reopen this service.");
      const catalogue=await window.arftechGetIdentityCatalogue();
      const priceRows=Object.values(catalogue.prices||{}).flat();
      const slipRows=Array.isArray(catalogue.slips)?catalogue.slips:[];
      const allRows=[...priceRows,...slipRows];
      prices.forEach(item=>{
        const output=item.querySelector(".identity-service-price");
        if(!output)return;
        const codes=(item.dataset.priceCodes||"").split(",").filter(Boolean);
        const matches=allRows.filter(row=>codes.includes(String(row.code||""))&&row.active!==false);
        if(matches.length){
          const values=[...new Set(matches.map(row=>"₦"+Number(row.price).toLocaleString("en-NG")))];
          output.textContent="Provider catalogue price (not final charge): "+values.join(" – ");
          item.dataset.providerPrice=matches.length===1&&Number.isFinite(Number(matches[0].price))?String(Number(matches[0].price)):"";
          item.dataset.priceConfirmed=String(matches.length===1&&Number.isFinite(Number(matches[0].price)));
        }else if(item.querySelector("strong")?.textContent.toLowerCase().includes("modification")){
          const mods=(catalogue.prices?.modifications||[]).filter(row=>row.active===true);
          output.textContent=mods.length?"Live options: "+mods.length+" available; fees vary by bank and request.":"Live modification options not confirmed for this account.";
        }else{
          output.textContent="Price or account eligibility not confirmed yet.";
        }
      });
      const state=make("p",{class:"identity-catalogue-status","role":"status"},"Live service pricing checked. No identity details were submitted and no wallet charge was made.");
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
      const definitions=[["airtime","Airtime","Buy mobile credit","↗"],["data","Cheaper Data","Browse approved Regular and SME data plans","⌁"],["bvn","BVN","Verification and related requests","ID"],["nin","NIN","Verification and related requests","ID"],["utility","Utility","Electricity and cable TV","ϟ"],["education","Education","Education PINs and learning services","ED"]];
      definitions.forEach(([key,label,detail,icon])=>{
        const button=make("button",{type:"button",class:"customer-service-launch","aria-haspopup":"dialog","aria-controls":key+"-service-dialog"});
        button.append(make("span",{class:"launch-icon","aria-hidden":"true"},icon));
        const copy=make("span");copy.append(make("strong",{},label),make("small",{},detail));button.append(copy);
        const d=dialog(key+"-service-dialog",key==="airtime"?"Buy mobile airtime":key==="data"?"SME Cheaper Data":key==="utility"?"Utility services":key==="education"?"Education services":key+" services",key==="airtime"?"Select a network and enter the recipient and amount.":key==="data"?"Choose MTN, Airtel, Glo or 9mobile to browse approved SME data plans and review your purchase.":key==="utility"?"Electricity and cable TV self-service options.":key==="education"?"Education PINs and other supported education products.":"Choose a self-service option or submit a request for an assisted identity service.");
        if(key==="airtime"){
          const section=$("#airtime-purchase");
          if(section)d.append(section);
        }else if(key==="data"){
          const smeScreen=make("section",{id:"sme-data-catalogue-screen",class:"sme-data-catalogue-screen"});
          smeScreen.append(make("h3",{},"SME Cheaper Data"));
          smeScreen.append(make("p",{class:"customer-category-intro"},"Browse available SME data plans. Plans awaiting an approved ARFTECH price are shown as Price pending and cannot be purchased yet. Only classified SME plans are shown here."));
          const smeGrid=make("div",{id:"sme-data-network-catalogues","aria-live":"polite"});
          smeGrid.append(make("p",{class:"customer-category-note"},"Loading MTN, Airtel, Glo and 9mobile SME plans…"));
          smeScreen.append(smeGrid);
          d.append(smeScreen);
          const section=$("#data-purchase");
          if(section)d.append(section);
        }else if(key==="utility"||key==="education"){
          const section=make("section",{class:"customer-category-services"});
          const intro=make("p",{class:"customer-category-intro"},"Only self-service products belong here. Services are shown as coming soon until provider availability, ARFTECH customer pricing and secure payment checks are confirmed.");
          section.append(intro);
          const options=key==="utility"?[
            ["Electricity payment","Prepaid and postpaid electricity tokens and bill payments."],
            ["Cable TV","DStv, GOtv and StarTimes subscriptions."]
          ]:[
            ["Education PINs","JAMB, WAEC and NECO examination PINs."]
          ];
          options.forEach(([name,description])=>{
            const item=make("article",{class:"customer-category-service"});
            const copy=make("div");
            copy.append(make("strong",{},name),make("small",{},description));
            const status=make("span",{class:"customer-category-status"},"Coming soon");
            item.append(copy,status);section.append(item);
          });
          const note=make("p",{class:"customer-category-note","role":"status"},"No service request was submitted and no wallet charge was made. Additional products will be added only after checking the existing catalogue to prevent duplicates.");
          section.append(note);d.append(section);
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
              const consentLabel=make("label",{for:consentId},"I confirm I am the identity holder and, if this service is activated, I authorise ARFTECH to securely process only the information required for this service.");
              const fee=make("p",{class:"identity-service-fee"},"Fee confirmation will appear after the live provider price is confirmed.");
              const confirm=make("button",{type:"button",class:"identity-service-confirm",disabled:""},"Confirm consent");
              const note=make("p",{class:"identity-service-note","aria-live":"polite",hidden:""});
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
              confirm.addEventListener("click",()=>{
                if(!consent.checked||item.dataset.priceConfirmed!=="true")return;
                note.textContent="Consent preview confirmed for this screen only. It has not been submitted or stored. Identity submission, provider processing and wallet deductions are still disabled; no identity details were collected and no charge was made.";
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
        if(key==="data"){
          d.addEventListener("close",()=>{
            const regularGrid=document.querySelector("#data-network-catalogues");
            const regularRefresh=document.querySelector("#data-plans-refresh");
            if(regularGrid)regularGrid.hidden=false;
            if(regularRefresh)regularRefresh.hidden=false;
          });
        }
        button.addEventListener("click",()=>{
          d.showModal();
          if(key==="data"){
            window.arftechPreferSmeData = true;
            document.dispatchEvent(new Event("arftech:sme-data-open"));
            const regularGrid=document.querySelector("#data-network-catalogues");
            const regularRefresh=document.querySelector("#data-plans-refresh");
            if(regularGrid)regularGrid.hidden=true;
            if(regularRefresh)regularRefresh.hidden=true;
            const category=document.querySelector("#data-category-select");
            if(category&&[...category.options].some(option=>option.value==="sme_data")){
              category.value="sme_data";
              category.dispatchEvent(new Event("change",{bubbles:true}));
            }
          }
          if(key==="nin"||key==="bvn")loadIdentityPrices(d,key);
        });
        actions.append(button);
      });
    }
    // The welcome/profile card and wallet summary are grouped in the sticky header.
    // Place service actions after that complete header, never before the profile card.
    const actionAnchor=$(".account-sticky-header")||$("#wallet-hero-wallet")||$(".customer-wallet-strip")||transactions;
    if(actionAnchor&&actionAnchor.nextElementSibling!==actions)actionAnchor.insertAdjacentElement("afterend",actions);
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
