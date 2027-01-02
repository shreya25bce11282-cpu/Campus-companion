import { Router } from "express";
import { z } from "zod";
import {
  createPeerMessageSchema,
  peerMessageQuerySchema,
  toggleReactionSchema,
  updateBuddyMatchSchema
} from "@campus/shared";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { messagingLimiter } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import { emitReactionUpdated, getSocketServer } from "../realtime/socket.js";
import {
  checkInChallenge,
  createOrRespondBuddyMatch,
  createPeerMessage,
  getBuddySuggestions,
  listCircleMessages,
  listCommunityChallenges,
  listPeerCircles,
  togglePeerReaction,
  updateBuddyMatchStatus
} from "../services/peer.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const peerRouter = Router();
peerRouter.use(requireAuth);

peerRouter.get(
  "/circles",
  asyncHandler(async (_req, res) => {
    const circles = await listPeerCircles();
    res.json({ circles });
  })
);

peerRouter.get(
  "/circles/:id/messages",
  validate(idParamSchema, "params"),
  validate(peerMessageQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    const messages = await listCircleMessages({
      userId: req.auth!.userId,
      circleId: req.params.id!,
      limit: Number(req.query.limit ?? 50),
      before: typeof req.query.before === "string" ? req.query.before : undefined
    });
    res.json({ messages });
  })
);

peerRouter.post(
  "/circles/:id/messages",
  messagingLimiter,
  validate(idParamSchema, "params"),
  validate(createPeerMessageSchema),
  asyncHandler(async (req, res) => {
    const result = await createPeerMessage({
      userId: req.auth!.userId,
      circleId: req.params.id!,
      content: req.body.content
    });
    getSocketServer()?.to(`circle:${req.params.id!}`).emit("circle:new_message", {
      ...result.message,
      isOwnMessage: false
    });
    res.status(201).json(result);
  })
);

peerRouter.post(
  "/messages/:id/reactions",
  messagingLimiter,
  validate(idParamSchema, "params"),
  validate(toggleReactionSchema),
  asyncHandler(async (req, res) => {
    const result = await togglePeerReaction({
      userId: req.auth!.userId,
      messageId: req.params.id!,
      emoji: req.body.emoji
    });
    emitReactionUpdated(result.circleId, req.params.id!);
    res.json(result);
  })
);

peerRouter.get(
  "/buddies",
  asyncHandler(async (req, res) => {
    const data = await getBuddySuggestions(req.auth!.userId);
    res.json(data);
  })
);

peerRouter.post(
  "/buddies/:id",
  validate(idParamSchema, "params"),
  validate(updateBuddyMatchSchema),
  asyncHandler(async (req, res) => {
    const match = await createOrRespondBuddyMatch({
      userId: req.auth!.userId,
      targetUserId: req.params.id!,
      status: req.body.status
    });
    res.status(201).json({ match });
  })
);

peerRouter.patch(
  "/buddies/matches/:id",
  validate(idParamSchema, "params"),
  validate(updateBuddyMatchSchema),
  asyncHandler(async (req, res) => {
    const match = await updateBuddyMatchStatus({
      userId: req.auth!.userId,
      matchId: req.params.id!,
      status: req.body.status
    });
    res.json({ match });
  })
);

peerRouter.get(
  "/challenges",
  asyncHandler(async (req, res) => {
    const challenges = await listCommunityChallenges(req.auth!.userId);
    res.json({ challenges });
  })
);

peerRouter.post(
  "/challenges/:id/check-in",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const progress = await checkInChallenge(req.auth!.userId, req.params.id!);
    res.json({ progress });
  })
);