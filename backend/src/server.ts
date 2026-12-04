import "dotenv/config";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import healthRouter from "./routes/health";
import enquiryRouter from "./routes/enquiries";
import adminRouter from "./routes/admin";
import projectsRouter from "./routes/projects";
import organisationsRouter from "./routes/organisations";
import projectCreationRouter from "./routes/projectCreation";
import staffRouter from "./routes/staff";
import enquiryOrganisationRouter from "./routes/enquiryOrganisation";
import { pool } from "./db";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const allowedOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:5173")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS"));
  },
  methods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(express.json({ limit: "1mb" }));
app.get("/", (_request, response) => response.status(200).json({
  name: "ARFTECH Platform API", version: "0.1.0",
  documentation: "See backend/README.md in the repository.",
}));
app.use("/api/v1/health", healthRouter);
app.use("/api/v1/enquiries", enquiryRouter);
// Mount the more specific projects router first so each request is authenticated once.
app.use("/api/v1/admin/projects", projectCreationRouter);
app.use("/api/v1/admin/projects", projectsRouter);
app.use("/api/v1/admin/organisations", organisationsRouter);
app.use("/api/v1/admin/enquiries", enquiryOrganisationRouter);
app.use("/api/v1/admin/staff", staffRouter);
app.use("/api/v1/admin", adminRouter);
app.use((_request, response) => response.status(404).json({
  success: false, error: { code: "NOT_FOUND", message: "The requested resource was not found." },
}));
const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  const message = error instanceof Error ? error.message : "Unexpected server error";
  const status = message === "Origin is not allowed by CORS" ? 403 : 500;
  response.status(status).json({
    success: false,
    error: { code: status === 403 ? "CORS_FORBIDDEN" : "INTERNAL_SERVER_ERROR",
      message: status === 403 ? "This origin is not allowed." : "An unexpected error occurred." },
  });
};
app.use(errorHandler);
const server = app.listen(port, () => console.log(`ARFTECH Platform API listening on port ${port}`));
const shutdown = (signal: string) => {
  console.log(`${signal} received; closing HTTP server`);
  server.close(async (error) => {
    if (error) { console.error("Error while closing server", error); process.exit(1); }
    if (pool) {
      await pool.end().catch((poolError: unknown) => {
        console.error("Error while closing database pool", poolError);
        process.exitCode = 1;
      });
    }
    process.exit(process.exitCode ?? 0);
  });
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
