export interface PaystackTransaction {
  status: string;
  reference: string;
  amount: number;
  requested_amount: number;
  fees: number;
  paid_at?: string | null;
  currency: string;
  customer?: { email?: string | null } | null;
}

export interface PaystackInitializeResult {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export type PaystackFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function validReference(reference: string): boolean {
  return /^[A-Za-z0-9.=-]{1,100}$/.test(reference);
}

function configuredSecret(secretKey: string | undefined): string {
  if (!secretKey || secretKey.length < 30) throw new Error("paystack_not_configured");
  return secretKey;
}

async function readPaystackResponse<T>(response: Response): Promise<T> {
  let body: unknown;
  try { body = await response.json(); } catch { throw new Error("paystack_invalid_response"); }
  if (!response.ok || !body || typeof body !== "object"
    || (body as { status?: unknown }).status !== true
    || !("data" in body)) {
    throw new Error("paystack_request_failed");
  }
  return (body as { data: T }).data;
}

/** Initialize only from server-calculated order values; never pass browser-supplied amounts. */
export async function initializePaystackTransaction(input: {
  secretKey?: string;
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
  fetcher?: PaystackFetch;
}): Promise<PaystackInitializeResult> {
  const secretKey = configuredSecret(input.secretKey);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)
    || !Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0
    || !validReference(input.reference)) throw new Error("invalid_paystack_initialization");
  const callback = new URL(input.callbackUrl);
  if (callback.protocol !== "https:" || !["arftech.com.ng", "www.arftech.com.ng"].includes(callback.hostname)) {
    throw new Error("invalid_paystack_callback_url");
  }
  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      email: input.email.toLowerCase(),
      amount: input.amountKobo,
      currency: "NGN",
      reference: input.reference,
      callback_url: callback.toString(),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await readPaystackResponse<PaystackInitializeResult>(response);
  if (!data || data.reference !== input.reference
    || typeof data.access_code !== "string" || !data.access_code
    || typeof data.authorization_url !== "string") throw new Error("paystack_invalid_initialization_result");
  const authorization = new URL(data.authorization_url);
  if (authorization.protocol !== "https:" || authorization.hostname !== "checkout.paystack.com") {
    throw new Error("paystack_invalid_authorization_url");
  }
  return data;
}

/** Always verify the provider reference server-side before considering fulfilment. */
export async function verifyPaystackTransaction(input: {
  secretKey?: string;
  reference: string;
  fetcher?: PaystackFetch;
}): Promise<PaystackTransaction> {
  const secretKey = configuredSecret(input.secretKey);
  if (!validReference(input.reference)) throw new Error("invalid_paystack_reference");
  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher(`https://api.paystack.co/transaction/verify/${encodeURIComponent(input.reference)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${secretKey}`, Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  const data = await readPaystackResponse<PaystackTransaction>(response);
  if (!data || data.reference !== input.reference || !Number.isSafeInteger(data.amount)
    || !Number.isSafeInteger(data.requested_amount) || !Number.isSafeInteger(data.fees)
    || data.fees < 0 || data.amount !== data.requested_amount + data.fees
    || typeof data.status !== "string" || typeof data.currency !== "string") {
    throw new Error("paystack_invalid_verification_result");
  }
  return data;
}
