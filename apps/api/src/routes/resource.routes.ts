import { Router } from "express";
import { z } from "zod";
import {
  createResourceSchema,
  resourceQuerySchema,
  updateResourceProgressSchema
} from "@campus/shared";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { validate } from "../middleware/validate.js";
import {
  createResource,
  deleteResource,
  getRecommendedResources,
  listResources,
  updateResourceProgress
} from "../services/resource.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const resourceRouter = Router();
resourceRouter.use(requireAuth);

resourceRouter.get(
  "/",
  validate(resourceQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    const resources = await listResources({
      userId: req.auth!.userId,
      q: typeof req.query.q === "string" ? req.query.q : undefined,
      type: req.query.type as never,
      tag: typeof req.query.tag === "string" ? req.query.tag : undefined,
      language: req.query.language as never,
      bookmarkedOnly: Boolean(req.query.bookmarkedOnly)
    });
    res.json({ resources });
  })
);

resourceRouter.get(
  "/recommended",
  asyncHandler(async (req, res) => {
    const resources = await getRecommendedResources(req.auth!.userId);
    res.json({ resources });
  })
);

resourceRouter.patch(
  "/:id/progress",
  validate(idParamSchema, "params"),
  validate(updateResourceProgressSchema),
  asyncHandler(async (req, res) => {
    const progress = await updateResourceProgress({
      userId: req.auth!.userId,
      resourceId: req.params.id!,
      bookmarked: req.body.bookmarked,
      progressPercent: req.body.progressPercent
    });
    res.json({ progress });
  })
);

resourceRouter.post(
  "/",
  requireRole("admin", "counselor"),
  validate(createResourceSchema),
  asyncHandler(async (req, res) => {
    const resource = await createResource(req.auth!.userId, req.body);
    res.status(201).json({ resource });
  })
);

resourceRouter.delete(
  "/:id",
  requireRole("admin"),
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    await deleteResource(req.params.id!);
    res.json({ ok: true });
  })
);