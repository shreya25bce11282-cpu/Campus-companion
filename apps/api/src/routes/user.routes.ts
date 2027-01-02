import { Router } from "express";
import {
  deleteAccountSchema,
  onboardingSchema,
  pushSubscriptionSchema,
  trustedContactSchema,
  updateProfileSchema
} from "@campus/shared";
import { getRefreshCookieOptions, REFRESH_COOKIE_NAME } from "../lib/jwt.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { validate } from "../middleware/validate.js";
import {
  completeOnboarding,
  deleteMyAccount,
  exportMyData,
  getMyProfile,
  savePushSubscription,
  updateProfile,
  updateTrustedContact
} from "../services/user.service.js";

export const userRouter = Router();

userRouter.use(requireAuth);

userRouter.get(
  "/me",
  asyncHandler(async (req, res) => {
    const profile = await getMyProfile(req.auth!.userId);
    res.json({ user: profile });
  })
);

userRouter.post(
  "/onboarding",
  validate(onboardingSchema),
  asyncHandler(async (req, res) => {
    const profile = await completeOnboarding(req.auth!.userId, req.body, req.ip);
    res.json({ user: profile });
  })
);

userRouter.patch(
  "/me",
  validate(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const profile = await updateProfile(req.auth!.userId, req.body);
    res.json({ user: profile });
  })
);

userRouter.put(
  "/trusted-contact",
  validate(trustedContactSchema),
  asyncHandler(async (req, res) => {
    const profile = await updateTrustedContact(req.auth!.userId, req.body, req.ip);
    res.json({ user: profile });
  })
);

userRouter.post(
  "/push-subscription",
  validate(pushSubscriptionSchema),
  asyncHandler(async (req, res) => {
    const result = await savePushSubscription(req.auth!.userId, req.body);
    res.status(201).json(result);
  })
);

userRouter.get(
  "/export",
  asyncHandler(async (req, res) => {
    const bundle = await exportMyData(req.auth!.userId, req.ip);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="campus-companion-export-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.json(bundle);
  })
);

userRouter.delete(
  "/me",
  validate(deleteAccountSchema),
  asyncHandler(async (req, res) => {
    const result = await deleteMyAccount({
      userId: req.auth!.userId,
      password: req.body.password,
      accessJti: req.auth?.jti,
      accessExp: req.auth?.exp,
      ipAddress: req.ip
    });
    res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions(0));
    res.json(result);
  })
);