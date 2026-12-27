import { z } from "zod";
import { LANGUAGES, LIMITS } from "../constants.js";

const timeHHMM = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:mm format (example: 22:30).");

const anonHandleSchema = z
  .string()
  .trim()
  .min(LIMITS.HANDLE_MIN, `Handle must be at least ${LIMITS.HANDLE_MIN} characters.`)
  .max(LIMITS.HANDLE_MAX, `Handle can be at most ${LIMITS.HANDLE_MAX} characters.`)
  .regex(/^[A-Za-z0-9_]+$/, "Use only letters, numbers, and underscores.");

export const onboardingSchema = z.object({
  anonHandle: anonHandleSchema,
  displayName: z.string().trim().max(60).optional(),
  hostel: z.string().trim().min(1).max(60).optional(),
  academicYear: z.number().int().min(1).max(6).optional(),
  branch: z.string().trim().min(1).max(80).optional(),
  preferredLanguage: z.enum(LANGUAGES).default("en"),
  interests: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  goals: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  crisisFlagOptIn: z.boolean().default(false),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: "Please confirm you understand how your data is handled." })
  })
});

export const updateProfileSchema = z.object({
  anonHandle: anonHandleSchema.optional(),
  displayName: z.string().trim().max(60).nullable().optional(),
  hostel: z.string().trim().max(60).nullable().optional(),
  academicYear: z.number().int().min(1).max(6).nullable().optional(),
  branch: z.string().trim().max(80).nullable().optional(),
  preferredLanguage: z.enum(LANGUAGES).optional(),
  interests: z.array(z.string().trim().min(1).max(32)).max(10).optional(),
  goals: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  weeklyReportOptIn: z.boolean().optional(),
  crisisFlagOptIn: z.boolean().optional(),
  quietHoursStart: timeHHMM.nullable().optional(),
  quietHoursEnd: timeHHMM.nullable().optional()
});

export const trustedContactSchema = z.object({
  trustedContactName: z.string().trim().min(1).max(80).nullable(),
  trustedContactPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{8,18}$/, "Enter a valid phone number.")
    .nullable()
    .optional(),
  trustedContactEmail: z.string().trim().toLowerCase().email().max(254).nullable().optional(),
  trustedContactOptIn: z.boolean()
});

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(10).max(500)
  })
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Enter your current password to confirm deletion.").max(LIMITS.PASSWORD_MAX),
  confirmation: z.literal("DELETE", {
    errorMap: () => ({ message: "Type DELETE in uppercase to confirm permanent removal." })
  })
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type TrustedContactInput = z.infer<typeof trustedContactSchema>;
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;