import { Router } from "express";
import { z } from "zod";
import {
  anonymousFeedbackSchema,
  bookAppointmentSchema,
  replaceAvailabilitySchema,
  rescheduleAppointmentSchema,
  saveCounselorNoteSchema,
  saveReflectionSchema,
  updateCrisisFlagSchema
} from "@campus/shared";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { validate } from "../middleware/validate.js";
import { updateCrisisFlagStatus } from "../services/admin.service.js";
import {
  bookAppointment,
  cancelAppointment,
  getCounselorAvailableSlots,
  listCounselorAppointments,
  listCounselors,
  listOptInCrisisFlags,
  listStudentAppointments,
  replaceCounselorAvailability,
  rescheduleAppointment,
  saveCounselorNote,
  saveStudentReflection,
  submitAnonymousFeedback
} from "../services/counseling.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const counselingRouter = Router();
counselingRouter.use(requireAuth);

counselingRouter.get(
  "/counselors",
  asyncHandler(async (_req, res) => {
    const counselors = await listCounselors();
    res.json({ counselors });
  })
);

counselingRouter.get(
  "/counselors/:id/slots",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const slots = await getCounselorAvailableSlots(req.params.id!, 7);
    res.json({ slots });
  })
);

counselingRouter.get(
  "/appointments",
  asyncHandler(async (req, res) => {
    const appointments = await listStudentAppointments(req.auth!.userId);
    res.json({ appointments });
  })
);

counselingRouter.post(
  "/appointments",
  validate(bookAppointmentSchema),
  asyncHandler(async (req, res) => {
    const appointment = await bookAppointment({
      studentId: req.auth!.userId,
      input: req.body,
      ipAddress: req.ip
    });
    res.status(201).json({ appointment });
  })
);

counselingRouter.patch(
  "/appointments/:id/reschedule",
  validate(idParamSchema, "params"),
  validate(rescheduleAppointmentSchema),
  asyncHandler(async (req, res) => {
    const appointment = await rescheduleAppointment({
      studentId: req.auth!.userId,
      appointmentId: req.params.id!,
      startAtIso: req.body.startAt,
      mode: req.body.mode
    });
    res.json({ appointment });
  })
);

counselingRouter.post(
  "/appointments/:id/cancel",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const result = await cancelAppointment({
      userId: req.auth!.userId,
      role: req.auth!.role,
      appointmentId: req.params.id!,
      ipAddress: req.ip
    });
    res.json(result);
  })
);

counselingRouter.put(
  "/appointments/:id/reflection",
  validate(idParamSchema, "params"),
  validate(saveReflectionSchema),
  asyncHandler(async (req, res) => {
    const result = await saveStudentReflection({
      studentId: req.auth!.userId,
      appointmentId: req.params.id!,
      reflection: req.body.reflection
    });
    res.json(result);
  })
);

counselingRouter.post(
  "/feedback",
  validate(anonymousFeedbackSchema),
  asyncHandler(async (req, res) => {
    const result = await submitAnonymousFeedback(req.body);
    res.status(201).json(result);
  })
);

// ---------------------------------------------------------------------------
// Counselor-only workspace routes
// ---------------------------------------------------------------------------

counselingRouter.get(
  "/counselor/appointments",
  requireRole("counselor"),
  asyncHandler(async (req, res) => {
    const appointments = await listCounselorAppointments(req.auth!.userId, req.ip);
    res.json({ appointments });
  })
);

counselingRouter.put(
  "/counselor/appointments/:id/note",
  requireRole("counselor"),
  validate(idParamSchema, "params"),
  validate(saveCounselorNoteSchema),
  asyncHandler(async (req, res) => {
    const result = await saveCounselorNote({
      counselorUserId: req.auth!.userId,
      appointmentId: req.params.id!,
      note: req.body.note,
      status: req.body.status,
      ipAddress: req.ip
    });
    res.json(result);
  })
);

counselingRouter.put(
  "/counselor/availability",
  requireRole("counselor"),
  validate(replaceAvailabilitySchema),
  asyncHandler(async (req, res) => {
    const slots = await replaceCounselorAvailability(req.auth!.userId, req.body);
    res.json({ slots });
  })
);

counselingRouter.get(
  "/counselor/crisis-flags",
  requireRole("counselor", "admin"),
  asyncHandler(async (_req, res) => {
    const flags = await listOptInCrisisFlags();
    res.json({ flags });
  })
);

counselingRouter.patch(
  "/counselor/crisis-flags/:id",
  requireRole("counselor", "admin"),
  validate(idParamSchema, "params"),
  validate(updateCrisisFlagSchema),
  asyncHandler(async (req, res) => {
    const flag = await updateCrisisFlagStatus({
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      flagId: req.params.id!,
      status: req.body.status,
      resolutionNote: req.body.resolutionNote,
      ipAddress: req.ip
    });
    res.json({ flag });
  })
);