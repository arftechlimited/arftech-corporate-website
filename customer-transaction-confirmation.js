const money = value => "₦" + (Number(value || 0) / 100).toLocaleString("en-NG", {minimumFractionDigits:2,maximumFractionDigits:2});
let dialog;
function ensureDialog() {
  if (dialog?.isConnected) return dialog;
  dialog = document.createElement("dialog");
  dialog.id = "arftech-transaction-confirmation";
  dialog.setAttribute("aria-labelledby","arftech-confirmation-title");
  dialog.style.cssText = "width:min(92vw,480px);border:1px solid #244d38;border-radius:20px;padding:26px;background:#101713;color:#f4fff7;box-shadow:0 24px 80px #0009";
  dialog.innerHTML = '<div style="text-align:center"><div data-confirm-icon style="margin:0 auto 14px;width:58px;height:58px;border-radius:50%;display:grid;place-items:center;background:#153d28;color:#7df0a5;font-size:30px">✓</div><p style="color:#86d9a1;font-size:12px;letter-spacing:.14em;font-weight:700">ARFTECH DIGITAL SERVICE</p><h2 id="arftech-confirmation-title" style="font-size:25px;margin:8px 0 6px">Purchase successful</h2><p data-confirm-thanks style="color:#d0dfd4;margin:0 0 18px">Thank you for choosing ArfDigital Service. We appreciate your patronage.</p></div><div data-confirm-details style="border:1px solid #294233;border-radius:12px;padding:14px;display:grid;gap:10px"></div><p data-confirm-email style="font-size:13px;color:#b7cbbd;margin:14px 0">Your transaction receipt is being prepared for email.</p><button type="button" data-confirm-close style="width:100%;padding:13px;border:0;border-radius:10px;background:#80e6a2;color:#07140c;font-weight:700">Continue to services</button>';
  dialog.addEventListener("click",event=>{if(event.target===dialog||event.target.closest("[data-confirm-close]"))dialog.close();});
  document.body.append(dialog);
  return dialog;
}
export function showTransactionConfirmation({service,network,recipient,amount,reference,requestId,description}) {
  const el=ensureDialog(), details=el.querySelector("[data-confirm-details]");
  const rows=[["Service",service],["Network",network],["Recipient",recipient],["Amount",money(Number(amount)*100)],["Transaction reference",reference],["Request ID",requestId],["Status","Successful"]];
  if(description) rows.splice(3,0,["Details",description]);
  details.replaceChildren(...rows.filter(([,v])=>v!==undefined&&v!==null&&String(v)!=="").map(([label,value])=>{
    const row=document.createElement("div");row.style.cssText="display:flex;justify-content:space-between;gap:14px;font-size:13px";
    const a=document.createElement("span");a.style.color="#a9c0b0";a.textContent=label;
    const b=document.createElement("strong");b.style.textAlign="right";b.style.overflowWrap="anywhere";b.textContent=String(value);
    row.append(a,b);return row;
  }));
  el.querySelector("[data-confirm-title]")?.remove();
  el.querySelector("#arftech-confirmation-title").textContent=service+" successful";
  el.querySelector("[data-confirm-email]").textContent="Your transaction has been verified. An email receipt is being processed for your registered email address.";
  if(!el.open)el.showModal();
}
