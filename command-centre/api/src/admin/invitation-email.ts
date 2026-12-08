import { randomUUID } from "node:crypto";
export interface InvitationEmail {
  invitationId: string;
  recipient: string;
  acceptanceUrl: string;
  expiresAt: string;
  roles: Array<{ role: string; divisionId?: string }>;
}
export interface InvitationEmailSender {
  send(message: InvitationEmail): Promise<{ providerMessageId: string }>;
  sendTestEmail?(recipient: string): Promise<{ providerMessageId: string }>;
}
export class ResendProviderError extends Error {
  constructor(readonly providerStatus: number, readonly providerCode: string) {
    super("resend_delivery_failed:" + providerStatus + ":" + providerCode);
    this.name = "ResendProviderError";
  }
}
async function providerMessageId(response: Response, failureCode: string): Promise<string> {
  if (!response.ok) {
    let providerCode = "provider_rejected";
    try {
      const body = await response.json() as { name?: unknown; code?: unknown };
      const candidate = typeof body.name === "string" ? body.name : body.code;
      if (typeof candidate === "string" && /^[a-zA-Z0-9_.-]{1,80}$/.test(candidate)) {
        providerCode = candidate;
      }
    } catch {
      // Do not expose provider response bodies or recipient data.
    }
    throw new ResendProviderError(response.status, providerCode);
  }
  const result = await response.json() as { id?: unknown };
  if (typeof result.id !== "string" || result.id.length < 1 || result.id.length > 256) {
    throw new Error(failureCode + "_provider_response_invalid");
  }
  return result.id;
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}
export class ResendInvitationEmailSender implements InvitationEmailSender {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    if (!apiKey || apiKey.trim() !== apiKey || apiKey.length > 512 ||
        !from || from.trim() !== from || from.length > 320 || !from.includes("@")) {
      throw new Error("invalid_resend_email_configuration");
    }
  }

  async sendTestEmail(recipient: string): Promise<{ providerMessageId: string }> {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || recipient.length > 320) {
      throw new Error("invalid_test_email_recipient");
    }
    const response = await this.fetcher.call(globalThis, "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": "arftech-test-email-" + randomUUID(),
      },
      body: JSON.stringify({
        from: this.from,
        to: [recipient],
        subject: "ARFTECH Command Centre — Email delivery test",
        html: "<div><p>ARFTECH LIMITED</p><h1>Email delivery test</h1><p>This is a test message from the ARFTECH Command Centre.</p><p>If you received this email, the configured email delivery service accepted the message.</p><p>No user account or invitation was created.</p></div>",
        text: "ARFTECH LIMITED — Command Centre email delivery test\n\nThis is a test message from the ARFTECH Command Centre. If you received it, the configured email delivery service accepted the message.\n\nNo user account or invitation was created.",
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    return { providerMessageId: await providerMessageId(response, "test_email") };
  }
  async send(message: InvitationEmail): Promise<{ providerMessageId: string }> {
    const url = new URL(message.acceptanceUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.search ||
        !/^#invite=[A-Za-z0-9_-]{43}$/.test(url.hash)) {
      throw new Error("invalid_invitation_acceptance_url");
    }
    const roles = message.roles.map((item) => item.role + (item.divisionId ? " — " + item.divisionId : "")).join(", ");
    const safeUrl = escapeHtml(message.acceptanceUrl);
    const expiry = escapeHtml(new Date(message.expiresAt).toUTCString());
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#18211c"><p style="letter-spacing:2px;color:#53765b">ARFTECH LIMITED</p><h1>You're invited to ARFTECH</h1><p>An organisation administrator has invited this email address to the ARFTECH Command Centre.</p><p><b>Access requested:</b> ${escapeHtml(roles)}</p><p>Accept by ${expiry}. You must sign in through ARFTECH's configured identity provider using this invited email address, and the provider must confirm that the email is verified.</p><p><a href="${safeUrl}" style="display:inline-block;padding:13px 20px;background:#183d28;color:#fff;text-decoration:none;border-radius:6px">Accept invitation securely</a></p><p>If you were not expecting this invitation, you can ignore this message. This link is single-use and expires automatically.</p></div>`;
    const text = [
      "ARFTECH LIMITED — Command Centre invitation",
      "An organisation administrator has invited this email address.",
      "Access requested: " + roles,
      "Accept by: " + new Date(message.expiresAt).toUTCString(),
      "Accept securely: " + message.acceptanceUrl,
      "You must sign in through the configured identity provider with this invited email address and a verified email claim.",
      "This link is single-use and expires automatically.",
    ].join("\n");
    const response = await this.fetcher.call(globalThis, "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": "arftech-invitation-" + message.invitationId,
      },
      body: JSON.stringify({ from: this.from, to: [message.recipient], subject: "Your ARFTECH Command Centre invitation", html, text }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    return { providerMessageId: await providerMessageId(response, "invitation_email") };
  }
}
