import { randomBytes, createHash, createHmac, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import type { PostgresDatabase } from "../database/postgres-database.js";

const scrypt = (password: string, salt: Buffer, keylen: number, options: { N: number; r: number; p: number; maxmem: number }) =>
  new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, keylen, options, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey as Buffer);
    });
  });
const COOKIE = "__Host-arftech_customer_session";
const SESSION_SECONDS = 60 * 60 * 24 * 14;
const TOKEN_MINUTES = 30;
const EMAIL_ORIGIN = "https://arftech.com.ng";
const EmailSchema = z.string().trim().email().max(320).transform((v) => v.toLowerCase());
const PasswordSchema = z.string().min(12).max(128);
const tokenHash = (token: string) => createHash("sha256").update(token).digest();
const opaqueToken = () => randomBytes(32).toString("base64url");
const cookie = (token: string, maxAge: number) =>
  `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None`;
const clearCookie = () =>
  `${COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None`;

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }) as Buffer;
  return `scrypt$16384$8$1$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}
async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt" || parts[1] !== "16384" || parts[2] !== "8" || parts[3] !== "1") return false;
  try {
    const salt = Buffer.from(parts[4]!, "base64url");
    const expected = Buffer.from(parts[5]!, "base64url");
    if (salt.length !== 16 || expected.length !== 64) return false;
    const actual = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }) as Buffer;
    return timingSafeEqual(actual, expected);
  } catch { return false; }
}
async function sendMail(apiKey: string, from: string, to: string, subject: string, url: string): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      from, to: [to], subject,
      html: `<div style="font-family:Arial,sans-serif"><p>ARFTECH LIMITED</p><h2>${subject}</h2><p>Use the secure link below. It expires in ${TOKEN_MINUTES} minutes and can be used once.</p><p><a href="${url}">Continue securely</a></p><p>If you did not request this, ignore this email.</p></div>`,
      text: `ARFTECH LIMITED — ${subject}\n\nUse this one-time link within ${TOKEN_MINUTES} minutes: ${url}\n\nIf you did not request this, ignore this email.`,
    }),
    signal: AbortSignal.timeout(10_000), redirect: "error",
  });
  if (!response.ok) throw new Error("customer_email_delivery_failed");
}

function requireTrustedOrigin(req: Request, res: Response, next: NextFunction): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || req.path === "/paystack/webhook") { next(); return; }
  if (req.get("origin") !== EMAIL_ORIGIN) { res.status(403).json({ error: "untrusted_request_origin" }); return; }
  next();
}
function readCookie(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header || header.length > 8192) return null;
  const matches = header.split(";").map((v) => v.trim()).filter((v) => v.startsWith(COOKIE + "="));
  if (matches.length !== 1) return null;
  const token = matches[0]!.slice(COOKIE.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
async function currentCustomer(db: PostgresDatabase, req: Request) {
  const token = readCookie(req);
  if (!token) return null;
  const result = await db.query<{ id: string; email: string; session_id: string }>(
    `SELECT c.id, c.email, s.id AS session_id
       FROM customer_sessions s JOIN customer_accounts c ON c.id=s.customer_id
      WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at > now()
        AND c.status='active' AND c.email_verified_at IS NOT NULL LIMIT 1`,
    [tokenHash(token)],
  );
  return result.rows[0] ?? null;
}

export function createCustomerAccountRouter(db: PostgresDatabase | undefined, config: {
  resendApiKey?: string; emailFrom?: string; publicBaseUrl?: string;
  paystackSecretKey?: string; paystackTestMode?: boolean;
}) {
  const router = Router();
  router.use(requireTrustedOrigin);
  const accountActionLimit = rateLimit({ windowMs: 15 * 60_000, limit: 8, standardHeaders: "draft-8", legacyHeaders: false });
  const configured = Boolean(db && config.resendApiKey && config.emailFrom && config.publicBaseUrl);
  const baseUrl = config.publicBaseUrl?.replace(/\/$/, "");
  const unavailable = (_req: Request, res: Response) => res.status(503).json({ error: "customer_accounts_not_configured" });

  router.post("/register", accountActionLimit, async (req, res) => {
    if (!configured || !db) { unavailable(req, res); return; }
    const parsed = z.object({ email: EmailSchema, password: PasswordSchema }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_registration_input" }); return; }
    const { email, password } = parsed.data;
    const passwordHash = await hashPassword(password);
    const token = opaqueToken();
    try {
      const created = await db.transaction(async (tx) => {
        const account = await tx.query<{ id: string }>(
          `INSERT INTO customer_accounts (email, normalized_email, password_hash)
           VALUES ($1,$1,$2) ON CONFLICT (normalized_email) DO NOTHING RETURNING id`,
          [email, passwordHash],
        );
        if (!account.rows[0]) return null;
        const customerId = account.rows[0].id;
        await tx.query("INSERT INTO customer_wallets (customer_id) VALUES ($1)", [customerId]);
        await tx.query(
          "INSERT INTO customer_email_tokens (customer_id,purpose,token_hash,expires_at) VALUES ($1,'verify_email',$2,now()+interval '30 minutes')",
          [customerId, tokenHash(token)],
        );
        return customerId;
      });
      if (!created) { res.status(202).json({ message: "If this address can be registered, a verification email will be sent." }); return; }
      const url = new URL("/customer-account.html", baseUrl!);
      url.searchParams.set("token", token);
      await sendMail(config.resendApiKey!, config.emailFrom!, email, "Verify your ARFTECH customer account", url.toString());
      res.status(201).json({ message: "Account created. Check your email to verify the address before signing in." });
    } catch {
      res.status(503).json({ error: "registration_temporarily_unavailable" });
    }
  });

  router.post("/verify-email", accountActionLimit, async (req, res) => {
    if (!configured || !db) { unavailable(req, res); return; }
    const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/).safeParse(req.body?.token);
    if (!token.success) { res.status(400).json({ error: "invalid_verification_token" }); return; }
    try {
      const result = await db.transaction(async (tx) => {
        const found = await tx.query<{ customer_id: string }>(
          "SELECT customer_id FROM customer_email_tokens WHERE token_hash=$1 AND purpose='verify_email' AND consumed_at IS NULL AND expires_at>now() FOR UPDATE",
          [tokenHash(token.data)],
        );
        const row = found.rows[0];
        if (!row) return false;
        await tx.query("UPDATE customer_email_tokens SET consumed_at=now() WHERE token_hash=$1", [tokenHash(token.data)]);
        await tx.query("UPDATE customer_accounts SET status='active', email_verified_at=now(), updated_at=now() WHERE id=$1 AND status='pending_verification'", [row.customer_id]);
        return true;
      });
      res.status(result ? 200 : 400).json({ message: result ? "Email verified. You can now sign in." : "Verification link is invalid or expired." });
    } catch { res.status(503).json({ error: "verification_temporarily_unavailable" }); }
  });

  router.post("/login", accountActionLimit, async (req, res) => {
    if (!db) { unavailable(req, res); return; }
    const parsed = z.object({ email: EmailSchema, password: z.string().min(1).max(128) }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_login_input" }); return; }
    try {
      const found = await db.query<{ id: string; email: string; password_hash: string; status: string }>(
        "SELECT id,email,password_hash,status FROM customer_accounts WHERE normalized_email=$1 LIMIT 1", [parsed.data.email],
      );
      const customer = found.rows[0];
      const valid = customer ? await verifyPassword(parsed.data.password, customer.password_hash) : await verifyPassword(parsed.data.password, "invalid");
      if (!customer || !valid || customer.status !== "active") { res.status(401).json({ error: "invalid_email_or_password" }); return; }
      const sessionToken = opaqueToken();
      await db.query(
        "INSERT INTO customer_sessions (customer_id,token_hash,expires_at,user_agent) VALUES ($1,$2,now()+interval '14 days',$3)",
        [customer.id, tokenHash(sessionToken), (req.get("user-agent") ?? "").slice(0, 500)],
      );
      await db.query("UPDATE customer_accounts SET last_signed_in_at=now(),updated_at=now() WHERE id=$1", [customer.id]);
      res.setHeader("Set-Cookie", cookie(sessionToken, SESSION_SECONDS));
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ customer: { id: customer.id, email: customer.email } });
    } catch { res.status(503).json({ error: "login_temporarily_unavailable" }); }
  });

  router.get("/me", async (req, res) => {
    if (!db) { unavailable(req, res); return; }
    try {
      const customer = await currentCustomer(db, req);
      if (!customer) { res.status(401).json({ error: "customer_session_required" }); return; }
      res.setHeader("Cache-Control", "no-store");
      res.json({ customer: { id: customer.id, email: customer.email } });
    } catch { res.status(503).json({ error: "customer_session_temporarily_unavailable" }); }
  });

  router.post("/logout", async (req, res) => {
    if (!db) { unavailable(req, res); return; }
    try {
      const token = readCookie(req);
      if (token) await db.query("UPDATE customer_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL", [tokenHash(token)]);
      res.setHeader("Set-Cookie", clearCookie());
      res.status(200).json({ message: "Signed out." });
    } catch { res.status(503).json({ error: "logout_temporarily_unavailable" }); }
  });

  router.post("/password-reset/request", accountActionLimit, async (req, res) => {
    if (!configured || !db) { unavailable(req, res); return; }
    const parsed = EmailSchema.safeParse(req.body?.email);
    if (!parsed.success) { res.status(202).json({ message: "If the account exists, a reset email will be sent." }); return; }
    try {
      const found = await db.query<{ id: string }>("SELECT id FROM customer_accounts WHERE normalized_email=$1 AND status='active' LIMIT 1", [parsed.data]);
      if (found.rows[0]) {
        const token = opaqueToken();
        await db.query("INSERT INTO customer_email_tokens (customer_id,purpose,token_hash,expires_at) VALUES ($1,'reset_password',$2,now()+interval '30 minutes')", [found.rows[0].id, tokenHash(token)]);
        const url = new URL("/customer-account.html", baseUrl!); url.searchParams.set("token", token); url.searchParams.set("action", "reset");
        await sendMail(config.resendApiKey!, config.emailFrom!, parsed.data, "Reset your ARFTECH account password", url.toString());
      }
      res.status(202).json({ message: "If the account exists, a reset email will be sent." });
    } catch { res.status(202).json({ message: "If the account exists, a reset email will be sent." }); }
  });

  router.post("/password-reset/confirm", accountActionLimit, async (req, res) => {
    if (!db) { unavailable(req, res); return; }
    const parsed = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: PasswordSchema }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_password_reset_input" }); return; }
    try {
      const newHash = await hashPassword(parsed.data.password);
      const updated = await db.transaction(async (tx) => {
        const found = await tx.query<{ customer_id: string }>(
          "SELECT customer_id FROM customer_email_tokens WHERE token_hash=$1 AND purpose='reset_password' AND consumed_at IS NULL AND expires_at>now() FOR UPDATE",
          [tokenHash(parsed.data.token)],
        );
        const row = found.rows[0]; if (!row) return false;
        await tx.query("UPDATE customer_email_tokens SET consumed_at=now() WHERE token_hash=$1", [tokenHash(parsed.data.token)]);
        await tx.query("UPDATE customer_accounts SET password_hash=$1,password_changed_at=now(),updated_at=now() WHERE id=$2", [newHash,row.customer_id]);
        await tx.query("UPDATE customer_sessions SET revoked_at=now() WHERE customer_id=$1 AND revoked_at IS NULL", [row.customer_id]);
        return true;
      });
      res.status(updated ? 200 : 400).json({ message: updated ? "Password updated. Sign in again." : "Reset link is invalid or expired." });
    } catch { res.status(503).json({ error: "password_reset_temporarily_unavailable" }); }
  });


  // Read-only customer wallet view. Mutations are deliberately not enabled in this release.
  router.get("/wallet", async (req, res) => {
    if (!db) { unavailable(req, res); return; }
    try {
      const customer = await currentCustomer(db, req);
      if (!customer) { res.status(401).json({ error: "customer_session_required" }); return; }
      const result = await db.query<{ balance_kobo: string; currency: string; status: string }>(
        "SELECT balance_kobo::text, currency, status FROM customer_wallets WHERE customer_id=$1 LIMIT 1",
        [customer.id],
      );
      const wallet = result.rows[0];
      if (!wallet) { res.status(404).json({ error: "customer_wallet_not_found" }); return; }
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ wallet: { balanceKobo: wallet.balance_kobo, currency: wallet.currency, status: wallet.status } });
    } catch { res.status(503).json({ error: "customer_wallet_temporarily_unavailable" }); }
  });

  router.get("/wallet/transactions", async (req, res) => {
    if (!db) { unavailable(req, res); return; }
    try {
      const customer = await currentCustomer(db, req);
      if (!customer) { res.status(401).json({ error: "customer_session_required" }); return; }
      const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit ?? "20"), 10) || 20));
      const result = await db.query<{
        entry_type: string; amount_kobo: string; balance_after_kobo: string;
        reference: string; description: string; created_at: string;
      }>(
        `SELECT entry_type, amount_kobo::text, balance_after_kobo::text, reference, description, created_at
           FROM customer_wallet_ledger
          WHERE customer_id=$1 ORDER BY created_at DESC, id DESC LIMIT $2`,
        [customer.id, limit],
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ transactions: result.rows });
    } catch { res.status(503).json({ error: "customer_wallet_history_temporarily_unavailable" }); }
  });


  const paystackEnabled = Boolean(config.paystackTestMode && config.paystackSecretKey?.startsWith("sk_test_"));
  const paystackRequest = async (path: string, body?: Record<string, unknown>) => {
    const response = await fetch("https://api.paystack.co" + path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${config.paystackSecretKey}`, "Content-Type": "application/json", Accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12_000), redirect: "error",
    });
    const payload = await response.json().catch(() => ({})) as {
      status?: boolean; data?: { authorization_url?: string; reference?: string; status?: string; amount?: number; currency?: string; id?: number };
    };
    if (!response.ok || payload.status !== true || !payload.data) throw new Error("paystack_request_failed");
    return payload.data;
  };

  async function verifyAndCreditFunding(reference: string, expectedCustomerId?: string) {
    if (!db || !paystackEnabled) throw new Error("paystack_test_funding_disabled");
    const found = await db.query<{ customer_id: string; amount_kobo: string; status: string }>(
      "SELECT customer_id, amount_kobo::text, status FROM customer_paystack_fundings WHERE reference=$1 LIMIT 1", [reference],
    );
    const funding = found.rows[0];
    if (!funding || (expectedCustomerId && funding.customer_id !== expectedCustomerId)) throw new Error("funding_reference_not_found");
    if (funding.status === "successful") return { credited: false, alreadyProcessed: true };
    const verified = await paystackRequest("/transaction/verify/" + encodeURIComponent(reference));
    if (verified.status !== "success" || verified.reference !== reference || verified.currency !== "NGN" ||
        String(verified.amount) !== funding.amount_kobo || !Number.isSafeInteger(verified.id)) {
      await db.query("UPDATE customer_paystack_fundings SET status='pending',updated_at=now() WHERE reference=$1 AND status<>'successful'",[reference]);
      throw new Error("paystack_payment_not_verified");
    }
    return db.transaction(async (tx) => {
      const locked = await tx.query<{ customer_id:string; wallet_id:string; amount_kobo:string; status:string }>(
        "SELECT customer_id,wallet_id,amount_kobo::text,status FROM customer_paystack_fundings WHERE reference=$1 FOR UPDATE",[reference],
      );
      const row=locked.rows[0];
      if(!row || (expectedCustomerId && row.customer_id!==expectedCustomerId)) throw new Error("funding_reference_not_found");
      if(row.status==="successful") return {credited:false,alreadyProcessed:true};
      if(row.amount_kobo!==funding.amount_kobo) throw new Error("funding_amount_changed");
      const wr=await tx.query<{balance_kobo:string;status:string}>(
        "SELECT balance_kobo::text,status FROM customer_wallets WHERE id=$1 AND customer_id=$2 FOR UPDATE",[row.wallet_id,row.customer_id],
      );
      const wallet=wr.rows[0];
      if(!wallet || wallet.status!=="active") throw new Error("customer_wallet_not_active");
      const newBalance=(BigInt(wallet.balance_kobo)+BigInt(row.amount_kobo)).toString();
      await tx.query("UPDATE customer_wallets SET balance_kobo=$1,updated_at=now() WHERE id=$2 AND customer_id=$3",[newBalance,row.wallet_id,row.customer_id]);
      const ledger=await tx.query<{id:string}>(
        `INSERT INTO customer_wallet_ledger
          (wallet_id,customer_id,entry_type,amount_kobo,balance_after_kobo,reference,idempotency_key,description,metadata)
         VALUES ($1,$2,'credit',$3,$4,$5,$6,'Paystack wallet funding',$7::jsonb)
         ON CONFLICT (customer_id,idempotency_key) DO NOTHING RETURNING id`,
        [row.wallet_id,row.customer_id,row.amount_kobo,newBalance,"WALLET-"+reference,"paystack:"+reference,JSON.stringify({provider:"paystack",transactionId:String(verified.id)})],
      );
      if(!ledger.rows[0]) throw new Error("funding_ledger_already_exists");
      await tx.query(
        "UPDATE customer_paystack_fundings SET status='successful',paystack_transaction_id=$1,verified_at=now(),credited_ledger_id=$2,updated_at=now() WHERE reference=$3 AND status<>'successful'",
        [String(verified.id),ledger.rows[0].id,reference],
      );
      return {credited:true,alreadyProcessed:false};
    });
  }

  router.post("/wallet/fund/initialize", accountActionLimit, async (req,res) => {
    if(!db || !paystackEnabled){res.status(503).json({error:"paystack_test_funding_not_configured"});return;}
    const customer=await currentCustomer(db,req).catch(()=>null);
    if(!customer){res.status(401).json({error:"customer_session_required"});return;}
    const parsed=z.object({amountKobo:z.number().int().safe().min(10_000).max(5_000_000)}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:"invalid_funding_amount",minimumKobo:10_000,maximumKobo:5_000_000});return;}
    let reference:string|undefined;
    try{
      const wr=await db.query<{id:string;status:string}>("SELECT id,status FROM customer_wallets WHERE customer_id=$1 LIMIT 1",[customer.id]);
      const wallet=wr.rows[0];
      if(!wallet || wallet.status!=="active"){res.status(409).json({error:"customer_wallet_not_active"});return;}
      reference="ARF-"+randomBytes(18).toString("hex").toUpperCase();
      await db.query("INSERT INTO customer_paystack_fundings (customer_id,wallet_id,reference,amount_kobo,status) VALUES ($1,$2,$3,$4,'initialized')",[customer.id,wallet.id,reference,String(parsed.data.amountKobo)]);
      const payment=await paystackRequest("/transaction/initialize",{
        email:customer.email,amount:String(parsed.data.amountKobo),currency:"NGN",reference,
        callback_url:`${baseUrl || "https://arftech.com.ng"}/customer-wallet.html`,
        metadata:{customerId:customer.id,purpose:"arftech_customer_wallet_funding"},
      });
      if(!payment.authorization_url || payment.reference!==reference) throw new Error("invalid_paystack_initialization_response");
      await db.query("UPDATE customer_paystack_fundings SET status='pending',authorization_url=$1,updated_at=now() WHERE reference=$2 AND customer_id=$3",[payment.authorization_url,reference,customer.id]);
      res.setHeader("Cache-Control","no-store");res.status(201).json({authorizationUrl:payment.authorization_url,reference});
    }catch{
      if(reference) await db.query("UPDATE customer_paystack_fundings SET status='failed',updated_at=now() WHERE reference=$1 AND status='initialized'",[reference]).catch(()=>undefined);
      res.status(503).json({error:"paystack_initialization_temporarily_unavailable"});
    }
  });

  router.post("/wallet/fund/verify", accountActionLimit, async (req,res) => {
    if(!db || !paystackEnabled){res.status(503).json({error:"paystack_test_funding_not_configured"});return;}
    const customer=await currentCustomer(db,req).catch(()=>null);
    if(!customer){res.status(401).json({error:"customer_session_required"});return;}
    const parsed=z.object({reference:z.string().regex(/^ARF-[A-F0-9]{36}$/)}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:"invalid_funding_reference"});return;}
    try{
      const result=await verifyAndCreditFunding(parsed.data.reference,customer.id);
      res.setHeader("Cache-Control","no-store");res.status(200).json({status:"successful",...result});
    }catch(error){
      const code=error instanceof Error?error.message:"funding_verification_failed";
      res.status(code==="funding_reference_not_found"?404:409).json({error:code});
    }
  });

  router.post("/paystack/webhook", async (req,res) => {
    if(!db || !paystackEnabled || !config.paystackSecretKey){res.sendStatus(503);return;}
    const signature=req.get("x-paystack-signature");
    if(!signature || !/^[a-f0-9]{128}$/i.test(signature)){res.sendStatus(401);return;}
    const rawBody=(req as Request & {rawBody?:Buffer}).rawBody;
    if(!rawBody){res.sendStatus(400);return;}
    const expected=createHmac("sha512",config.paystackSecretKey).update(rawBody).digest();
    const supplied=Buffer.from(signature,"hex");
    if(supplied.length!==expected.length || !timingSafeEqual(supplied,expected)){res.sendStatus(401);return;}
    const event=req.body as {event?:string;data?:{reference?:string}};
    if(event.event!=="charge.success" || !event.data?.reference){res.sendStatus(200);return;}
    try{await verifyAndCreditFunding(event.data.reference);res.sendStatus(200);}
    catch{res.sendStatus(503);}
  });

  return router;
}
