import { Router } from "express";
import { z } from "zod";
import { createChatSessionSchema, sendChatMessageSchema } from "@campus/shared";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { aiChatLimiter } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import {
  createChatSession,
  deleteChatSession,
  getChatMessages,
  handleCompanionMessage,
  listChatSessions,
  markSessionHandedOff
} from "../services/ai.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const chatRouter = Router();
chatRouter.use(requireAuth);

chatRouter.get(
  "/sessions",
  asyncHandler(async (req, res) => {
    const sessions = await listChatSessions(req.auth!.userId);
    res.json({ sessions });
  })
);

chatRouter.post(
  "/sessions",
  validate(createChatSessionSchema),
  asyncHandler(async (req, res) => {
    const session = await createChatSession(
      req.auth!.userId,
      req.body.tone,
      req.body.title
    );
    res.status(201).json({ session });
  })
);

chatRouter.get(
  "/sessions/:id/messages",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const messages = await getChatMessages(req.auth!.userId, req.params.id!);
    res.json({ messages });
  })
);

chatRouter.post(
  "/sessions/:id/handoff",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const result = await markSessionHandedOff(req.auth!.userId, req.params.id!);
    res.json(result);
  })
);

chatRouter.delete(
  "/sessions/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    await deleteChatSession(req.auth!.userId, req.params.id!);
    res.json({ ok: true });
  })
);

// Standard JSON endpoint (useful for fallback clients and integration tests)
chatRouter.post(
  "/message",
  aiChatLimiter,
  validate(sendChatMessageSchema),
  asyncHandler(async (req, res) => {
    const result = await handleCompanionMessage({
      userId: req.auth!.userId,
      sessionId: req.body.sessionId,
      tone: req.body.tone,
      message: req.body.message,
      onToken: () => {}
    });
    res.json(result);
  })
);

// Server-Sent Events (SSE) streaming endpoint for calm word-by-word replies
chatRouter.post(
  "/stream",
  aiChatLimiter,
  validate(sendChatMessageSchema),
  async (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await handleCompanionMessage({
        userId: req.auth!.userId,
        sessionId: req.body.sessionId,
        tone: req.body.tone,
        message: req.body.message,
        onToken: (delta) => {
          sendEvent("token", { delta });
        }
      });

      if (result.type === "crisis") {
        sendEvent("crisis", { sessionId: result.sessionId, payload: result.payload });
      } else {
        sendEvent("done", {
          sessionId: result.sessionId,
          message: result.assistantMessage
        });
      }
    } catch (err) {
      sendEvent("error", {
        message:
          err instanceof Error
            ? err.message
            : "Could not complete your chat message right now."
      });
    } finally {
      res.end();
    }
  }
);