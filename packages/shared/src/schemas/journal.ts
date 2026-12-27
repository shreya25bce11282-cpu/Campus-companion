import { z } from "zod";
import { JOURNAL_TYPES, LIMITS, MOODS } from "../constants.js";

export const cbtThoughtRecordSchema = z.object({
  situation: z.string().trim().min(1, "Describe what happened.").max(1500),
  automaticThought: z.string().trim().min(1, "Capture the thought that came up.").max(1500),
  emotions: z.string().trim().min(1, "Name the feeling.").max(500),
  evidenceFor: z.string().trim().max(1500).default(""),
  evidenceAgainst: z.string().trim().max(1500).default(""),
  balancedThought: z.string().trim().min(1, "Write a kinder, balanced perspective.").max(1500)
});

export const createJournalEntrySchema = z.object({
  type: z.enum(JOURNAL_TYPES).default("freeform"),
  title: z.string().trim().max(140).optional(),
  content: z.string().trim().min(1, "Write a few words before saving.").max(LIMITS.JOURNAL_MAX),
  mood: z.enum(MOODS).optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(LIMITS.MAX_TAGS).default([])
});

export const updateJournalEntrySchema = z.object({
  title: z.string().trim().max(140).nullable().optional(),
  content: z.string().trim().min(1).max(LIMITS.JOURNAL_MAX).optional(),
  mood: z.enum(MOODS).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(LIMITS.MAX_TAGS).optional()
});

export const journalSearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(JOURNAL_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50)
});

export type CbtThoughtRecord = z.infer<typeof cbtThoughtRecordSchema>;
export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;
export type UpdateJournalEntryInput = z.infer<typeof updateJournalEntrySchema>;
export type JournalSearchInput = z.infer<typeof journalSearchSchema>;