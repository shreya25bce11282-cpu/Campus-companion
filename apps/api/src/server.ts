import http from "node:http";
import { createApp } from "./app.js";
import { env, getMissingCampusHelplineKeys } from "./config/env.js";
import { disconnectPrisma } from "./config/prisma.js";
import { connectRedis, disconnectRedis } from "./config/redis.js";
import { startBackgroundJobs, stopBackgroundJobs } from "./jobs/queue.js";
import { logger } from "./lib/logger.js";
import { attachSocketServer } from "./realtime/socket.js";

async function bootstrap() {
  const redisConnected = await connectRedis();
  if (!redisConnected) {
    logger.warn(
      "Redis is not reachable right now; using temporary in-memory fallback for rate limits and JWT blacklist."
    );
  }

  const missingHelplines = getMissingCampusHelplineKeys();
  if (missingHelplines.length > 0) {
    logger.warn(
      { missingHelplines },
      "Campus helpline config is incomplete. Verified national numbers (14416, 112) remain active; admins will see a warning banner."
    );
  }

  const app = createApp();
  const httpServer = http.createServer(app);
  attachSocketServer(httpServer);
  startBackgroundJobs();

  httpServer.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, mode: env.NODE_ENV, aiConfigured: Boolean(env.ANTHROPIC_API_KEY) },
      `${env.APP_NAME} API ready`
    );
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down gracefully...");
    stopBackgroundJobs();
    httpServer.close(async () => {
      await Promise.allSettled([disconnectPrisma(), disconnectRedis()]);
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

bootstrap().catch((err) => {
  logger.error({ err: err instanceof Error ? err.message : String(err) }, "Failed to start API");
  process.exit(1);
});