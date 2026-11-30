import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAnyRole } from "../security/authorization.js";

const TestEmailInput = z.object({ to: z.string().trim().email().max(320) }).strict();

export class ResendTestEmailSender {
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

  async send(to: string): Promise<string> {
    const response = await this.fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": "arftech-test-" + randomUUID(),
      },
      body: JSON.stringify({
        from: this.from,
        to: [to],
        subject: "ARFTECH LIMITED — outbound email test",
        text: [
          "This is a controlled outbound email test from ARFTECH LIMITED.",
          "",
          "The ARFTECH Command Centre successfully submitted this message to Resend.",
          "This confirms provider acceptance, not final inbox delivery.",
          "",
          "If you received this message, your mailbox accepted it.",
          "ARFTECH LIMITED",
        ].join("\n"),
        html: "<div style=\"font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#18211c\"><p style=\"letter-spacing:2px;color:#53765b\">ARFTECH LIMITED</p><h1>Outbound email test</h1><p>This is a controlled test from the ARFTECH Command Centre.</p><p>Resend accepted the message for processing. This does not by itself confirm final inbox delivery.</p><p>If this message reached your inbox, your mailbox accepted it.</p></div>",
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("resend_provider_rejected_message");
    const result = await response.json() as { id?: unknown };
    if (typeof result.id !== "string" || result.id.length < 1 || result.id.length > 256) {
      throw new Error("resend_provider_response_invalid");
    }
    return result.id;
  }
}

export function createTestEmailRouter(sender?: ResendTestEmailSender) {
  const router = Router();
  const admin = requireAnyRole("super_admin");
  const sendLimit = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 1,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => req.principal?.subject ?? "unauthenticated",
    message: { error: "test_email_rate_limited", message: "Only one test email may be sent every 10 minutes per administrator." },
  });

  router.post("/test-email", admin, sendLimit, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!sender) {
      res.status(503).json({ error: "email_sender_not_configured" });
      return;
    }
    const parsed = TestEmailInput.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_test_email_recipient" });
      return;
    }
    try {
      const providerMessageId = await sender.send(parsed.data.to);
      res.status(202).json({
        status: "accepted",
        provider: "resend",
        providerMessageId,
        recipient: parsed.data.to,
        message: "Resend accepted the message. Check the Resend email log for delivery status and the recipient inbox for receipt.",
      });
    } catch {
      res.status(502).json({ error: "test_email_send_failed", message: "Resend did not accept the test message. Check the sender domain and provider logs." });
    }
  });
  return router;
}
