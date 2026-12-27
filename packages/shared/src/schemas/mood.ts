import { z } from "zod";
import { LIMITS, MOODS } from "../constants.js";

export const createMoodEntrySchema = z.object({
  mood: z.enum(MOODS),
  intensity: z.number().int().min(1).max(5),
  tags: z
    .array(z.string().trim().min(1).max(24))
    .max(LIMITS.MAX_TAGS)
    .default([]),
  note: z.string().trim().max(LIMITS.NOTE_MAX).optional(),
  checkInDate: z.string().datetime().optional()
});

export const moodQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(365).default(30)
});

export type CreateMoodEntryInput = z.infer<typeof createMoodEntrySchema>;
export type MoodQueryInput = z.infer<typeof moodQuerySchema>;