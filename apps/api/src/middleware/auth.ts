import type { NextFunction, Request, Response } from "express";
import type { Role } from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { forbidden, unauthorized } from "../lib/errors.js";
import { isAccessTokenBlacklisted, verifyAccessToken } from "../lib/jwt.js";

export interface AuthContext {
  userId: string;
  role: Role;
  jti: string;
  sessionId: string;
  exp?: number;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.header("authorization");
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    next(unauthorized("Please sign in to access this feature."));
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    const blacklisted = await isAccessTokenBlacklisted(payload.jti);
    if (blacklisted) {
      next(unauthorized("Your session has ended. Please sign in again.", "TOKEN_REVOKED"));
      return;
    }

    // Check active status and live role in DB so demotions or bans apply immediately
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true }
    });

    if (!user || !user.isActive) {
      next(unauthorized("Account is inactive or no longer exists.", "ACCOUNT_INACTIVE"));
      return;
    }

    req.auth = {
      userId: user.id,
      role: user.role,
      jti: payload.jti,
      sessionId: payload.sid,
      exp: payload.exp
    };
    next();
  } catch {
    next(unauthorized("Invalid or expired session. Please sign in again.", "TOKEN_INVALID"));
  }
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const payload = verifyAccessToken(token);
    const blacklisted = await isAccessTokenBlacklisted(payload.jti);
    if (!blacklisted) {
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, role: true, isActive: true }
      });
      if (user?.isActive) {
        req.auth = {
          userId: user.id,
          role: user.role,
          jti: payload.jti,
          sessionId: payload.sid,
          exp: payload.exp
        };
      }
    }
  } catch {
    // Ignore invalid optional tokens so public endpoints stay reachable
  }
  next();
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(unauthorized());
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      next(forbidden("You do not have permission for this area.", "ROLE_FORBIDDEN"));
      return;
    }
    next();
  };
}

// Reusable IDOR guard: ensures a student can only read/write their own record
export function assertOwnerOrRole(
  auth: AuthContext,
  ownerId: string,
  overrideRoles: Role[] = []
): void {
  if (auth.userId === ownerId) return;
  if (overrideRoles.includes(auth.role)) return;
  throw forbidden("You do not have access to this record.", "OWNERSHIP_DENIED");
}