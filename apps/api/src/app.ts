import express from "express";
import pinoHttp from "pino-http";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { csrfProtection } from "./middleware/csrf.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { generalLimiter } from "./middleware/rate-limit.js";
import { requestIdMiddleware } from "./middleware/request-id.js";
import { applySecurityMiddleware } from "./middleware/security.js";
import { adminRouter } from "./routes/admin.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { chatRouter } from "./routes/chat.routes.js";
import { counselingRouter } from "./routes/counseling.routes.js";
import { emergencyRouter } from "./routes/emergency.routes.js";
import { eventRouter } from "./routes/event.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { journalRouter } from "./routes/journal.routes.js";
import { moderationRouter } from "./routes/moderation.routes.js";
import { moodRouter } from "./routes/mood.routes.js";
import { peerRouter } from "./routes/peer.routes.js";
import { resourceRouter } from "./routes/resource.routes.js";
import { searchRouter } from "./routes/search.routes.js";
import { userRouter } from "./routes/user.routes.js";
import { wellnessRouter } from "./routes/wellness.routes.js";

export function createApp() {
  const app = express();

  app.use(requestIdMiddleware);
  applySecurityMiddleware(app);

  if (!env.isTest) {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => (req as express.Request).requestId ?? "req"
      })
    );
  }

  app.use("/api", generalLimiter);
  app.use("/api/health", healthRouter);

  // Enforce double-submit CSRF protection on all state-changing API requests.
  // Clients bootstrap the cookie with GET /api/auth/csrf on first load.
  app.use("/api", csrfProtection);

  app.use("/api/auth", authRouter);
  app.use("/api/users", userRouter);
  app.use("/api/moods", moodRouter);
  app.use("/api/journal", journalRouter);
  app.use("/api/chat", chatRouter);
  app.use("/api/emergency", emergencyRouter);
  app.use("/api/peer", peerRouter);
  app.use("/api/counseling", counselingRouter);
  app.use("/api/resources", resourceRouter);
  app.use("/api/wellness", wellnessRouter);
  app.use("/api/events", eventRouter);
  app.use("/api/moderation", moderationRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/search", searchRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}