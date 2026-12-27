import crypto from "node:crypto";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { Role } from "@campus/shared";
import { env } from "../config/env.js";
import { isRedisReady, redis } from "../config/redis.js";

export const REFRESH_COOKIE_NAME = "cc_refresh";
export const CSRF_COOKIE_NAME = "cc_csrf";

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  jti: string;
  sid: string;
  type: "access";
  exp?: number;
  iat?: number;
}

export interface RefreshTokenPayload {
  sub: string;
  fid: string;
  jti: string;
  type: "refresh";
  exp?: number;
  iat?: number;
}

export function signAccessToken(params: {
  userId: string;
  role: Role;
  sessionId: string;
}): { token: string; jti: string } {
  const jti = crypto.randomUUID();
  const options: SignOptions = {
    algorithm: "HS256",
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"]
  };
  const token = jwt.sign(
    {
      sub: params.userId,
      role: params.role,
      jti,
      sid: params.sessionId,
      type: "access"
    },
    env.JWT_ACCESS_SECRET,
    options
  );
  return { token, jti };
}

export function signRefreshToken(params: {
  userId: string;
  familyId: string;
}): { token: string; jti: string; expiresAt: Date } {
  const jti = crypto.randomUUID();
  const options: SignOptions = {
    algorithm: "HS256",
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"]
  };
  const token = jwt.sign(
    {
      sub: params.userId,
      fid: params.familyId,
      jti,
      type: "refresh"
    },
    env.JWT_REFRESH_SECRET,
    options
  );

  const decoded = jwt.decode(token) as { exp?: number } | null;
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  return { token, jti, expiresAt };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    algorithms: ["HS256"]
  }) as AccessTokenPayload;
  // Prevent a refresh token or tampered payload from impersonating an access token
  if (payload.type !== "access" || !payload.sub || !payload.jti) {
    throw new Error("Invalid access token type");
  }
  return payload;
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const payload = jwt.verify(token, env.JWT_REFRESH_SECRET, {
    algorithms: ["HS256"]
  }) as RefreshTokenPayload;
  if (payload.type !== "refresh" || !payload.sub || !payload.fid || !payload.jti) {
    throw new Error("Invalid refresh token type");
  }
  return payload;
}

export function getRefreshCookieOptions(maxAgeMs = 7 * 24 * 60 * 60 * 1000) {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: "strict" as const,
    path: "/api/auth",
    maxAge: maxAgeMs,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {})
  };
}

export function getCsrfCookieOptions() {
  return {
    httpOnly: false, // JS reads this cookie to echo it back in X-CSRF-Token header
    secure: env.cookieSecure,
    sameSite: "strict" as const,
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {})
  };
}

// In-memory fallback used only if Redis is temporarily unavailable in local dev/tests
const localBlacklist = new Map<string, number>();

export async function blacklistAccessToken(jti: string, expUnixSeconds?: number): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSeconds = Math.max((expUnixSeconds ?? nowSec + 900) - nowSec, 60);

  if (isRedisReady()) {
    await redis.set(`bl:jwt:${jti}`, "1", "EX", ttlSeconds);
    return;
  }
  localBlacklist.set(jti, Date.now() + ttlSeconds * 1000);
}

export async function isAccessTokenBlacklisted(jti: string): Promise<boolean> {
  if (isRedisReady()) {
    const found = await redis.exists(`bl:jwt:${jti}`);
    return found === 1;
  }
  const expiresAt = localBlacklist.get(jti);
  if (!expiresAt) return false;
  if (expiresAt < Date.now()) {
    localBlacklist.delete(jti);
    return false;
  }
  return true;
}