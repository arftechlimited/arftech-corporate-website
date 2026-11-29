import { Router } from "express";
import { pool } from "../db";

const router = Router();

// Liveness: confirms the process is responding, without depending on external services.
router.get("/", (_request, response) => {
  response.status(200).json({
    success: true,
    data: {
      service: "arftech-platform-api",
      status: "operational",
      timestamp: new Date().toISOString(),
    },
  });
});

// Readiness: only report ready when the database required by the API is reachable.
router.get("/ready", async (_request, response) => {
  if (!pool) {
    response.status(503).json({
      success: false,
      error: { code: "DATABASE_NOT_CONFIGURED", message: "The service is not ready." },
    });
    return;
  }

  try {
    await pool.query("SELECT 1");
    response.status(200).json({
      success: true,
      data: { service: "arftech-platform-api", status: "ready", timestamp: new Date().toISOString() },
    });
  } catch {
    response.status(503).json({
      success: false,
      error: { code: "DATABASE_UNAVAILABLE", message: "The service is not ready." },
    });
  }
});

export default router;
