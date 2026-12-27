import { z } from "zod";
import { ALLOWED_REACTIONS, LIMITS } from "../constants.js";

export const createPeerMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Write something supportive before sending.")
    .max(LIMITS.PEER_MESSAGE_MAX)
});

export const toggleReactionSchema = z.object({
  emoji: z.enum(ALLOWED_REACTIONS)
});

export const updateBuddyMatchSchema = z.object({
  status: z.enum(["accepted", "declined"])
});

export const peerMessageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.string().datetime().optional()
});

export type CreatePeerMessageInput = z.infer<typeof createPeerMessageSchema>;
export type ToggleReactionInput = z.infer<typeof toggleReactionSchema>;
export type UpdateBuddyMatchInput = z.infer<typeof updateBuddyMatchSchema>;