import { Router } from "express";
import { z } from "zod";
import { createMoodEntrySchema, moodQuerySchema } from "@campus/shared";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { validate } from "../middleware/validate.js";
import {
  createMoodEntry,
  deleteMoodEntry,
  getMoodSummary,
  listMoodEntries
} from "../services/mood.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const moodRouter = Router();
moodRouter.use(requireAuth);

moodRouter.get(
  "/",
  validate(moodQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    const days = Number(req.query.days ?? 30);
    const entries = await listMoodEntries(req.auth!.userId, days);
    res.json({ entries });
  })
);

moodRouter.get(
  "/summary",
  validate(moodQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    const days = Number(req.query.days ?? 90);
    const summary = await getMoodSummary(req.auth!.userId, days);
    res.json(summary);
  })
);

moodRouter.post(
  "/",
  validate(createMoodEntrySchema),
  asyncHandler(async (req, res) => {
    const entry = await createMoodEntry(req.auth!.userId, req.body);
    res.status(201).json({ entry });
  })
);

moodRouter.delete(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    await deleteMoodEntry(req.auth!.userId, req.params.id!);
    res.json({ ok: true });
  })
);