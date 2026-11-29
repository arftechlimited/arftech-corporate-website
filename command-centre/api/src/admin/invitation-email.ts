export interface InvitationEmail {
  invitationId: string;
  recipient: string;
  acceptanceUrl: string;
  expiresAt: string;
  roles: Array<{ role: string; divisionId?: string }>;
}
export interface InvitationEmailSender {
  send(message: InvitationEmail): Promise<{ providerMessageId: string }>;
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
  async send(message: InvitationEmail): Promise<{ providerMessageId: string }> {
    const url = new URL(message.acceptanceUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.hash !== "#invite=" + url.hash.slice("#invite=".length).split("&")[0]?.slice("#invite=".length)) {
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
    const response = await this.fetcher("https://api.resend.com/emails", {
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
    if (!response.ok) throw new Error("invitation_email_delivery_failed");
    const result = await response.json() as { id?: unknown };
    if (typeof result.id !== "string" || result.id.length < 1 || result.id.length > 256) {
      throw new Error("invitation_email_provider_response_invalid");
    }
    return { providerMessageId: result.id };
  }
}
