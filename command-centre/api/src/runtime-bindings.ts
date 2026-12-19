let customerAddressPlatformFetch: typeof fetch | undefined;
let publicEnquiryFetch: typeof fetch | undefined;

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
