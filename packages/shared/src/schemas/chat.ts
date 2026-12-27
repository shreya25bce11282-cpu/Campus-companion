import { z } from "zod";
import { COMPANION_TONES, LIMITS } from "../constants.js";

export const createChatSessionSchema = z.object({
  tone: z.enum(COMPANION_TONES).default("warm"),
  title: z.string().trim().max(80).optional()
});

export const updateChatSessionSchema = z.object({
  tone: z.enum(COMPANION_TONES).optional(),
  handedOffToCounselor: z.boolean().optional()
});

export const sendChatMessageSchema = z.object({
  sessionId: z.string().uuid().optional(),
  tone: z.enum(COMPANION_TONES).default("warm"),
  message: z
    .string()
    .trim()
    .min(1, "Type a message to share.")
    .max(LIMITS.CHAT_MESSAGE_MAX, `Keep messages under ${LIMITS.CHAT_MESSAGE_MAX} characters.`)
});

export type CreateChatSessionInput = z.infer<typeof createChatSessionSchema>;
export type SendChatMessageInput = z.infer<typeof sendChatMessageSchema>;