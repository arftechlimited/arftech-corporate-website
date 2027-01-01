let customerAddressPlatformFetch: typeof fetch | undefined;
let partnerNetworkPlatformFetch: typeof fetch | undefined;
let publicEnquiryFetch: typeof fetch | undefined;
let idFinderProviderReadinessFetch: ((secret: string) => Promise<Response>) | undefined;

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

/** Private read-only ID Finder provider readiness proxy through the Platform API service binding. */
export function setIdFinderProviderReadinessFetch(fetcher: ((secret: string) => Promise<Response>) | undefined): void {
  idFinderProviderReadinessFetch = fetcher;
}

export function getIdFinderProviderReadinessFetch(): ((secret: string) => Promise<Response>) | undefined {
  return idFinderProviderReadinessFetch;
}


/** Private capability dispatch to the dedicated ID Finder staff Worker. */
export type IdFinderGrantCapabilityDispatch = (
  action: "create" | "revoke",
  capability: unknown,
) => Promise<Response>;
let idFinderGrantCapabilityDispatch: IdFinderGrantCapabilityDispatch | undefined;
export function setIdFinderGrantCapabilityDispatch(dispatch: IdFinderGrantCapabilityDispatch | undefined): void {
  idFinderGrantCapabilityDispatch = dispatch;
}
export function getIdFinderGrantCapabilityDispatch(): IdFinderGrantCapabilityDispatch | undefined {
  return idFinderGrantCapabilityDispatch;
}
