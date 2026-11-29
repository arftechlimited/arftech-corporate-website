import { Router } from "express";

const router = Router();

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

export default router;
