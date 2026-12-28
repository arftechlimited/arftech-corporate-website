let customerAddressPlatformFetch: typeof fetch | undefined;
let partnerNetworkPlatformFetch: typeof fetch | undefined;
let idFinderStaffPlatformFetch: typeof fetch | undefined;
let publicEnquiryFetch: typeof fetch | undefined;

export function setCustomerAddressPlatformFetch(fetcher: typeof fetch | undefined): void {
  customerAddressPlatformFetch = fetcher;
}

export function getCustomerAddressPlatformFetch(): typeof fetch | undefined {
  return customerAddressPlatformFetch;
}

/** Dedicated alias for the Partner Network staff proxy; uses the same
 * Cloudflare service binding but keeps this trust boundary explicit. */
export function setPartnerNetworkPlatformFetch(fetcher: typeof fetch | undefined): void {
  partnerNetworkPlatformFetch = fetcher;
}

export function getPartnerNetworkPlatformFetch(): typeof fetch | undefined {
  return partnerNetworkPlatformFetch;
}

/** Dedicated private service-binding client for ID Finder staff administration.
 * Never fall back to the general customer Platform API or Partner Network binding. */
export function setIdFinderStaffPlatformFetch(fetcher: typeof fetch | undefined): void {
  idFinderStaffPlatformFetch = fetcher;
}

export function getIdFinderStaffPlatformFetch(): typeof fetch | undefined {
  return idFinderStaffPlatformFetch;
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

/**
 * Shared outer-Worker failure response. Diagnostic flags never affect this
 * payload, keeping internal exception details out of HTTP responses.
 */
export function createCommandCentreUnavailableResponse(): Response {
  return Response.json(
    { status: "unavailable", service: "arftech-command-centre" },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}


export interface PromotionalR2Bucket {
  put(key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream, options?: {
    httpMetadata?: { contentType?: string; cacheControl?: string };
    customMetadata?: Record<string,string>;
  }): Promise<unknown>;
}
let promotionalMediaBucket: PromotionalR2Bucket | undefined;
export function setPromotionalMediaBucket(bucket: PromotionalR2Bucket | undefined): void {
  promotionalMediaBucket = bucket;
}
export function getPromotionalMediaBucket(): PromotionalR2Bucket | undefined {
  return promotionalMediaBucket;
}
