export type PublicEnquiryNotice = {
  referenceCode: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  productName: string;
  category?: string;
  message: string;
  urgency: "urgent" | "normal";
  purpose: "booking" | "discussion" | "demo" | "advice";
};

export type PublicEnquiryEmailDiagnostic = {
  status: "accepted" | "provider_rejected" | "invalid_provider_response" | "transport_timeout" | "transport_error" | "missing_recipient" | "not_requested";
  httpStatus?: number;
  providerErrorCode?: string;
  errorName?: string;
};

export type PublicEnquiryDelivery = {
  customerAcknowledgementSent: boolean;
  staffNotificationSent: boolean;
  customerAcknowledgementDiagnostic?: PublicEnquiryEmailDiagnostic;
  staffNotificationDiagnostic?: PublicEnquiryEmailDiagnostic;
};

export type PublicEnquiryNotificationSelection = {
  customerAcknowledgement?: boolean;
  staffNotification?: boolean;
};

export interface PublicEnquiryNotifier {
  notify(enquiry: PublicEnquiryNotice, selection?: PublicEnquiryNotificationSelection): Promise<PublicEnquiryDelivery>;
  checkConnectivity?(): Promise<{
    workerNetwork: { reachable: boolean; status: "reachable" | "http_error" | "transport_error" | "transport_timeout"; httpStatus?: number; errorName?: string; causeName?: string; causeCode?: string };
    resendApi: { reachable: boolean; status: "accepted" | "provider_rejected" | "transport_error" | "transport_timeout"; httpStatus?: number; providerErrorCode?: string; errorName?: string; causeName?: string; causeCode?: string };
  }>;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

function safeProviderErrorCode(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const value = payload as { name?: unknown; code?: unknown; error?: unknown };
  const candidate = [value.name, value.code,
    value.error && typeof value.error === "object"
      ? (value.error as { name?: unknown; code?: unknown }).name ?? (value.error as { code?: unknown }).code
      : undefined,
  ].find(item => typeof item === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(item));
  return typeof candidate === "string" ? candidate : undefined;
}

/** Sends independent, idempotent customer and internal enquiry emails through Resend. */
export class ResendPublicEnquiryNotifier implements PublicEnquiryNotifier {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly staffRecipient = "info@arftech.com.ng",
    private readonly fetcher: typeof fetch = fetch,
    private readonly agricultureRecipient = "agro@arftech.com.ng",
  ) {
    if (!apiKey || apiKey.trim() !== apiKey || !from || from.trim() !== from ||
        !from.includes("@") || !staffRecipient.includes("@") || !agricultureRecipient.includes("@")) {
      throw new Error("invalid_public_enquiry_email_configuration");
    }
  }

  private async send(
    to: string,
    subject: string,
    html: string,
    text: string,
    idempotencyKey: string,
    deliveryKind: "customer_acknowledgement" | "staff_notification",
  ): Promise<{ accepted: boolean; diagnostic: PublicEnquiryEmailDiagnostic }> {
    if (!to) return { accepted: false, diagnostic: { status: "missing_recipient" } };
    try {
      const response = await this.fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + this.apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ from: this.from, to: [to], subject, html, text }),
        signal: AbortSignal.timeout(10000),
        redirect: "error",
      });
      let payload: unknown;
      try { payload = await response.json(); } catch { payload = undefined; }
      if (!response.ok) {
        console.warn("public_enquiry_email_provider_rejected", {
          deliveryKind, httpStatus: response.status, providerErrorCode: safeProviderErrorCode(payload),
        });
        return { accepted: false, diagnostic: { status: "provider_rejected", httpStatus: response.status, providerErrorCode: safeProviderErrorCode(payload) } };
      }
      const data = payload as { id?: unknown } | undefined;
      if (typeof data?.id !== "string" || data.id.length === 0) {
        console.warn("public_enquiry_email_provider_invalid_response", {
          deliveryKind, httpStatus: response.status,
        });
        return { accepted: false, diagnostic: { status: "invalid_provider_response", httpStatus: response.status } };
      }
      return { accepted: true, diagnostic: { status: "accepted", httpStatus: response.status } };
    } catch (error) {
      const errorName = error instanceof Error && /^[A-Za-z0-9_.-]{1,80}$/.test(error.name) ? error.name : "UnknownError";
      const status = errorName === "TimeoutError" || errorName === "AbortError"
        ? "transport_timeout" as const : "transport_error" as const;
      console.warn("public_enquiry_email_transport_failed", { deliveryKind, errorName });
      return { accepted: false, diagnostic: { status, errorName } };
    }
  }

  /** Separates timeout-signal construction from outbound HTTPS. Never sends email. */
  async checkConnectivity(): Promise<{
    timeoutSignal: { created: boolean; errorName?: string };
    workerNetwork: { reachable: boolean; status: "reachable" | "http_error" | "transport_error" | "transport_timeout"; httpStatus?: number; errorName?: string; causeName?: string; causeCode?: string };
    resendApi: { reachable: boolean; status: "accepted" | "provider_rejected" | "transport_error" | "transport_timeout"; httpStatus?: number; providerErrorCode?: string; errorName?: string; causeName?: string; causeCode?: string };
  }> {
    let timeoutSignal: AbortSignal | undefined;
    let timeoutSignalDiagnostic: { created: boolean; errorName?: string };
    try {
      timeoutSignal = AbortSignal.timeout(10000);
      timeoutSignalDiagnostic = { created: true };
    } catch (error) {
      const errorName = error instanceof Error && /^[A-Za-z0-9_.-]{1,80}$/.test(error.name) ? error.name : "UnknownError";
      timeoutSignalDiagnostic = { created: false, errorName };
    }
    const requestOptions = (headers: Record<string, string>): RequestInit => ({
      method: "GET", headers, redirect: "error",
      ...(timeoutSignal ? { signal: timeoutSignal } : {}),
    });
    const classifyTransport = (error: unknown) => {
      const safeToken = (value: unknown): string | undefined =>
        typeof value === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(value) ? value : undefined;
      const outer = error instanceof Error ? error : undefined;
      const cause = outer?.cause && typeof outer.cause === "object" ? outer.cause as { name?: unknown; code?: unknown } : undefined;
      const errorName = safeToken(outer?.name) || "UnknownError";
      const causeName = safeToken(cause?.name);
      const causeCode = safeToken(cause?.code);
      return {
        reachable: false,
        status: errorName === "TimeoutError" || errorName === "AbortError" || causeCode?.includes("TIMEOUT")
          ? "transport_timeout" as const : "transport_error" as const,
        errorName,
        ...(causeName ? { causeName } : {}),
        ...(causeCode ? { causeCode } : {}),
      };
    };
    const workerNetwork = (async () => {
      try {
        const response = await this.fetcher("https://www.cloudflare.com/cdn-cgi/trace",
          requestOptions({ Accept: "text/plain" }));
        return { reachable: response.ok, status: response.ok ? "reachable" as const : "http_error" as const,
          httpStatus: response.status };
      } catch (error) { return classifyTransport(error); }
    })();
    const resendApi = (async () => {
      try {
        const response = await this.fetcher("https://api.resend.com/domains",
          requestOptions({ Authorization: "Bearer " + this.apiKey, Accept: "application/json" }));
        let payload: unknown;
        try { payload = await response.json(); } catch { payload = undefined; }
        if (!response.ok) return { reachable: true, status: "provider_rejected" as const,
          httpStatus: response.status, providerErrorCode: safeProviderErrorCode(payload) };
        return { reachable: true, status: "accepted" as const, httpStatus: response.status };
      } catch (error) { return classifyTransport(error); }
    })();
    const [network, resend] = await Promise.all([workerNetwork, resendApi]);
    return { timeoutSignal: timeoutSignalDiagnostic, workerNetwork: network, resendApi: resend };
  }

  async notify(
    enquiry: PublicEnquiryNotice,
    selection: PublicEnquiryNotificationSelection = {},
  ): Promise<PublicEnquiryDelivery> {
    const name = escapeHtml(enquiry.contactName);
    const product = escapeHtml(enquiry.productName);
    const reference = escapeHtml(enquiry.referenceCode);
    const message = escapeHtml(enquiry.message || "No additional details supplied.");
    const urgency = escapeHtml(enquiry.urgency);
    const purpose = escapeHtml(enquiry.purpose);
    const phone = escapeHtml(enquiry.contactPhone || "Not supplied");
    const acknowledgement = selection.customerAcknowledgement === false
      ? Promise.resolve({ accepted: false, diagnostic: { status: "not_requested" as const } })
      : this.send(
      enquiry.contactEmail,
      "ARFTECH has received your enquiry · " + enquiry.referenceCode,
      `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#202820"><p style="letter-spacing:2px">ARFTECH LIMITED</p><h1>Thank you for contacting ARFTECH.</h1><p>Hello ${name}, we have received your enquiry and our team will review it.</p><p>Reference: <b>${reference}</b></p><p>Product or service: <b>${product}</b></p><p>Please keep your reference number for follow-up.</p><p>Innovating Africa. Empowering the World.</p></div>`,
      `ARFTECH LIMITED\nThank you, ${enquiry.contactName}. We have received your enquiry.\nReference: ${enquiry.referenceCode}\nProduct or service: ${enquiry.productName}\nOur team will review it and follow up.\nInnovating Africa. Empowering the World.`,
      "arftech-enquiry-ack-" + enquiry.referenceCode,
      "customer_acknowledgement",
    );
    const staffRecipient = enquiry.category?.trim().toLowerCase() === "agriculture"
      ? this.agricultureRecipient
      : this.staffRecipient;
    const staffNotification = selection.staffNotification === false
      ? Promise.resolve({ accepted: false, diagnostic: { status: "not_requested" as const } })
      : this.send(
      staffRecipient,
      "New website enquiry · " + enquiry.referenceCode,
      `<div style="font-family:Arial,sans-serif;max-width:720px;margin:auto;color:#202820"><p style="letter-spacing:2px">ARFTECH LIMITED · COMMAND CENTRE</p><h1>New customer enquiry</h1><p>Reference: <b>${reference}</b></p><p>Customer: <b>${name}</b></p><p>Email: ${escapeHtml(enquiry.contactEmail || "Not supplied")}</p><p>Phone: ${phone}</p><p>Product or service: <b>${product}</b></p><p>Enquiry type: ${purpose}</p><p>Priority: ${urgency}</p><h2>Customer details</h2><p>${message}</p><p>Open the Command Centre CRM to assign and manage this enquiry.</p></div>`,
      `ARFTECH LIMITED — NEW WEBSITE ENQUIRY\nReference: ${enquiry.referenceCode}\nCustomer: ${enquiry.contactName}\nEmail: ${enquiry.contactEmail || "Not supplied"}\nPhone: ${enquiry.contactPhone || "Not supplied"}\nProduct or service: ${enquiry.productName}\nEnquiry type: ${enquiry.purpose}\nPriority: ${enquiry.urgency}\nDetails: ${enquiry.message || "No additional details supplied."}\nOpen the Command Centre CRM to assign and manage this enquiry.`,
      "arftech-enquiry-alert-" + enquiry.referenceCode,
      "staff_notification",
    );
    const [customer, staff] = await Promise.all([acknowledgement, staffNotification]);
    return {
      customerAcknowledgementSent: customer.accepted,
      staffNotificationSent: staff.accepted,
      customerAcknowledgementDiagnostic: customer.diagnostic,
      staffNotificationDiagnostic: staff.diagnostic,
    };
  }
}
