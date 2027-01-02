import { Router } from "express";
import { z } from "zod";
import {
  blockUserByHandleSchema,
  createReportSchema,
  updateReportSchema
} from "@campus/shared";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { messagingLimiter } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import {
  blockUserByHandle,
  createReport,
  listBlockedUsers,
  listModerationQueue,
  resolveReport,
  unblockUser
} from "../services/moderation.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const moderationRouter = Router();
moderationRouter.use(requireAuth);

moderationRouter.post(
  "/reports",
  messagingLimiter,
  validate(createReportSchema),
  asyncHandler(async (req, res) => {
    const result = await createReport({
      reporterId: req.auth!.userId,
      input: req.body,
      ipAddress: req.ip
    });
    res.status(201).json(result);
  })
);

moderationRouter.get(
  "/blocks",
  asyncHandler(async (req, res) => {
    const blocks = await listBlockedUsers(req.auth!.userId);
    res.json({ blocks });
  })
);

moderationRouter.post(
  "/blocks",
  validate(blockUserByHandleSchema),
  asyncHandler(async (req, res) => {
    const result = await blockUserByHandle(req.auth!.userId, req.body.anonHandle);
    res.status(201).json(result);
  })
);

moderationRouter.delete(
  "/blocks/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    res.json(await unblockUser(req.auth!.userId, req.params.id!));
  })
);

// Moderator & admin queue routes
moderationRouter.get(
  "/queue",
  requireRole("moderator", "admin"),
  asyncHandler(async (_req, res) => {
    const reports = await listModerationQueue();
    res.json({ reports });
  })
);

moderationRouter.patch(
  "/queue/:id",
  requireRole("moderator", "admin"),
  validate(idParamSchema, "params"),
  validate(updateReportSchema),
  asyncHandler(async (req, res) => {
    const report = await resolveReport({
      moderatorId: req.auth!.userId,
      moderatorRole: req.auth!.role,
      reportId: req.params.id!,
      input: req.body,
      ipAddress: req.ip
    });
    res.json({ report });
  })
);