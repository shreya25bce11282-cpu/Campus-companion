import { Router } from "express";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { isRedisReady } from "../config/redis.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  let database: "ok" | "error" = "error";
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = "ok";
  } catch {
    database = "error";
  }

  const redisStatus = isRedisReady() ? "ok" : "degraded";
  const statusCode = database === "ok" ? 200 : 503;

  res.status(statusCode).json({
    status: database === "ok" ? "ok" : "degraded",
    service: env.APP_NAME,
    database,
    redis: redisStatus,
    aiConfigured: Boolean(env.ANTHROPIC_API_KEY),
    timestamp: new Date().toISOString()
  });
});