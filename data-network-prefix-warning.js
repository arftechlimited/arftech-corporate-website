const PREFIX_NETWORKS = Object.freeze({
  MTN: new Set(["0703","0706","0803","0806","0810","0813","0814","0816","0903","0906","0913","0916"]),
  Airtel: new Set(["0701","0708","0802","0808","0812","0902","0907","0912"]),
  Glo: new Set(["0705","0805","0807","0811","0815","0905","0915"]),
  "9mobile": new Set(["0809","0817","0818","0908","0909","0918"]),
});

const NETWORK_LABELS = Object.freeze({
  "mtn-data": "MTN",
  "airtel-data": "Airtel",
  "glo-data": "Glo",
  "etisalat-data": "9mobile",
});

/**
 * Return a cautious prefix advisory, never a definitive carrier determination.
 * Nigerian number portability means the current network may differ from its
 * original prefix allocation. Unknown prefixes deliberately return null.
 */
export function getDataNetworkPrefixWarning({ networkKey, mobile }) {
  const selected = NETWORK_LABELS[networkKey];
  const number = String(mobile || "").replace(/\D/g, "");
  if (!selected || !/^0[789]\d{9}$/.test(number)) return null;
  const prefix = number.slice(0, 4);
  const hinted = Object.entries(PREFIX_NETWORKS).find(([, prefixes]) => prefixes.has(prefix))?.[0];
  if (!hinted || hinted === selected) return null;
  return Object.freeze({ prefix, hintedNetwork: hinted, selectedNetwork: selected });
}
