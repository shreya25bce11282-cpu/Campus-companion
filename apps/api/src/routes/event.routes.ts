import { Router } from "express";
import { z } from "zod";
import { createEventSchema } from "@campus/shared";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { validate } from "../middleware/validate.js";
import {
  cancelRsvp,
  createEvent,
  exportEventIcs,
  listEvents,
  rsvpEvent
} from "../services/event.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const eventRouter = Router();
eventRouter.use(requireAuth);

eventRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const events = await listEvents(req.auth!.userId);
    res.json({ events });
  })
);

eventRouter.post(
  "/",
  requireRole("admin", "counselor"),
  validate(createEventSchema),
  asyncHandler(async (req, res) => {
    const event = await createEvent(req.auth!.userId, req.body);
    res.status(201).json({ event });
  })
);

eventRouter.post(
  "/:id/rsvp",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const result = await rsvpEvent(req.auth!.userId, req.params.id!);
    res.json(result);
  })
);

eventRouter.delete(
  "/:id/rsvp",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const result = await cancelRsvp(req.auth!.userId, req.params.id!);
    res.json(result);
  })
);

eventRouter.get(
  "/:id/ics",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const { filename, ics } = await exportEventIcs(req.params.id!);
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(ics);
  })
);