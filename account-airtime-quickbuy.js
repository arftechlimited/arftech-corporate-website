const $airtime = (selector, root=document) => root.querySelector(selector);
const airtimeNetworks = {
  "101": { name:"MTN", logo:"assets/network-logos/mtn.svg" },
  "100": { name:"Airtel", logo:"assets/network-logos/airtel.svg" },
  "102": { name:"Glo", logo:"assets/network-logos/glo.svg" },
  "103": { name:"9mobile", logo:"assets/network-logos/9mobile.svg" },
};
const airtimeForm = $airtime("#airtime-purchase-form");
const optionsOverlay = $airtime("#airtime-options-overlay");
const confirmOverlay = $airtime("#airtime-confirm-overlay");
const hiddenAmount = $airtime("#airtime-amount");
const customAmount = $airtime("#airtime-custom-amount");
const selectedLogo = $airtime("#airtime-selected-logo");
const optionsTitle = $airtime("#airtime-options-title");
const amountButtons = [...document.querySelectorAll("[data-airtime-amount]")];

function setAirtimeAmount(value) {
  hiddenAmount.value = String(value);
  amountButtons.forEach((button) => button.setAttribute("aria-pressed", String(Number(button.dataset.airtimeAmount) === Number(value))));
}
function closeAirtimeOptions() {
  optionsOverlay.hidden = true;
}
document.querySelectorAll('input[name="airtime-network-choice"]').forEach((choice) => {
  choice.addEventListener("change", () => {
    if (!choice.checked) return;
    const network = airtimeNetworks[choice.value];
    if (!network) return;
    $airtime("#airtime-network").value = choice.value;
    selectedLogo.src = network.logo;
    selectedLogo.alt = network.name + " logo";
    optionsTitle.textContent = network.name + " Airtime";
    optionsOverlay.hidden = false;
    customAmount.value = "";
    hiddenAmount.value = "";
    amountButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
    $airtime("#airtime-custom-amount").focus({preventScroll:true});
  });
});
amountButtons.forEach((button) => {
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => {
    customAmount.value = "";
    setAirtimeAmount(button.dataset.airtimeAmount);
  });
});
customAmount.addEventListener("input", () => {
  const value = customAmount.value.trim();
  if (!value) {
    hiddenAmount.value = "";
    amountButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
    return;
  }
  setAirtimeAmount(value);
  amountButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
});
$airtime("#airtime-options-close").addEventListener("click", closeAirtimeOptions);

window.arftechConfirmAirtime = ({networkName,mobileno,amount,total}) => new Promise((resolve) => {
  $airtime("#airtime-confirm-summary").textContent =
    "You are buying " + networkName + " airtime for " + mobileno +
    ". Amount: ₦" + Number(amount).toLocaleString("en-NG") +
    ". Total Wallet charge: ₦" + total + ".";
  const prefixNetworks = {
    MTN: new Set(["0703","0706","0803","0806","0810","0813","0814","0816","0903","0906","0913","0916"]),
    Airtel: new Set(["0701","0708","0802","0808","0812","0902","0907","0912"]),
    Glo: new Set(["0705","0805","0807","0811","0815","0905","0915"]),
    "9mobile": new Set(["0809","0817","0818","0908","0909","0918"])
  };
  let warning = $airtime("#airtime-network-warning");
  if (!warning) {
    warning = document.createElement("p");
    warning.id = "airtime-network-warning";
    warning.className = "airtime-quickbuy-hint";
    warning.setAttribute("role", "alert");
    const actions = $airtime(".airtime-confirm-actions", confirmOverlay);
    actions.before(warning);
  }
  let acknowledgement = $airtime("#airtime-network-ack");
  if (!acknowledgement) {
    acknowledgement = document.createElement("label");
    acknowledgement.id = "airtime-network-ack";
    acknowledgement.style.cssText = "display:flex;gap:9px;align-items:flex-start;margin:12px 0;font-size:.88rem";
    acknowledgement.innerHTML = '<input type="checkbox" style="margin-top:3px"><span>I have checked with the recipient and confirmed the current network.</span>';
    const actions = $airtime(".airtime-confirm-actions", confirmOverlay);
    actions.before(acknowledgement);
  }
  const prefix = mobileno.slice(0,4);
  const hinted = Object.entries(prefixNetworks).find(([,values]) => values.has(prefix))?.[0] || null;
  const mismatchHint = hinted && hinted !== networkName;
  warning.hidden = !mismatchHint;
  acknowledgement.hidden = !mismatchHint;
  if (mismatchHint) {
    warning.textContent = "This prefix is commonly associated with " + hinted + ", not " + networkName + ". Numbers can be ported, so this is only a warning—not a live network check. Verify the SIM's current network before paying.";
  }
  const checkbox = acknowledgement.querySelector("input");
  checkbox.checked = false;
  confirmOverlay.hidden = false;
  const yes = $airtime("#airtime-confirm-yes");
  const cancel = $airtime("#airtime-confirm-cancel");
  yes.disabled = Boolean(mismatchHint);
  const onAck = () => { yes.disabled = Boolean(mismatchHint) && !checkbox.checked; };
  const finish = (confirmed) => {
    confirmOverlay.hidden = true;
    yes.disabled = false;
    yes.removeEventListener("click", onYes);
    cancel.removeEventListener("click", onCancel);
    checkbox.removeEventListener("change", onAck);
    resolve(confirmed);
  };
  const onYes = () => finish(true);
  const onCancel = () => finish(false);
  checkbox.addEventListener("change", onAck);
  yes.addEventListener("click", onYes);
  cancel.addEventListener("click", onCancel);
});

airtimeForm?.addEventListener("reset", () => {
  closeAirtimeOptions();
  confirmOverlay.hidden = true;
  customAmount.value = "";
  hiddenAmount.value = "";
  amountButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
});
