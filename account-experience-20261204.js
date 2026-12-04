
/* ARFTECH customer experience refinement — presentation only; no wallet writes */
(() => {
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const make = (tag, attrs={}, text="") => {
    const node=document.createElement(tag);
    Object.entries(attrs).forEach(([key,value])=>node.setAttribute(key,value));
    if(text) node.textContent=text;
    return node;
  };
  function enhanceWalletHistory(){
    const list=$("#wallet-transactions");
    if(!list || $("#wallet-history-tools")) return;
    const tools=make("div",{id:"wallet-history-tools",class:"wallet-history-tools","aria-label":"Filter wallet transactions"});
    const search=make("input",{type:"search",placeholder:"Search transactions", "aria-label":"Search transactions"});
    const type=make("select",{"aria-label":"Transaction type"});
    [["all","All activity"],["credit","Money in"],["debit","Money out"]].forEach(([v,l])=>type.add(new Option(l,v)));
    const status=make("select",{"aria-label":"Transaction status"});
    [["all","All statuses"],["posted","Completed"],["pending","Pending"],["failed","Failed"],["reversed","Reversed"]].forEach(([v,l])=>status.add(new Option(l,v)));
    tools.append(search,type,status);
    list.before(tools);
    const apply=()=>{
      const q=search.value.trim().toLowerCase();
      $$(".account-order",list).forEach(card=>{
        const content=card.textContent.toLowerCase();
        const amount=$("strong:last-child",card)?.textContent||"";
        const meta=$("p",card)?.textContent.toLowerCase()||"";
        const direction=amount.trim().startsWith("+")?"credit":"debit";
        const state=["posted","pending","failed","reversed"].find(x=>meta.includes(x))||"";
        card.hidden=!!((q&&!content.includes(q))||(type.value!=="all"&&type.value!==direction)||(status.value!=="all"&&status.value!==state));
      });
    };
    [search,type,status].forEach(control=>control.addEventListener("input",apply));
    new MutationObserver(apply).observe(list,{childList:true,subtree:true});
  }
  function enhanceDataCatalogue(){
    const grid=$("#data-network-catalogues");
    if(!grid || $("#data-smart-tools")) return;
    const tools=make("div",{id:"data-smart-tools",class:"data-smart-tools","aria-label":"Find and filter data bundles"});
    const network=make("select",{"aria-label":"Filter by network"});
    [["all","All networks"],["MTN","MTN"],["Airtel","Airtel"],["Glo","Glo"],["9mobile","9mobile"]].forEach(([v,l])=>network.add(new Option(l,v)));
    const category=make("select",{"aria-label":"Filter by bundle validity"});
    [["all","All validity"],["daily","Daily"],["weekly","Weekly"],["monthly","Monthly"],["night","Night plans"],["social","Social plans"]].forEach(([v,l])=>category.add(new Option(l,v)));
    const search=make("input",{type:"search",class:"data-search",placeholder:"Search data size, plan or price","aria-label":"Search data plans"});
    const sort=make("select",{"aria-label":"Sort plans"});
    [["default","Recommended order"],["low","Price: low to high"],["high","Price: high to low"]].forEach(([v,l])=>sort.add(new Option(l,v)));
    tools.append(network,category,search,sort);
    grid.before(tools);
    const apply=()=>{
      const q=search.value.trim().toLowerCase();
      $$(".data-network-card",grid).forEach(card=>{
        const heading=$("strong",card)?.textContent||"";
        const showNetwork=network.value==="all"||heading.toLowerCase().includes(network.value.toLowerCase());
        card.hidden=!showNetwork;
        const list=$(".data-plan-list",card);
        if(!list)return;
        const items=$(".data-plan-item",list);
        items.forEach((item,index)=>{
          if(item.dataset.originalOrder===undefined)item.dataset.originalOrder=String(index);
          const label=item.textContent.toLowerCase();
          const validity=category.value==="all"
            ||(category.value==="daily"&&/daily|1 day|24 hour/.test(label))
            ||(category.value==="weekly"&&/weekly|7 day|14 day/.test(label))
            ||(category.value==="monthly"&&/monthly|30 day|4 week/.test(label))
            ||(category.value==="night"&&/night|midnight/.test(label))
            ||(category.value==="social"&&/social|whatsapp|instagram|tiktok|facebook/.test(label));
          item.hidden=!!((q&&!label.includes(q))||!validity);
        });
        const price=node=>Number((node.querySelector(".data-plan-price")?.textContent||"").replace(/[^0-9.]/g,""))||0;
        const ordered=[...items].sort((a,b)=>sort.value==="low"?price(a)-price(b):sort.value==="high"?price(b)-price(a):Number(a.dataset.originalOrder)-Number(b.dataset.originalOrder));
        if(ordered.some((item,index)=>item!==items[index]))ordered.forEach(item=>list.append(item));
      });
      const planSelect=$("#data-plan-select");
      if(planSelect){
        [...planSelect.options].forEach(option=>{
          if(!option.value){option.hidden=false;return;}
          const label=option.textContent.toLowerCase();
          const networkMatch=network.value==="all"||label.includes(network.value.toLowerCase());
          const searchMatch=!q||label.includes(q);
          const categoryMatch=category.value==="all"
            ||(category.value==="daily"&&/daily|1 day|24 hour/.test(label))
            ||(category.value==="weekly"&&/weekly|7 day|14 day/.test(label))
            ||(category.value==="monthly"&&/monthly|30 day|4 week/.test(label))
            ||(category.value==="night"&&/night|midnight/.test(label))
            ||(category.value==="social"&&/social|whatsapp|instagram|tiktok|facebook/.test(label));
          option.hidden=!(networkMatch&&searchMatch&&categoryMatch);
        });
      }
    };
    [network,category,search,sort].forEach(control=>control.addEventListener("input",apply));
    new MutationObserver(apply).observe(grid,{childList:true,subtree:true});
  }
  function enhanceProfile(){
    const form=$("#customer-profile-form"),card=$(".profile-card");
    if(!form||!card||$("#profile-edit-toggle"))return;
    const country=$("#profile-country");
    if(country && country.tagName==="INPUT"){
      const select=make("select",{id:"profile-country",name:"country_code","aria-label":"Country"});
      [["NG","Nigeria"],["GH","Ghana"],["KE","Kenya"],["ZA","South Africa"],["GB","United Kingdom"],["US","United States"]].forEach(([v,l])=>select.add(new Option(l+" ("+v+")",v)));
      select.value=(country.value||"NG").toUpperCase();
      country.replaceWith(select);
    }
    const currency=$("#profile-currency");
    if(currency){currency.value="NGN";currency.disabled=true;currency.setAttribute("aria-label","Wallet currency: Nigerian naira");}
    const currencyLabel=$('label[for="profile-currency"]');
    if(currencyLabel)currencyLabel.hidden=true;
    if(currency)currency.hidden=true;
    const edit=make("button",{id:"profile-edit-toggle",type:"button"},"Edit profile");
    card.append(edit);
    const actions=make("div",{id:"profile-actions"});
    const cancel=make("button",{id:"profile-cancel",type:"button"},"Cancel");
    const save=$("#profile-save");
    if(save){save.textContent="Save changes";actions.append(save,cancel);}
    form.append(actions);
    form.hidden=true;
    let snapshot="";
    edit.addEventListener("click",()=>{
      snapshot=JSON.stringify({phone:$("#profile-phone")?.value||"",country:$("#profile-country")?.value||"NG"});
      form.hidden=false;edit.hidden=true;$("#profile-phone")?.focus();
    });
    cancel.addEventListener("click",()=>{
      try{const old=JSON.parse(snapshot);$("#profile-phone").value=old.phone;$("#profile-country").value=old.country;}catch{}
      form.hidden=true;edit.hidden=false;
    });
    const note=$("#profile-note");
    if(note)new MutationObserver(()=>{
      if(note.dataset.state==="success"){form.hidden=true;edit.hidden=false;}
    }).observe(note,{attributes:true,childList:true,characterData:true,subtree:true});
  }
  function enhanceWalletAccount(){
    const panel=$("#wallet-account-panel");
    if(!panel)return;
    panel.setAttribute("aria-label","Dedicated bank account details");
    const paragraphs=$$("p",panel);
    paragraphs.forEach(p=>{if(p.textContent.includes("Account number"))p.setAttribute("data-account-number","true");});
  }
  function init(){
    // The overview is intentionally kept concise; detailed records have one home.
    $(".welcome-report")?.remove();
    const activity=$("#wallet-transaction-count")?.closest(".dash-stat");
    activity?.remove();
    enhanceWalletHistory();enhanceDataCatalogue();enhanceProfile();enhanceWalletAccount();
    const walletObserver=new MutationObserver(enhanceWalletAccount);
    const wallet=$("#wallet");
    if(wallet)walletObserver.observe(wallet,{childList:true,subtree:true});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
