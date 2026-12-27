import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { randomToken, timingSafeEqualStrings } from "../lib/crypto.js";
import { forbidden } from "../lib/errors.js";
import { CSRF_COOKIE_NAME, getCsrfCookieOptions } from "../lib/jwt.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function signNonce(nonce: string): string {
  return crypto
    .createHmac("sha256", env.CSRF_SECRET)
    .update(nonce)
    .digest("base64url");
}

function isValidSignedToken(token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [nonce, sig] = parts;
  if (!nonce || !sig) return false;
  const expected = signNonce(nonce);
  return timingSafeEqualStrings(sig, expected);
}

// Issues a fresh signed CSRF cookie that the frontend echoes back in X-CSRF-Token
export function issueCsrfToken(res: Response): string {
  const nonce = randomToken(24);
  const token = `${nonce}.${signNonce(nonce)}`;
  res.cookie(CSRF_COOKIE_NAME, token, getCsrfCookieOptions());
  return token;
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  // Skip CSRF check ONLY if request carries an explicit Authorization Bearer token
  // with NO refresh cookie (e.g. non-browser API test clients). Cookie-backed calls
  // such as /api/auth/refresh, /api/auth/logout, and browser sessions are always checked.
  const hasOrigin = req.header("origin");
  if (hasOrigin) {
    const normalized = hasOrigin.replace(/\/$/, "");
    if (!env.allowedOrigins.includes(normalized)) {
      next(forbidden("Cross-origin state change rejected.", "CSRF_ORIGIN_MISMATCH"));
      return;
    }
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.header("x-csrf-token");

  if (
    typeof cookieToken !== "string" ||
    typeof headerToken !== "string" ||
    !cookieToken ||
    !headerToken ||
    !timingSafeEqualStrings(cookieToken, headerToken) ||
    !isValidSignedToken(cookieToken)
  ) {
    next(
      forbidden(
        "Security token missing or expired. Please refresh the page and try again.",
        "CSRF_INVALID"
      )
    );
    return;
  }

  next();
}