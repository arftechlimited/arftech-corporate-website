(() => {
  const apiBase = document.querySelector('meta[name="arftech-api-base"]')?.content?.replace(/\/$/, "");
  const message = document.getElementById("wallet-message");
  const content = document.getElementById("wallet-content");
  const balance = document.getElementById("wallet-balance");
  const state = document.getElementById("wallet-state");
  const transactions = document.getElementById("wallet-transactions");
  const money = kobo => new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN"}).format(Number(kobo)/100);
  function showMessage(text,error=false){message.textContent=text;message.classList.toggle("error",error);}
  async function api(path){
    const response = await fetch(apiBase + "/customer" + path,{credentials:"include",headers:{Accept:"application/json"}});
    const body = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(response.status===401?"Please sign in to view your wallet.":body.error||"Wallet information is temporarily unavailable.");
    return body;
  }
  function renderTransactions(items){
    transactions.replaceChildren();
    if(!items.length){const empty=document.createElement("p");empty.className="wallet-empty";empty.textContent="No wallet transactions yet.";transactions.append(empty);return;}
    for(const item of items){
      const row=document.createElement("article");row.className="wallet-transaction";
      const details=document.createElement("div");
      const title=document.createElement("strong");title.textContent=item.description||item.entry_type;
      const meta=document.createElement("small");meta.textContent=new Date(item.created_at).toLocaleString("en-NG")+" · Ref: "+item.reference;
      details.append(title,meta);
      const amount=document.createElement("div");amount.className="wallet-amount "+item.entry_type;
      amount.textContent=(item.entry_type==="debit"?"−":"+")+money(item.amount_kobo);
      row.append(details,amount);transactions.append(row);
    }
  }
  async function load(){
    showMessage("Loading your secure wallet…");
    try{
      await api("/me");
      const [wallet,history]=await Promise.all([api("/wallet"),api("/wallet/transactions?limit=30")]);
      balance.textContent=money(wallet.wallet.balanceKobo);
      state.textContent=wallet.wallet.status;
      renderTransactions(history.transactions||[]);
      content.hidden=false;message.textContent="";
    }catch(error){
      content.hidden=true;showMessage(error.message,true);
      if(error.message.includes("sign in")) setTimeout(()=>{location.href="customer-account.html";},1200);
    }
  }
  document.getElementById("refresh-wallet").addEventListener("click",load);
  document.getElementById("wallet-fund-form").addEventListener("submit",async event=>{
    event.preventDefault();
    const button=event.currentTarget.querySelector('button[type="submit"]');
    const amount=Number(document.getElementById("fund-amount").value);
    if(!Number.isSafeInteger(amount)||amount<100||amount>50000){showMessage("Enter an amount between ₦100 and ₦50,000.",true);return;}
    button.disabled=true;button.textContent="Connecting to Paystack…";
    try{
      const response=await fetch(apiBase+"/customer/wallet/fund/initialize",{
        method:"POST",credentials:"include",headers:{"Accept":"application/json","Content-Type":"application/json"},
        body:JSON.stringify({amountKobo:amount*100})
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(response.status===401?"Please sign in again before funding.":body.error||"Could not start Paystack checkout.");
      if(!body.authorizationUrl||!body.authorizationUrl.startsWith("https://checkout.paystack.com/"))throw new Error("Paystack returned an invalid checkout address.");
      location.assign(body.authorizationUrl);
    }catch(error){showMessage(error.message,true);button.disabled=false;button.textContent="Continue to secure Paystack checkout";}
  });
  async function verifyReturn(){
    const params=new URLSearchParams(location.search);
    const reference=params.get("reference")||params.get("trxref");
    if(!reference)return;
    try{
      showMessage("Confirming your Paystack payment securely…");
      const response=await fetch(apiBase+"/customer/wallet/fund/verify",{
        method:"POST",credentials:"include",headers:{"Accept":"application/json","Content-Type":"application/json"},
        body:JSON.stringify({reference})
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(body.error||"Payment is not yet confirmed. Your wallet will update when Paystack verification completes.");
      history.replaceState({},"",location.pathname);
      showMessage("Payment verified. Your wallet balance has been updated.");
    }catch(error){showMessage(error.message,true);}
    await load();
  }
  if(apiBase) load().then(verifyReturn); else showMessage("The customer account service is not configured.",true);
})();