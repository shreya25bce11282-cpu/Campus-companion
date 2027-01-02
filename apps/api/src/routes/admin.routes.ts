import { Router } from "express";
import { z } from "zod";
import { adminUpdateUserSchema } from "@campus/shared";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { validate } from "../middleware/validate.js";
import {
  getCampusAnalytics,
  listAdminUsers,
  listAuditLogs,
  updateAdminUser
} from "../services/admin.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("admin"));

adminRouter.get(
  "/users",
  asyncHandler(async (_req, res) => {
    const users = await listAdminUsers();
    res.json({ users });
  })
);

adminRouter.patch(
  "/users/:id",
  validate(idParamSchema, "params"),
  validate(adminUpdateUserSchema),
  asyncHandler(async (req, res) => {
    const user = await updateAdminUser({
      adminId: req.auth!.userId,
      targetUserId: req.params.id!,
      input: req.body,
      ipAddress: req.ip
    });
    res.json({ user });
  })
);

adminRouter.get(
  "/audit-logs",
  asyncHandler(async (req, res) => {
    const limit = Number(req.query.limit ?? 100);
    const logs = await listAuditLogs(Number.isFinite(limit) ? limit : 100);
    res.json({ logs });
  })
);

adminRouter.get(
  "/analytics",
  asyncHandler(async (_req, res) => {
    const analytics = await getCampusAnalytics();
    res.json(analytics);
  })
);