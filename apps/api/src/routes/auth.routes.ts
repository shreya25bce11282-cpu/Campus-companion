import { Router } from "express";
import {
  disableTotpSchema,
  forgotPasswordSchema,
  loginSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  signupSchema,
  totpCodeSchema,
  verifyEmailSchema
} from "@campus/shared";
import {
  getRefreshCookieOptions,
  REFRESH_COOKIE_NAME
} from "../lib/jwt.js";
import { unauthorized } from "../lib/errors.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { issueCsrfToken } from "../middleware/csrf.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { authLimiter, passwordResetLimiter } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import {
  beginTotpSetup,
  confirmTotpSetup,
  disableTotp,
  loginUser,
  logoutAllDevices,
  logoutSession,
  refreshUserSession,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  signupUser,
  verifyEmailToken
} from "../services/auth.service.js";

export const authRouter = Router();

authRouter.get("/csrf", (_req, res) => {
  const csrfToken = issueCsrfToken(res);
  res.json({ csrfToken });
});

authRouter.post(
  "/signup",
  authLimiter,
  validate(signupSchema),
  asyncHandler(async (req, res) => {
    const result = await signupUser({
      email: req.body.email,
      password: req.body.password,
      ipAddress: req.ip
    });
    res.status(201).json(result);
  })
);

authRouter.post(
  "/verify-email",
  validate(verifyEmailSchema),
  asyncHandler(async (req, res) => {
    const result = await verifyEmailToken(req.body.token, req.ip);
    res.json(result);
  })
);

authRouter.post(
  "/resend-verification",
  passwordResetLimiter,
  validate(resendVerificationSchema),
  asyncHandler(async (req, res) => {
    const result = await resendVerification(req.body.email);
    res.json(result);
  })
);

authRouter.post(
  "/login",
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await loginUser({
      email: req.body.email,
      password: req.body.password,
      totpCode: req.body.totpCode,
      userAgent: req.header("user-agent") ?? null,
      ipAddress: req.ip
    });

    if (result.requiresTwoFactor) {
      res.status(200).json({ requiresTwoFactor: true });
      return;
    }

    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
    const csrfToken = issueCsrfToken(res);
    res.json({
      requiresTwoFactor: false,
      accessToken: result.accessToken,
      csrfToken,
      user: result.user
    });
  })
);

authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof refreshToken !== "string" || !refreshToken) {
      throw unauthorized("No active session found.", "NO_REFRESH_COOKIE");
    }

    const result = await refreshUserSession({
      refreshToken,
      userAgent: req.header("user-agent") ?? null,
      ipAddress: req.ip
    });

    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
    const csrfToken = issueCsrfToken(res);
    res.json({
      accessToken: result.accessToken,
      csrfToken,
      user: result.user
    });
  })
);

authRouter.post(
  "/logout",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const refreshToken =
      typeof req.cookies?.[REFRESH_COOKIE_NAME] === "string"
        ? req.cookies[REFRESH_COOKIE_NAME]
        : undefined;

    await logoutSession({
      refreshToken,
      accessJti: req.auth?.jti,
      accessExp: req.auth?.exp,
      actorId: req.auth?.userId,
      ipAddress: req.ip
    });

    res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions(0));
    res.json({ ok: true });
  })
);

authRouter.post(
  "/logout-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    await logoutAllDevices({
      userId: req.auth!.userId,
      accessJti: req.auth?.jti,
      accessExp: req.auth?.exp,
      ipAddress: req.ip
    });
    res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions(0));
    res.json({ ok: true, message: "Signed out of all devices." });
  })
);

authRouter.post(
  "/forgot-password",
  passwordResetLimiter,
  validate(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    const result = await requestPasswordReset(req.body.email, req.ip);
    res.json(result);
  })
);

authRouter.post(
  "/reset-password",
  passwordResetLimiter,
  validate(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    const result = await resetPassword({
      token: req.body.token,
      newPassword: req.body.newPassword,
      ipAddress: req.ip
    });
    res.json(result);
  })
);

authRouter.post(
  "/2fa/setup",
  requireAuth,
  asyncHandler(async (req, res) => {
    const enrollment = await beginTotpSetup(req.auth!.userId);
    res.json(enrollment);
  })
);

authRouter.post(
  "/2fa/confirm",
  requireAuth,
  validate(totpCodeSchema),
  asyncHandler(async (req, res) => {
    const result = await confirmTotpSetup(req.auth!.userId, req.body.code, req.ip);
    res.json(result);
  })
);

authRouter.post(
  "/2fa/disable",
  requireAuth,
  validate(disableTotpSchema),
  asyncHandler(async (req, res) => {
    const result = await disableTotp({
      userId: req.auth!.userId,
      password: req.body.password,
      code: req.body.code,
      ipAddress: req.ip
    });
    res.json(result);
  })
);