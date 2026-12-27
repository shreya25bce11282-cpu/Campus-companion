import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { isRedisReady, redis } from "../config/redis.js";
import { tooManyRequests } from "../lib/errors.js";

interface LimiterOptions {
  name: string;
  windowSeconds: number;
  max: number;
  keyBy?: "ip" | "accountOrIp" | "ipAndEmail";
}

// Fallback store used only when Redis is offline in local dev or isolated tests
const memoryCounters = new Map<string, { count: number; resetAt: number }>();

async function incrementCounter(
  key: string,
  windowSeconds: number
): Promise<{ count: number; ttl: number }> {
  if (isRedisReady()) {
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, windowSeconds);
    }
    const ttl = await redis.ttl(key);
    return { count, ttl: ttl > 0 ? ttl : windowSeconds };
  }

  const now = Date.now();
  const entry = memoryCounters.get(key);
  if (!entry || entry.resetAt <= now) {
    memoryCounters.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { count: 1, ttl: windowSeconds };
  }
  entry.count += 1;
  return { count: entry.count, ttl: Math.ceil((entry.resetAt - now) / 1000) };
}

function buildKey(req: Request, options: LimiterOptions): string {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (options.keyBy === "accountOrIp") {
    const authUser = (req as Request & { auth?: { userId?: string } }).auth?.userId;
    return `rl:${options.name}:${authUser ? `u:${authUser}` : `ip:${ip}`}`;
  }
  if (options.keyBy === "ipAndEmail") {
    const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const emailPart = rawEmail ? `:e:${rawEmail.slice(0, 120)}` : "";
    return `rl:${options.name}:ip:${ip}${emailPart}`;
  }
  return `rl:${options.name}:ip:${ip}`;
}

export function createRateLimiter(options: LimiterOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Allow high-speed automated tests to run cleanly unless explicitly testing rate limits
    if (env.isTest && req.header("x-test-rate-limit") !== "true") {
      next();
      return;
    }

    try {
      const key = buildKey(req, options);
      const { count, ttl } = await incrementCounter(key, options.windowSeconds);
      const remaining = Math.max(0, options.max - count);

      res.setHeader("RateLimit-Limit", String(options.max));
      res.setHeader("RateLimit-Remaining", String(remaining));

      if (count > options.max) {
        res.setHeader("Retry-After", String(ttl));
        next(
          tooManyRequests(
            `Too many attempts. Please wait ${ttl} seconds and try again.`
          )
        );
        return;
      }

      next();
    } catch {
      // Fail open on transient Redis blips so students are never locked out of wellness tools
      next();
    }
  };
}

export const generalLimiter = createRateLimiter({
  name: "general",
  windowSeconds: 60,
  max: 120,
  keyBy: "ip"
});

export const authLimiter = createRateLimiter({
  name: "auth",
  windowSeconds: 15 * 60,
  max: 10,
  keyBy: "ipAndEmail"
});

export const passwordResetLimiter = createRateLimiter({
  name: "pwd_reset",
  windowSeconds: 15 * 60,
  max: 5,
  keyBy: "ipAndEmail"
});

export const aiChatLimiter = createRateLimiter({
  name: "ai_chat",
  windowSeconds: 5 * 60,
  max: 20,
  keyBy: "accountOrIp"
});

export const messagingLimiter = createRateLimiter({
  name: "messaging",
  windowSeconds: 60,
  max: 30,
  keyBy: "accountOrIp"
});

export const emergencyLimiter = createRateLimiter({
  name: "emergency",
  windowSeconds: 5 * 60,
  max: 15,
  keyBy: "accountOrIp"
});