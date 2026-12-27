import { z } from "zod";
import {
  CRISIS_FLAG_STATUSES,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
  ROLES
} from "../constants.js";

export const createReportSchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: z.string().uuid(),
  reason: z.enum([
    "harassment",
    "self_harm_concern",
    "hate_speech",
    "spam",
    "privacy_leak",
    "other"
  ]),
  details: z.string().trim().max(500).optional()
});

export const blockUserByHandleSchema = z.object({
  anonHandle: z.string().trim().min(3).max(24)
});

export const updateReportSchema = z.object({
  status: z.enum(REPORT_STATUSES),
  hideTarget: z.boolean().optional()
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional()
});

export const updateCrisisFlagSchema = z.object({
  status: z.enum(CRISIS_FLAG_STATUSES),
  resolutionNote: z.string().trim().max(500).optional()
});

export const emergencyNotifySchema = z.object({
  source: z.enum(["sos_sheet", "chat"]).default("sos_sheet"),
  notifyTrustedContact: z.boolean().default(false),
  sendAnonymousCrisisFlag: z.boolean().default(false),
  categories: z.array(z.string().trim().max(40)).max(6).default([])
});

export const globalSearchSchema = z.object({
  q: z.string().trim().min(1).max(80)
});

export type CreateReportInput = z.infer<typeof createReportSchema>;
export type UpdateReportInput = z.infer<typeof updateReportSchema>;
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;
export type EmergencyNotifyInput = z.infer<typeof emergencyNotifySchema>;