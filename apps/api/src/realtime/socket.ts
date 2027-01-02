import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { createPeerMessageSchema } from "@campus/shared";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { isAccessTokenBlacklisted, verifyAccessToken } from "../lib/jwt.js";
import { logger } from "../lib/logger.js";
import { createPeerMessage } from "../services/peer.service.js";

interface AuthedSocket extends Socket {
  data: {
    userId: string;
    anonHandle: string;
    role: string;
  };
}

let ioInstance: Server | null = null;

export function attachSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      credentials: true,
      methods: ["GET", "POST"]
    },
    maxHttpBufferSize: 16 * 1024 // 16 KB cap protects memory from oversized WS frames
  });

  // Authenticate every WebSocket handshake with the same 15-minute access JWT
  io.use(async (socket, next) => {
    try {
      const token =
        typeof socket.handshake.auth?.token === "string"
          ? socket.handshake.auth.token
          : null;
      if (!token) {
        next(new Error("Authentication required"));
        return;
      }

      const payload = verifyAccessToken(token);
      if (await isAccessTokenBlacklisted(payload.jti)) {
        next(new Error("Session revoked"));
        return;
      }

      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, anonHandle: true, role: true, isActive: true }
      });
      if (!user || !user.isActive) {
        next(new Error("Account inactive"));
        return;
      }

      socket.data.userId = user.id;
      socket.data.anonHandle = user.anonHandle;
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error("Invalid token"));
    }
  });

  io.on("connection", (rawSocket) => {
    const socket = rawSocket as AuthedSocket;
    socket.join(`user:${socket.data.userId}`);

    socket.on("circle:join", (circleId: unknown) => {
      if (typeof circleId !== "string" || !circleId) return;
      socket.join(`circle:${circleId}`);
    });

    socket.on("circle:leave", (circleId: unknown) => {
      if (typeof circleId !== "string" || !circleId) return;
      socket.leave(`circle:${circleId}`);
    });

    socket.on(
      "circle:message",
      async (
        payload: { circleId?: string; content?: string },
        ack?: (res: { ok: boolean; error?: string; crisisTriggered?: boolean }) => void
      ) => {
        try {
          if (!payload?.circleId || typeof payload.circleId !== "string") {
            ack?.({ ok: false, error: "Invalid peer circle." });
            return;
          }
          const parsed = createPeerMessageSchema.safeParse({ content: payload.content });
          if (!parsed.success) {
            ack?.({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message." });
            return;
          }

          const result = await createPeerMessage({
            userId: socket.data.userId,
            circleId: payload.circleId,
            content: parsed.data.content
          });

          // Broadcast anonymous message payload ONLY (no userId, email, or real name)
          io.to(`circle:${payload.circleId}`).emit("circle:new_message", {
            ...result.message,
            isOwnMessage: false
          });

          ack?.({ ok: true, crisisTriggered: result.crisisTriggered });
        } catch (err) {
          logger.warn(
            { err: err instanceof Error ? err.message : String(err) },
            "Socket peer message failed"
          );
          ack?.({
            ok: false,
            error: err instanceof Error ? err.message : "Could not send message."
          });
        }
      }
    );
  });

  ioInstance = io;
  return io;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}

export function emitReactionUpdated(circleId: string, messageId: string): void {
  ioInstance?.to(`circle:${circleId}`).emit("circle:reaction_updated", {
    circleId,
    messageId
  });
}

export function emitUserNotification(
  userId: string,
  notification: { title: string; body: string }
): void {
  ioInstance?.to(`user:${userId}`).emit("notification:new", notification);
}