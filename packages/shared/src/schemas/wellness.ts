import { z } from "zod";
import { HABIT_TYPES, LANGUAGES, LIMITS, MOODS, RESOURCE_TYPES } from "../constants.js";

// Resources
export const createResourceSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens only.")
    .min(3)
    .max(80),
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(10).max(300),
  body: z.string().trim().min(10).max(20000),
  type: z.enum(RESOURCE_TYPES),
  mediaUrl: z.string().url().max(500).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(180).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(LIMITS.MAX_TAGS).default([]),
  recommendedForMoods: z.array(z.enum(MOODS)).max(5).default([]),
  language: z.enum(LANGUAGES).default("en"),
  isPublished: z.boolean().default(true)
});

export const updateResourceProgressSchema = z.object({
  bookmarked: z.boolean().optional(),
  progressPercent: z.number().int().min(0).max(100).optional()
});

export const resourceQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(RESOURCE_TYPES).optional(),
  tag: z.string().trim().max(32).optional(),
  language: z.enum(LANGUAGES).optional(),
  bookmarkedOnly: z.coerce.boolean().optional()
});

// Study wellness
export const createExamSchema = z.object({
  subject: z.string().trim().min(2).max(100),
  examDate: z.string().datetime(),
  stressLevel: z.number().int().min(1).max(5).default(3)
});

export const createPomodoroSchema = z.object({
  durationMinutes: z.number().int().min(5).max(90),
  moodBefore: z.enum(MOODS).optional(),
  moodAfter: z.enum(MOODS).optional()
});

// Sleep & habits
export const logHabitSchema = z.object({
  habit: z.enum(HABIT_TYPES),
  value: z.number().min(0).max(24),
  logDate: z.string().datetime().optional()
});

// Letter to future me
export const createFutureLetterSchema = z.object({
  title: z.string().trim().max(120).optional(),
  content: z.string().trim().min(5).max(LIMITS.JOURNAL_MAX),
  deliverAt: z.string().datetime()
});

// Wins wall
export const createWinPostSchema = z.object({
  content: z.string().trim().min(3, "Share even a tiny win.").max(280)
});

// Anonymous mentor Q&A
export const createMentorQuestionSchema = z.object({
  topic: z.string().trim().min(2).max(40),
  question: z.string().trim().min(10, "Add a little context so mentors can help.").max(600)
});

export const createMentorAnswerSchema = z.object({
  answer: z.string().trim().min(10).max(1500)
});

// Campus events
export const createEventSchema = z.object({
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(10).max(2000),
  location: z.string().trim().min(2).max(160),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  capacity: z.number().int().min(1).max(1000),
  tags: z.array(z.string().trim().min(1).max(24)).max(LIMITS.MAX_TAGS).default([])
});

export type CreateResourceInput = z.infer<typeof createResourceSchema>;
export type CreateExamInput = z.infer<typeof createExamSchema>;
export type CreatePomodoroInput = z.infer<typeof createPomodoroSchema>;
export type LogHabitInput = z.infer<typeof logHabitSchema>;
export type CreateFutureLetterInput = z.infer<typeof createFutureLetterSchema>;
export type CreateEventInput = z.infer<typeof createEventSchema>;