(() => {
"use strict";
const root=document.querySelector("#store-products"); if(!root)return;
const money=n=>"₦"+Number(n||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});
const safe=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dialog=document.createElement("dialog"); dialog.className="store-checkout-dialog"; dialog.setAttribute("aria-labelledby","store-checkout-title");
dialog.innerHTML=[
'<div class="store-checkout-head"><div><div class="section-kicker">ARFTECH / UNIQUE STORE</div><h2 id="store-checkout-title">Complete your <em>order.</em></h2><p>Enter your details, choose delivery and review your order.</p></div><button class="store-checkout-close" type="button" aria-label="Close checkout">×</button></div>',
'<div class="store-checkout-steps"><span class="active">1. Details</span><span>2. Review</span><span>3. Payment</span></div>',
'<div class="store-checkout-product" id="checkout-product"></div>',
'<form id="checkout-details-form">',
'<section class="store-checkout-section"><h3>Customer details</h3><div class="store-checkout-grid">',
'<label>Full name<input name="fullName" autocomplete="name" required maxlength="120"></label>',
'<label>Phone number<input name="phone" type="tel" autocomplete="tel" required maxlength="20" placeholder="08012345678"></label>',
'<label class="full">Email address <span id="checkout-email-requirement">(required for Paystack)</span><input name="email" type="email" autocomplete="email" maxlength="160"></label></div></section>',
'<section class="store-checkout-section"><h3>Delivery method</h3><div class="store-checkout-choice">',
'<label><input type="radio" name="deliveryMethod" value="delivery" checked> Deliver to my address</label>',
'<span>Collection is not available yet. Delivery is the only supported option at checkout.</span></div>',
'<div class="store-checkout-grid" id="checkout-address-fields">',
'<label class="full">Street address<input name="address" autocomplete="street-address" required maxlength="220"></label>',
'<label>City / town<input name="city" autocomplete="address-level2" required maxlength="100"></label>',
'<label>State<select name="state" autocomplete="address-level1" required><option value="">Select state</option>'+['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara'].map(state=>'<option value="'+state+'">'+state+'</option>').join('')+'</select></label>',
'<label>Postcode <span>(optional)</span><input name="postcode" autocomplete="postal-code" maxlength="16"></label>',
'<label>Delivery instructions <span>(optional)</span><input name="deliveryNote" maxlength="220" placeholder="Landmark or directions"></label></div></section>',
'<section class="store-checkout-section"><h3>Payment preference</h3><div class="store-checkout-choice">',
'<label><input type="radio" name="paymentMethod" value="paystack" checked> Pay with Paystack <span>(guest checkout · no account required)</span></label>',
'<label><input type="radio" name="paymentMethod" value="wallet"> ARFTECH Wallet <span>(sign-in required)</span></label></div>',
'<p class="store-checkout-note" id="checkout-payment-note">Pay securely with Paystack as a guest. You do not need an ARFTECH account.</p><a class="store-checkout-wallet-login" id="checkout-wallet-login" href="account.html" hidden>Sign in to use your ARFTECH Wallet ↗</a></section>',
'<div class="store-checkout-total" id="checkout-total"></div>',
'<div class="store-checkout-actions"><button class="store-checkout-secondary" type="button" data-checkout-close>Cancel</button><button class="store-checkout-review" type="submit">Review order →</button></div>',
'<p class="store-checkout-feedback" id="checkout-feedback" role="status" aria-live="polite"></p></form>',
'<section class="store-checkout-review-panel" id="checkout-review-panel" hidden><h3>Review your order</h3><div id="checkout-review-content"></div>',
'<p class="store-checkout-note">Checkout is not yet connected to the secure order and payment service. This review stays on this device; your details are not submitted or stored and your wallet will not be charged.</p>',
'<button class="store-checkout-review" type="button" disabled>Place order — not yet enabled</button></section>'
].join("");
document.body.append(dialog);
let current=null,quantity=1;
const form=dialog.querySelector("#checkout-details-form"), addressFields=dialog.querySelector("#checkout-address-fields"), reviewPanel=dialog.querySelector("#checkout-review-panel"), paymentNote=dialog.querySelector("#checkout-payment-note"), walletLogin=dialog.querySelector("#checkout-wallet-login"), emailInput=form.elements.email;
const close=()=>dialog.close();
dialog.querySelector(".store-checkout-close").addEventListener("click",close);
dialog.querySelector("[data-checkout-close]").addEventListener("click",close);
dialog.addEventListener("click",e=>{if(e.target===dialog)close();});
function updateTotal(){
 const input=dialog.querySelector("#checkout-quantity"), qty=Number(input.value);
 if(!Number.isInteger(qty)||qty<1||qty>current.stock){input.setCustomValidity("Choose a quantity within available stock.");dialog.querySelector("#checkout-total").textContent="Enter a valid quantity.";return false;}
 input.setCustomValidity("");quantity=qty;
 dialog.querySelector("#checkout-total").innerHTML='<span>Product subtotal</span><strong>'+money(current.price*quantity)+'</strong><small>Delivery fee will be confirmed before payment.</small>';
 return true;
}
function open(item){
 const price=Number(item.price),stock=Number(item.stock);
 if(!Number.isFinite(price)||price<=0||!Number.isInteger(stock)||stock<1)return;
 current={name:item.name,id:item.id,price:price,stock:stock};quantity=1;form.reset();updatePaymentChoice();
 form.querySelectorAll('input[name="deliveryMethod"]').forEach(i=>i.dispatchEvent(new Event("change")));
 reviewPanel.hidden=true;dialog.querySelector("#checkout-feedback").textContent="";
 dialog.querySelector(".store-checkout-steps").innerHTML="<span class='active'>1. Details</span><span>2. Review</span><span>3. Payment</span>";
 dialog.querySelector("#checkout-product").innerHTML='<div><strong>'+safe(current.name)+'</strong><span>Available stock: '+stock+'</span></div><label>Quantity<input id="checkout-quantity" type="number" min="1" max="'+stock+'" value="1" inputmode="numeric"></label><strong>'+money(price)+' each</strong>';
 dialog.querySelector("#checkout-quantity").addEventListener("input",updateTotal);updateTotal();dialog.showModal();
}
function updatePaymentChoice(){
 const wallet=form.querySelector('input[name="paymentMethod"]:checked')?.value==="wallet";
 emailInput.required=!wallet;
 dialog.querySelector("#checkout-email-requirement").textContent=wallet?"(optional for wallet checkout)":"(required for Paystack)";
 paymentNote.textContent=wallet?"ARFTECH Wallet is available only after you sign in to your ARFTECH digital account. No wallet balance is used until you confirm payment.":"Pay securely with Paystack as a guest. You do not need an ARFTECH account.";
 walletLogin.hidden=!wallet;
}
form.querySelectorAll('input[name="paymentMethod"]').forEach(input=>input.addEventListener("change",updatePaymentChoice));
updatePaymentChoice();
dialog.querySelectorAll('input[name="deliveryMethod"]').forEach(input=>input.addEventListener("change",()=>{
 const delivery=form.querySelector('input[name="deliveryMethod"]:checked')?.value==="delivery";
 addressFields.hidden=!delivery;["address","city","state"].forEach(name=>{form.elements[name].required=delivery;});
}));
form.addEventListener("submit",event=>{
 event.preventDefault();if(!updateTotal()||!form.reportValidity())return;
 const values=new FormData(form),delivery=values.get("deliveryMethod")==="delivery";
 const destination=delivery?[values.get("address"),values.get("city"),values.get("state"),values.get("postcode")].filter(Boolean).join(", "):"Collection to be arranged";
 dialog.querySelector("#checkout-review-content").innerHTML='<dl>'+
 '<dt>Product</dt><dd>'+safe(current.name)+'</dd><dt>Quantity</dt><dd>'+quantity+'</dd>'+
 '<dt>Customer</dt><dd>'+safe(values.get("fullName"))+'</dd><dt>Phone</dt><dd>'+safe(values.get("phone"))+'</dd>'+
 '<dt>Email</dt><dd>'+safe(values.get("email")||"Not provided")+'</dd><dt>Delivery</dt><dd>'+safe(destination)+'</dd>'+
 '<dt>Payment preference</dt><dd>'+(values.get("paymentMethod")==="wallet"?"ARFTECH Wallet (account sign-in required)":"Paystack (guest checkout; no account required)")+'</dd>'+
 '<dt>Product subtotal</dt><dd>'+money(current.price*quantity)+'</dd><dt>Delivery fee</dt><dd>To be confirmed</dd></dl>';
 reviewPanel.hidden=false;
 dialog.querySelector(".store-checkout-steps").innerHTML="<span>1. Details ✓</span><span class='active'>2. Review</span><span>3. Payment</span>";
 dialog.querySelector("#checkout-feedback").textContent=values.get("paymentMethod")==="wallet"?"Review prepared. Sign in is required for wallet payment; nothing has been sent or charged.":"Review prepared. Guest Paystack payment will be available when secure checkout is connected. Nothing has been sent or charged.";
 reviewPanel.scrollIntoView({behavior:"smooth",block:"nearest"});
});
root.addEventListener("click",event=>{
 const button=event.target.closest("[data-checkout-id]");if(!button||button.disabled)return;
 open({id:button.dataset.checkoutId,name:button.dataset.checkoutName,price:button.dataset.checkoutPrice,stock:button.dataset.checkoutStock});
});
})();