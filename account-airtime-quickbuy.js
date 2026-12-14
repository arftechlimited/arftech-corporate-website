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
  confirmOverlay.hidden = false;
  const finish = (confirmed) => {
    confirmOverlay.hidden = true;
    yes.removeEventListener("click", onYes);
    cancel.removeEventListener("click", onCancel);
    resolve(confirmed);
  };
  const yes = $airtime("#airtime-confirm-yes");
  const cancel = $airtime("#airtime-confirm-cancel");
  const onYes = () => finish(true);
  const onCancel = () => finish(false);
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
