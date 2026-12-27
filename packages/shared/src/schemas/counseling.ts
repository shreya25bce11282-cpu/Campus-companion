import { z } from "zod";
import { APPOINTMENT_MODES, APPOINTMENT_STATUSES, LIMITS } from "../constants.js";

const timeHHMM = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:mm format.");

export const bookAppointmentSchema = z.object({
  counselorId: z.string().uuid(),
  startAt: z.string().datetime(),
  mode: z.enum(APPOINTMENT_MODES).default("in_person"),
  studentNote: z.string().trim().max(LIMITS.NOTE_MAX).optional()
});

export const rescheduleAppointmentSchema = z.object({
  startAt: z.string().datetime(),
  mode: z.enum(APPOINTMENT_MODES).optional()
});

export const saveReflectionSchema = z.object({
  reflection: z.string().trim().min(1).max(LIMITS.JOURNAL_MAX)
});

export const saveCounselorNoteSchema = z.object({
  note: z.string().trim().min(1).max(LIMITS.JOURNAL_MAX),
  status: z.enum(APPOINTMENT_STATUSES).optional()
});

export const anonymousFeedbackSchema = z.object({
  counselorId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional()
});

export const availabilitySlotSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: timeHHMM,
  endTime: timeHHMM,
  slotMinutes: z.number().int().min(15).max(120).default(45),
  isActive: z.boolean().default(true)
});

export const replaceAvailabilitySchema = z.object({
  slots: z.array(availabilitySlotSchema).max(21)
});

export const updateCounselorProfileSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().min(10).max(1200).optional(),
  officeLocation: z.string().trim().max(120).nullable().optional(),
  specialties: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  isAcceptingBookings: z.boolean().optional()
});

export type BookAppointmentInput = z.infer<typeof bookAppointmentSchema>;
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;
export type AnonymousFeedbackInput = z.infer<typeof anonymousFeedbackSchema>;
export type ReplaceAvailabilityInput = z.infer<typeof replaceAvailabilitySchema>;