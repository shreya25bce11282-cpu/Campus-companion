import { Router } from "express";
import { emergencyNotifySchema } from "@campus/shared";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { emergencyLimiter } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import {
  getEmergencyConfigPayload,
  triggerEmergencyNotification
} from "../services/emergency.service.js";

export const emergencyRouter = Router();

// Public so even signed-out students can reach helplines in one tap
emergencyRouter.get("/helplines", (_req, res) => {
  res.json(getEmergencyConfigPayload());
});

emergencyRouter.post(
  "/notify",
  requireAuth,
  emergencyLimiter,
  validate(emergencyNotifySchema),
  asyncHandler(async (req, res) => {
    const result = await triggerEmergencyNotification({
      userId: req.auth!.userId,
      source: req.body.source,
      notifyTrustedContact: req.body.notifyTrustedContact,
      sendAnonymousCrisisFlag: req.body.sendAnonymousCrisisFlag,
      categories: req.body.categories,
      ipAddress: req.ip
    });
    res.json(result);
  })
);