/* ARFTECH My Activity: compact dashboard entry and transaction detail drawer. */
(() => {
  const $=(selector,root=document)=>root.querySelector(selector);
  const make=(tag,attrs={},text="")=>{const el=document.createElement(tag);Object.entries(attrs).forEach(([key,value])=>el.setAttribute(key,value));if(text)el.textContent=text;return el;};
  function init(){
    const wallet=$("#wallet"),account=$("#wallet-account-panel"),strip=$(".customer-wallet-strip");
    if(!wallet||!account||!strip)return false;
    let open=$("#open-my-activity");
    if(!open){
      open=make("button",{id:"open-my-activity",type:"button",class:"my-activity-launch","aria-haspopup":"dialog","aria-controls":"my-activity-dialog"});
      open.append(make("span",{class:"my-activity-symbol","aria-hidden":"true"},"↗"),make("span",{class:"my-activity-copy"}));
      $(".my-activity-copy",open).append(make("strong",{},"My Activity"),make("small",{},"Search and review wallet transactions"));
      account.insertAdjacentElement("afterend",open);
    }
    let drawer=$("#my-activity-dialog");
    if(!drawer){
      drawer=make("dialog",{id:"my-activity-dialog",class:"my-activity-dialog","aria-labelledby":"my-activity-title"});
      const head=make("header",{class:"my-activity-head"});
      const title=make("div");
      title.append(make("span",{class:"dash-eyebrow"},"ARFTECH WALLET"),make("h2",{id:"my-activity-title"},"My Activity"),make("p",{},"Your wallet transactions, in one clear view."));
      const close=make("button",{type:"button",class:"my-activity-close","aria-label":"Close activity"},"×");
      close.addEventListener("click",()=>drawer.close());
      head.append(title,close);
      const body=make("div",{class:"my-activity-body"});
      const tools=$("#wallet-history-tools"),list=$("#wallet-transactions");
      if(tools)body.append(tools);
      if(list)body.append(list);
      drawer.append(head,body);
      drawer.addEventListener("click",event=>{if(event.target===drawer)drawer.close();});
      document.body.append(drawer);
      open.addEventListener("click",()=>drawer.showModal());
      if(list&&!list.dataset.detailReady){
        list.dataset.detailReady="true";
        list.addEventListener("click",event=>{
          const card=event.target.closest(".account-order");
          if(!card||card.closest("#customer-transaction-detail"))return;
          showDetail(card);
        });
      }
    }
    return true;
  }
  function showDetail(card){
    let detail=$("#customer-transaction-detail");
    if(!detail){
      detail=make("dialog",{id:"customer-transaction-detail",class:"customer-transaction-detail","aria-labelledby":"transaction-detail-title"});
      document.body.append(detail);
      detail.addEventListener("click",event=>{if(event.target===detail)detail.close();});
    }
    detail.replaceChildren();
    const heading=make("div",{class:"transaction-detail-head"});
    const label=make("div");
    label.append(make("span",{class:"dash-eyebrow"},"TRANSACTION DETAILS"),make("h3",{id:"transaction-detail-title"},"Wallet transaction"));
    const close=make("button",{type:"button",class:"my-activity-close","aria-label":"Close transaction details"},"×");
    close.addEventListener("click",()=>detail.close());
    heading.append(label,close);
    const strongs=[...card.querySelectorAll(".account-order-head strong")];
    const meta=card.querySelector(".account-order-head + p");
    const rows=[
      ["Description",strongs[0]?.textContent||"Wallet transaction"],
      ["Amount",strongs[1]?.textContent||"—"],
      ["Status",meta?.textContent.split(" · ")[0]||"—"],
      ["Date",meta?.textContent.split(" · ").slice(1).join(" · ")||"—"]
    ];
    detail.append(heading);
    const list=make("dl",{class:"transaction-detail-list"});
    rows.forEach(([term,value])=>{list.append(make("dt",{},term),make("dd",{},value));});
    detail.append(list,make("p",{class:"transaction-detail-footnote"},"This view is read-only. It does not change your wallet or transaction status."));
    detail.showModal();
  }
  let attempts=0;
  const timer=setInterval(()=>{attempts++;if(init()||attempts>=40)clearInterval(timer);},250);
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();