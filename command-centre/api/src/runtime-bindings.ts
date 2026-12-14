let customerAddressPlatformFetch: typeof fetch | undefined;
let publicEnquiryFetch: typeof fetch | undefined;
let oidcProviderFetch: typeof fetch | undefined;

export function setCustomerAddressPlatformFetch(fetcher: typeof fetch | undefined): void {
  customerAddressPlatformFetch = fetcher;
}

export function getCustomerAddressPlatformFetch(): typeof fetch | undefined {
  return customerAddressPlatformFetch;
}

/**
 * Holds the Worker-native fetch implementation before the Node HTTP adapter
 * boots. Node-side services can then make outbound requests through the
 * Workers runtime instead of resolving a Node-compatible global fetch.
 */
export function setPublicEnquiryFetch(fetcher: typeof fetch | undefined): void {
  publicEnquiryFetch = fetcher;
}

export function getPublicEnquiryFetch(): typeof fetch | undefined {
  return publicEnquiryFetch;
}

/** Uses the Worker-native fetch for external OIDC discovery and token requests. */
export function setOidcProviderFetch(fetcher: typeof fetch | undefined): void {
  oidcProviderFetch = fetcher;
}

export function getOidcProviderFetch(): typeof fetch | undefined {
  return oidcProviderFetch;
}
