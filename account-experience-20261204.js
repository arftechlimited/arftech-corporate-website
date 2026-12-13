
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
  function enhanceProfile(){
    const form=$("#customer-profile-form"),card=$(".profile-card");
    const edit=$("#profile-edit-toggle"),dialog=$("#customer-profile-dialog");
    if(!form||!card||!edit||!dialog)return;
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
    const save=$("#profile-save");
    if(save)save.textContent="Save changes";
    form.hidden=false;
    if(!edit.dataset.bound){
      edit.dataset.bound="true";
      edit.addEventListener("click",()=>{
        if(!dialog.open)dialog.showModal();
        $("#profile-phone")?.focus();
      });
    }
    const close=$("#close-customer-profile");
    if(close&&!close.dataset.bound){
      close.dataset.bound="true";
      close.addEventListener("click",()=>dialog.close());
    }
    if(!dialog.dataset.bound){
      dialog.dataset.bound="true";
      dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();});
    }
    const note=$("#profile-note");
    if(note&&!note.dataset.observed){
      note.dataset.observed="true";
      new MutationObserver(()=>{
        if(note.dataset.state==="success")dialog.close();
      }).observe(note,{attributes:true,childList:true,characterData:true,subtree:true});
    }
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
    enhanceWalletHistory();enhanceProfile();enhanceWalletAccount();
    const walletObserver=new MutationObserver(enhanceWalletAccount);
    const wallet=$("#wallet");
    if(wallet)walletObserver.observe(wallet,{childList:true,subtree:true});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
