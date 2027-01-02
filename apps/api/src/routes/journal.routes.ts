import { Router } from "express";
import { z } from "zod";
import {
  createJournalEntrySchema,
  journalSearchSchema,
  updateJournalEntrySchema
} from "@campus/shared";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { validate } from "../middleware/validate.js";
import {
  createJournalEntry,
  deleteJournalEntry,
  getJournalEntry,
  listJournalEntries,
  updateJournalEntry
} from "../services/journal.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const journalRouter = Router();
journalRouter.use(requireAuth);

journalRouter.get(
  "/",
  validate(journalSearchSchema, "query"),
  asyncHandler(async (req, res) => {
    const entries = await listJournalEntries(req.auth!.userId, req.query as never);
    res.json({ entries });
  })
);

journalRouter.get(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const entry = await getJournalEntry(req.auth!.userId, req.params.id!);
    res.json({ entry });
  })
);

journalRouter.post(
  "/",
  validate(createJournalEntrySchema),
  asyncHandler(async (req, res) => {
    const entry = await createJournalEntry(req.auth!.userId, req.body);
    res.status(201).json({ entry });
  })
);

journalRouter.patch(
  "/:id",
  validate(idParamSchema, "params"),
  validate(updateJournalEntrySchema),
  asyncHandler(async (req, res) => {
    const entry = await updateJournalEntry(req.auth!.userId, req.params.id!, req.body);
    res.json({ entry });
  })
);

journalRouter.delete(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    await deleteJournalEntry(req.auth!.userId, req.params.id!);
    res.json({ ok: true });
  })
);