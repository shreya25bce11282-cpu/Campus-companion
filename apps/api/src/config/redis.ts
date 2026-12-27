import { Redis } from "ioredis";
import { env } from "./env.js";

// Single Redis connection shared across rate limiters, JWT blacklist, and job queue.
// Upstash URLs starting with rediss:// automatically negotiate TLS.
export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 2,
  enableReadyCheck: true,
  lazyConnect: true,
  retryStrategy(times) {
    if (env.isTest && times > 2) return null;
    return Math.min(times * 200, 3000);
  }
});

let loggedErrorOnce = false;
redis.on("error", (err) => {
  if (!loggedErrorOnce && !env.isTest) {
    // Log a concise message without leaking connection strings or credentials
    console.warn(`Redis connection warning: ${err.message}`);
    loggedErrorOnce = true;
  }
});

redis.on("ready", () => {
  loggedErrorOnce = false;
});

export function isRedisReady(): boolean {
  return redis.status === "ready";
}

export async function connectRedis(): Promise<boolean> {
  if (redis.status === "ready") return true;
  try {
    await redis.connect();
    return true;
  } catch {
    return false;
  }
}

export async function disconnectRedis(): Promise<void> {
  if (redis.status === "end") return;
  try {
    await redis.quit();
  } catch {
    redis.disconnect();
  }
}