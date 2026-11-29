import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { Pool } from "pg";
import { validateEnquiry } from "../validation/enquiry";

const router = Router();
const databaseUrl = process.env.DATABASE_URL;
const pool = databaseUrl ? new Pool({
  connectionString: databaseUrl,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
}) : null;

const submissionLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, error: { code: "RATE_LIMITED", message: "Too many submissions. Please try again later." } },
});

router.post("/", submissionLimit, async (request, response, next) => {
  const validation = validateEnquiry(request.body);
  if (!validation.valid) {
    response.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", fields: validation.errors } });
    return;
  }
  if (!pool) {
    response.status(503).json({
      success: false,
      error: { code: "ENQUIRIES_NOT_CONFIGURED", message: "The enquiry service is not yet configured. Please use the published contact email." },
    });
    return;
  }

  const client = await pool.connect().catch(next);
  if (!client) return;
  try {
    await client.query("BEGIN");
    const contact = await client.query<{ id: string }>(
      "INSERT INTO contacts (full_name, email, phone) VALUES ($1, $2, $3) RETURNING id",
      [validation.data.fullName, validation.data.email, validation.data.phone ?? null],
    );
    const enquiry = await client.query<{ id: string; created_at: string }>(
      "INSERT INTO enquiries (contact_id, category, subject, message, consent_to_contact) VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at",
      [contact.rows[0].id, validation.data.category, validation.data.subject, validation.data.message, validation.data.consentToContact],
    );
    await client.query("COMMIT");
    response.status(201).json({
      success: true,
      data: { reference: enquiry.rows[0].id, receivedAt: enquiry.rows[0].created_at },
      message: "Your enquiry has been received.",
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    next(error);
  } finally {
    client.release();
  }
});

export default router;
