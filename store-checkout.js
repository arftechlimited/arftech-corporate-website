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
'<label class="full">Email address <span>(optional)</span><input name="email" type="email" autocomplete="email" maxlength="160"></label></div></section>',
'<section class="store-checkout-section"><h3>Delivery method</h3><div class="store-checkout-choice">',
'<label><input type="radio" name="deliveryMethod" value="delivery" checked> Deliver to my address</label>',
'<label><input type="radio" name="deliveryMethod" value="pickup"> Arrange collection</label></div>',
'<div class="store-checkout-grid" id="checkout-address-fields">',
'<label class="full">Street address<input name="address" autocomplete="street-address" required maxlength="220"></label>',
'<label>City / town<input name="city" autocomplete="address-level2" required maxlength="100"></label>',
'<label>State<input name="state" autocomplete="address-level1" required maxlength="100"></label>',
'<label>Postcode <span>(optional)</span><input name="postcode" autocomplete="postal-code" maxlength="16"></label>',
'<label>Delivery instructions <span>(optional)</span><input name="deliveryNote" maxlength="220" placeholder="Landmark or directions"></label></div></section>',
'<section class="store-checkout-section"><h3>Payment preference</h3><div class="store-checkout-choice">',
'<label><input type="radio" name="paymentMethod" value="wallet" checked> ARFTECH Wallet</label>',
'<label><input type="radio" name="paymentMethod" value="paystack"> Pay online</label></div>',
'<p class="store-checkout-note">Choose your preferred method. No payment is initiated at this stage.</p></section>',
'<div class="store-checkout-total" id="checkout-total"></div>',
'<div class="store-checkout-actions"><button class="store-checkout-secondary" type="button" data-checkout-close>Cancel</button><button class="store-checkout-review" type="submit">Review order →</button></div>',
'<p class="store-checkout-feedback" id="checkout-feedback" role="status" aria-live="polite"></p></form>',
'<section class="store-checkout-review-panel" id="checkout-review-panel" hidden><h3>Review your order</h3><div id="checkout-review-content"></div>',
'<p class="store-checkout-note">Checkout is not yet connected to the secure order and payment service. This review stays on this device; your details are not submitted or stored and your wallet will not be charged.</p>',
'<button class="store-checkout-review" type="button" disabled>Place order — not yet enabled</button></section>'
].join("");
document.body.append(dialog);
let current=null,quantity=1;
const form=dialog.querySelector("#checkout-details-form"), addressFields=dialog.querySelector("#checkout-address-fields"), reviewPanel=dialog.querySelector("#checkout-review-panel");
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
 current={name:item.name,id:item.id,price:price,stock:stock};quantity=1;form.reset();
 form.querySelectorAll('input[name="deliveryMethod"]').forEach(i=>i.dispatchEvent(new Event("change")));
 reviewPanel.hidden=true;dialog.querySelector("#checkout-feedback").textContent="";
 dialog.querySelector(".store-checkout-steps").innerHTML="<span class='active'>1. Details</span><span>2. Review</span><span>3. Payment</span>";
 dialog.querySelector("#checkout-product").innerHTML='<div><strong>'+safe(current.name)+'</strong><span>Available stock: '+stock+'</span></div><label>Quantity<input id="checkout-quantity" type="number" min="1" max="'+stock+'" value="1" inputmode="numeric"></label><strong>'+money(price)+' each</strong>';
 dialog.querySelector("#checkout-quantity").addEventListener("input",updateTotal);updateTotal();dialog.showModal();
}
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
 '<dt>Payment preference</dt><dd>'+(values.get("paymentMethod")==="wallet"?"ARFTECH Wallet":"Pay online")+'</dd>'+
 '<dt>Product subtotal</dt><dd>'+money(current.price*quantity)+'</dd><dt>Delivery fee</dt><dd>To be confirmed</dd></dl>';
 reviewPanel.hidden=false;
 dialog.querySelector(".store-checkout-steps").innerHTML="<span>1. Details ✓</span><span class='active'>2. Review</span><span>3. Payment</span>";
 dialog.querySelector("#checkout-feedback").textContent="Review prepared. Nothing has been sent or charged.";
 reviewPanel.scrollIntoView({behavior:"smooth",block:"nearest"});
});
root.addEventListener("click",event=>{
 const button=event.target.closest("[data-checkout-id]");if(!button||button.disabled)return;
 open({id:button.dataset.checkoutId,name:button.dataset.checkoutName,price:button.dataset.checkoutPrice,stock:button.dataset.checkoutStock});
});
})();