/* ARFTECH Wallet activity: two-item overview with a complete searchable history dialog. */
(() => {
  const $=(selector,root=document)=>root.querySelector(selector);
  const make=(tag,attrs={},text="")=>{const el=document.createElement(tag);Object.entries(attrs).forEach(([key,value])=>el.setAttribute(key,value));if(text)el.textContent=text;return el;};
  function installStyles(){
    if($("#my-activity-polish"))return;
    const style=make("style",{id:"my-activity-polish"});
    style.textContent=`
      .wallet-recent-panel{margin:18px 0 0;padding:16px;border:1px solid var(--dash-line,#dfe8e1);border-radius:15px;background:var(--dash-card,#fff)}
      .wallet-recent-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
      .wallet-recent-head h3{margin:0;font-size:.98rem}
      .wallet-recent-head p{margin:4px 0 0;color:var(--dash-muted,#718078);font-size:.75rem}
      .wallet-recent-view{flex:0 0 auto;border:0;border-radius:9px;padding:9px 12px;background:#176b43;color:#fff;font:inherit;font-size:.76rem;font-weight:750;cursor:pointer}
      .wallet-recent-list{display:grid;gap:8px}
      .wallet-recent-list .account-order{margin:0;padding:11px 12px;border:1px solid #e7eee8;border-radius:11px;background:#fbfdfb;cursor:pointer}
      .wallet-recent-list .account-order-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
      .wallet-recent-list .account-order-head strong:first-child{font-size:.82rem}
      .wallet-recent-list .account-order-head strong:last-child{font-size:.86rem;white-space:nowrap}
      .wallet-recent-list .account-order p{margin:5px 0 0;color:#718078;font-size:.72rem}
      .wallet-recent-empty{padding:13px;border-radius:10px;background:#f7faf7;color:#68786e;font-size:.8rem}
      .my-activity-dialog{width:min(760px,calc(100% - 20px));max-width:760px;max-height:90dvh;overflow:auto;padding:0;border:1px solid var(--dash-line,#dfe8e1);border-radius:18px;background:var(--dash-card,#fff);color:var(--dash-text,#17221b);box-shadow:0 24px 80px #06180e38}
      .my-activity-dialog::backdrop{background:#07170dcc;backdrop-filter:blur(3px)}
      .my-activity-head{position:sticky;top:0;z-index:4;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:20px;background:var(--dash-card,#fff);border-bottom:1px solid var(--dash-line,#e4ebe5)}
      .my-activity-head h2{margin:4px 0;font-size:1.2rem}
      .my-activity-head p{margin:0;color:var(--dash-muted,#718078);font-size:.78rem}
      .my-activity-body{padding:16px}
      .my-activity-body #wallet-transactions{display:grid;gap:9px}
      .my-activity-body #wallet-transactions .account-order{margin:0;padding:13px;border:1px solid #e3ebe5;border-radius:12px;background:var(--dash-card,#fff)}
      .my-activity-body #wallet-transactions .account-order-head{display:flex;justify-content:space-between;gap:12px}
      .my-activity-body #wallet-transactions .account-order-head strong:first-child{font-size:.86rem}
      .my-activity-body #wallet-transactions .account-order-head strong:last-child{font-size:.9rem;white-space:nowrap}
      .my-activity-body #wallet-transactions .account-order p{margin:6px 0 0;color:var(--dash-muted,#718078);font-size:.75rem}
      .my-activity-body #wallet-history-tools{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:8px;margin:0 0 13px}
      .my-activity-body #wallet-history-tools input,.my-activity-body #wallet-history-tools select{min-width:0;width:100%;padding:10px;border:1px solid var(--dash-line,#dfe8e1);border-radius:9px;background:var(--dash-bg,#fff);color:inherit;font:inherit;font-size:.78rem}
      @media(max-width:560px){.wallet-recent-panel{padding:12px}.wallet-recent-head{align-items:flex-start}.wallet-recent-view{padding:8px 9px;font-size:.7rem}.my-activity-body #wallet-history-tools{grid-template-columns:1fr 1fr}.my-activity-body #wallet-history-tools input{grid-column:1/-1}}
    `;
    document.head.append(style);
  }
  function init(){
    const wallet=$("#wallet"),account=$("#wallet-account-panel");
    const list=$("#wallet-transactions");
    if(!wallet||!account||!list)return false;
    installStyles();
    let panel=$("#wallet-recent-panel");
    if(!panel){
      panel=make("section",{id:"wallet-recent-panel",class:"wallet-recent-panel","aria-label":"Recent wallet transactions"});
      const head=make("div",{class:"wallet-recent-head"});
      const title=make("div");
      title.append(make("h3",{},"Recent transactions"),make("p",{},"Your two latest wallet activities."));
      const view=make("button",{type:"button",class:"wallet-recent-view","aria-haspopup":"dialog"},"View all transactions");
      head.append(title,view);
      const preview=make("div",{id:"wallet-recent-list",class:"wallet-recent-list","aria-live":"polite"});
      panel.append(head,preview);
      const anchor=$("#wallet-account-panel")||account;
      anchor.insertAdjacentElement("afterend",panel);
      view.addEventListener("click",()=>drawer.showModal());
    }
    let drawer=$("#my-activity-dialog");
    if(!drawer){
      drawer=make("dialog",{id:"my-activity-dialog",class:"my-activity-dialog","aria-labelledby":"my-activity-title"});
      const head=make("header",{class:"my-activity-head"});
      const title=make("div");
      title.append(make("span",{class:"dash-eyebrow"},"ARFTECH WALLET"),make("h2",{id:"my-activity-title"},"Transaction history"),make("p",{},"Search, filter and review your complete wallet activity."));
      const close=make("button",{type:"button",class:"my-activity-close","aria-label":"Close transaction history"},"×");
      close.addEventListener("click",()=>drawer.close());
      head.append(title,close);
      const body=make("div",{class:"my-activity-body"});
      const tools=$("#wallet-history-tools");
      if(tools)body.append(tools);
      body.append(list);
      drawer.append(head,body);
      drawer.addEventListener("click",event=>{if(event.target===drawer)drawer.close();});
      document.body.append(drawer);
      list.addEventListener("click",event=>{
        const card=event.target.closest(".account-order");
        if(card)showDetail(card);
      });
    }
    const preview=$("#wallet-recent-list");
    const renderPreview=()=>{
      if(!preview)return;
      preview.replaceChildren();
      const cards=[...list.querySelectorAll(":scope > .account-order")].slice(0,2);
      if(!cards.length){
        const empty=list.querySelector(".dash-empty");
        preview.append(make("div",{class:"wallet-recent-empty"},empty?.textContent.trim()||"Your recent wallet transactions will appear here."));
        return;
      }
      cards.forEach(card=>{
        const copy=card.cloneNode(true);
        copy.addEventListener("click",()=>{drawer.showModal();showDetail(card);});
        preview.append(copy);
      });
    };
    if(!list.dataset.previewObserver){
      list.dataset.previewObserver="true";
      new MutationObserver(renderPreview).observe(list,{childList:true,subtree:true,characterData:true});
    }
    renderPreview();
    let more=$("#wallet-history-load-more");
    if(!more){
      more=make("button",{id:"wallet-history-load-more",type:"button"},"Load older transactions");
      more.style.cssText="display:none;width:100%;min-height:46px;margin:12px 0 0;padding:10px 14px;border:1px solid #dce7df;border-radius:10px;background:#fff;color:#176b43;font:inherit;font-size:.84rem;font-weight:750;cursor:pointer";
      list.insertAdjacentElement("afterend",more);
      more.addEventListener("click",async()=>{
        const offset=Number(list.dataset.historyOffset||list.querySelectorAll(":scope > .account-order").length||0);
        more.disabled=true;more.textContent="Loading…";
        try{
          const result=await customerRequest("/api/customer/wallet?limit=20&offset="+encodeURIComponent(offset));
          const items=Array.isArray(result?.transactions)?result.transactions:[];
          items.forEach(tx=>{
            const card=make("article",{class:"account-order"});
            const head=make("div",{class:"account-order-head"});
            const typeLabels={funding:"Wallet funding",service_purchase:"Service purchase",store_purchase:"Store purchase",adjustment:"Wallet adjustment",airtime_purchase:"Airtime purchase",data_purchase:"Data purchase"};
            const statusKey=String(tx.status||"pending").toLowerCase();
            const statusLabels={posted:"Completed",pending:tx.direction==="debit"?"Reserved — processing":"Awaiting confirmation",failed:"Failed",reversed:"Reversed"};
            const title=make("strong",{},typeLabels[String(tx.transaction_type||"").toLowerCase()]||String(tx.transaction_type||"Wallet activity").replaceAll("_"," "));
            const amount=make("strong");
            const amountValue=money(Number(tx.amount_kobo||0)/100,tx.currency||"NGN");
            amount.textContent=statusKey==="failed"&&tx.direction==="debit"?"Not charged · "+amountValue:statusKey==="reversed"&&tx.direction==="debit"?"Returned +"+amountValue:(tx.direction==="credit"?"+":"−")+amountValue;
            head.append(title,amount);
            const meta=make("p",{},[statusLabels[statusKey]||statusKey.replaceAll("_"," "),tx.created_at?new Date(tx.created_at).toLocaleString():""].filter(Boolean).join(" · "));
            card.append(head,meta);
            const metadata=tx.metadata&&typeof tx.metadata==="object"?tx.metadata:{};
            const reference=String(metadata.request_id||tx.external_reference||"").trim();
            if(reference)card.append(make("p",{class:"account-order-reference"},"Reference: "+reference));
            if(statusKey==="pending"&&tx.direction==="debit")card.append(make("p",{},"This amount is reserved and is not yet a completed payment."));
            list.append(card);
          });
          list.dataset.historyOffset=String(offset+items.length);
          list.dataset.historyHasMore=String(result?.transaction_history?.has_more===true);
          renderPreview();
        }catch(error){
          more.textContent=error?.message||"Could not load older transactions. Try again.";
          more.disabled=false;
          return;
        }
        more.disabled=false;
        more.textContent="Load older transactions";
        more.style.display=list.dataset.historyHasMore==="true"?"block":"none";
      });
    }
    more.style.display=list.dataset.historyHasMore==="true"?"block":"none";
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
    const referenceLine=card.querySelector(".account-order-reference");
    const reference=String(referenceLine?.textContent||"").replace(/^Reference:\s*/i,"").trim();
    const rows=[["Description",strongs[0]?.textContent||"Wallet transaction"],["Amount",strongs[1]?.textContent||"—"],["Status",meta?.textContent.split(" · ")[0]||"—"],["Date",meta?.textContent.split(" · ").slice(1).join(" · ")||"—"]];
    if(reference)rows.push(["Support reference",reference]);
    detail.append(heading);
    const dl=make("dl",{class:"transaction-detail-list"});
    rows.forEach(([term,value])=>dl.append(make("dt",{},term),make("dd",{},value)));
    detail.append(dl);
    if(reference){
      const copy=make("button",{type:"button",class:"account-action"},"Copy support reference");
      copy.style.cssText="min-height:44px;padding:10px 14px;border:1px solid #dce7df;border-radius:10px;background:#f4faf5;color:#176b43;font:inherit;font-size:.82rem;font-weight:750;cursor:pointer";
      copy.addEventListener("click",async()=>{
        try{
          if(!navigator.clipboard?.writeText)throw new Error("clipboard_unavailable");
          await navigator.clipboard.writeText(reference);
          copy.textContent="Reference copied";
        }catch{
          copy.textContent="Copy unavailable on this device";
        }
      });
      detail.append(copy);
    }
    detail.append(make("p",{class:"transaction-detail-footnote"},"This view is read-only. It does not change your wallet or transaction status."));
    detail.showModal();
  }
  let attempts=0;
  const timer=setInterval(()=>{attempts++;if(init()||attempts>=40)clearInterval(timer);},250);
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();