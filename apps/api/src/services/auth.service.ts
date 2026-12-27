import crypto from "node:crypto";
import type { SafeUserProfile } from "@campus/shared";
import { CONSENT_VERSION } from "@campus/shared";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import {
  createWrappedDataKey,
  decryptWithMasterKey,
  encryptWithMasterKey,
  generateAnonHandle,
  hashPassword,
  randomToken,
  sha256Hex,
  verifyPassword
} from "../lib/crypto.js";
import { badRequest, conflict, forbidden, locked, unauthorized } from "../lib/errors.js";
import {
  blacklistAccessToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken
} from "../lib/jwt.js";
import { generateTotpEnrollment, verifyTotpToken } from "../lib/totp.js";
import { recordAudit } from "./audit.service.js";
import { sendPasswordResetEmail, sendVerificationEmail } from "./email.service.js";

function assertAllowedCollegeDomain(email: string): void {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (!domain || !env.allowedEmailDomains.includes(domain)) {
    throw forbidden(
      `Signups are currently limited to approved college email domains (${env.allowedEmailDomains.join(", ")}).`,
      "DOMAIN_NOT_ALLOWED"
    );
  }
}

export function toSafeUserProfile(user: {
  id: string;
  email: string;
  role: SafeUserProfile["role"];
  emailVerifiedAt: Date | null;
  totpEnabled: boolean;
  onboardingComplete: boolean;
  anonHandle: string;
  displayName: string | null;
  hostel: string | null;
  academicYear: number | null;
  branch: string | null;
  preferredLanguage: SafeUserProfile["preferredLanguage"];
  interests: string[];
  goals: string[];
  consentAcceptedAt: Date | null;
  consentVersion: string | null;
  crisisFlagOptIn: boolean;
  trustedContactName: string | null;
  trustedContactPhone: string | null;
  trustedContactEmail: string | null;
  trustedContactOptIn: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  weeklyReportOptIn: boolean;
  xp: number;
  badges: string[];
  createdAt: Date;
}): SafeUserProfile {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt),
    totpEnabled: user.totpEnabled,
    onboardingComplete: user.onboardingComplete,
    anonHandle: user.anonHandle,
    displayName: user.displayName,
    hostel: user.hostel,
    academicYear: user.academicYear,
    branch: user.branch,
    preferredLanguage: user.preferredLanguage,
    interests: user.interests,
    goals: user.goals,
    consentAcceptedAt: user.consentAcceptedAt ? user.consentAcceptedAt.toISOString() : null,
    consentVersion: user.consentVersion,
    crisisFlagOptIn: user.crisisFlagOptIn,
    trustedContactName: user.trustedContactName,
    trustedContactPhone: user.trustedContactPhone,
    trustedContactEmail: user.trustedContactEmail,
    trustedContactOptIn: user.trustedContactOptIn,
    quietHoursStart: user.quietHoursStart,
    quietHoursEnd: user.quietHoursEnd,
    weeklyReportOptIn: user.weeklyReportOptIn,
    xp: user.xp,
    badges: user.badges,
    createdAt: user.createdAt.toISOString()
  };
}

async function generateUniqueHandle(): Promise<string> {
  for (let i = 0; i < 10; i += 1) {
    const candidate = generateAnonHandle();
    const existing = await prisma.user.findUnique({
      where: { anonHandle: candidate },
      select: { id: true }
    });
    if (!existing) return candidate;
  }
  return `Student${crypto.randomInt(100000, 999999)}`;
}

async function createSessionPair(params: {
  userId: string;
  role: SafeUserProfile["role"];
  familyId?: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const familyId = params.familyId ?? crypto.randomUUID();
  const refresh = signRefreshToken({ userId: params.userId, familyId });
  const refreshTokenHash = sha256Hex(refresh.token);

  const session = await prisma.session.create({
    data: {
      userId: params.userId,
      familyId,
      refreshTokenHash,
      expiresAt: refresh.expiresAt,
      userAgent: params.userAgent ?? null,
      ipAddress: params.ipAddress ?? null
    }
  });

  const access = signAccessToken({
    userId: params.userId,
    role: params.role,
    sessionId: session.id
  });

  return {
    accessToken: access.token,
    refreshToken: refresh.token,
    refreshTokenHash,
    sessionId: session.id
  };
}

export async function signupUser(params: {
  email: string;
  password: string;
  ipAddress?: string | null;
}) {
  const email = params.email.trim().toLowerCase();
  assertAllowedCollegeDomain(email);

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    throw conflict("An account with this college email already exists.", "EMAIL_EXISTS");
  }

  const passwordHash = await hashPassword(params.password);
  const { wrappedDataKey, version } = createWrappedDataKey();
  const anonHandle = await generateUniqueHandle();
  const now = new Date();

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      anonHandle,
      wrappedDataKey,
      dataKeyVersion: version,
      consentAcceptedAt: now,
      consentVersion: CONSENT_VERSION
    }
  });

  const rawToken = randomToken(32);
  await prisma.verificationToken.create({
    data: {
      userId: user.id,
      type: "email_verify",
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    }
  });

  await sendVerificationEmail(email, rawToken);
  await recordAudit({
    actorId: user.id,
    actorRole: user.role,
    action: "auth.signup",
    targetType: "user",
    targetId: user.id,
    ipAddress: params.ipAddress
  });

  return {
    message: "Account created. Please check your college inbox to verify your email.",
    verificationTokenDevOnly: env.NODE_ENV === "development" || env.isTest ? rawToken : undefined
  };
}

export async function verifyEmailToken(rawToken: string, ipAddress?: string | null) {
  const tokenHash = sha256Hex(rawToken);
  const record = await prisma.verificationToken.findUnique({ where: { tokenHash } });

  if (!record || record.type !== "email_verify" || record.usedAt || record.expiresAt < new Date()) {
    throw badRequest("This verification link is invalid or expired.", "INVALID_TOKEN");
  }

  await prisma.$transaction([
    prisma.verificationToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() }
    }),
    prisma.user.update({
      where: { id: record.userId },
      data: { emailVerifiedAt: new Date() }
    })
  ]);

  await recordAudit({
    actorId: record.userId,
    action: "auth.email_verified",
    targetType: "user",
    targetId: record.userId,
    ipAddress
  });

  return { message: "Your email is verified. You can sign in now." };
}

export async function resendVerification(emailRaw: string) {
  const email = emailRaw.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  // Return identical generic message whether account exists or not (prevents enumeration)
  if (!user || user.emailVerifiedAt) {
    return { message: "If your account still needs verification, a new link has been sent." };
  }

  const rawToken = randomToken(32);
  await prisma.verificationToken.create({
    data: {
      userId: user.id,
      type: "email_verify",
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    }
  });

  await sendVerificationEmail(user.email, rawToken);
  return { message: "If your account still needs verification, a new link has been sent." };
}

export async function loginUser(params: {
  email: string;
  password: string;
  totpCode?: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const email = params.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.isActive) {
    await recordAudit({
      action: "auth.login_failed",
      ipAddress: params.ipAddress,
      metadata: { reason: "unknown_or_inactive" }
    });
    throw unauthorized("Invalid email or password.", "INVALID_CREDENTIALS");
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    throw locked(
      `Account temporarily locked after repeated attempts. Please try again in ${mins} minute(s).`
    );
  }

  const passwordValid = await verifyPassword(user.passwordHash, params.password);
  if (!passwordValid) {
    const attempts = user.failedLoginAttempts + 1;
    const shouldLock = attempts >= env.LOCKOUT_MAX_ATTEMPTS;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: shouldLock ? 0 : attempts,
        lockedUntil: shouldLock
          ? new Date(Date.now() + env.LOCKOUT_DURATION_MINUTES * 60 * 1000)
          : null
      }
    });
    await recordAudit({
      actorId: user.id,
      actorRole: user.role,
      action: shouldLock ? "auth.account_locked" : "auth.login_failed",
      targetType: "user",
      targetId: user.id,
      ipAddress: params.ipAddress
    });
    throw unauthorized("Invalid email or password.", "INVALID_CREDENTIALS");
  }

  if (!user.emailVerifiedAt) {
    throw forbidden(
      "Please verify your college email address before signing in.",
      "EMAIL_NOT_VERIFIED"
    );
  }

  if (user.totpEnabled && user.totpSecretEnc) {
    if (!params.totpCode) {
      return {
        requiresTwoFactor: true as const
      };
    }
    const secret = decryptWithMasterKey(user.totpSecretEnc);
    if (!verifyTotpToken(secret, params.totpCode)) {
      await recordAudit({
        actorId: user.id,
        actorRole: user.role,
        action: "auth.2fa_failed",
        ipAddress: params.ipAddress
      });
      throw unauthorized("Invalid 2FA code. Please try again.", "INVALID_2FA");
    }
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null }
  });

  const session = await createSessionPair({
    userId: user.id,
    role: user.role,
    userAgent: params.userAgent,
    ipAddress: params.ipAddress
  });

  await recordAudit({
    actorId: user.id,
    actorRole: user.role,
    action: "auth.login_success",
    targetType: "session",
    targetId: session.sessionId,
    ipAddress: params.ipAddress
  });

  return {
    requiresTwoFactor: false as const,
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    user: toSafeUserProfile(user)
  };
}

export async function refreshUserSession(params: {
  refreshToken: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  let payload;
  try {
    payload = verifyRefreshToken(params.refreshToken);
  } catch {
    throw unauthorized("Session expired. Please sign in again.", "REFRESH_INVALID");
  }

  const incomingHash = sha256Hex(params.refreshToken);
  const existing = await prisma.session.findUnique({
    where: { refreshTokenHash: incomingHash },
    include: { user: true }
  });

  // Reuse detection: if an already-rotated token is presented again, someone may have
  // stolen a cookie. Revoke the entire login family immediately.
  if (!existing || existing.revokedAt || existing.replacedByTokenHash) {
    await prisma.session.updateMany({
      where: { familyId: payload.fid, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    await recordAudit({
      actorId: payload.sub,
      action: "auth.refresh_reuse_detected",
      targetType: "session_family",
      targetId: payload.fid,
      ipAddress: params.ipAddress
    });
    throw unauthorized(
      "For your safety, this session was signed out. Please log in again.",
      "REFRESH_REUSED"
    );
  }

  if (existing.expiresAt < new Date() || !existing.user.isActive) {
    await prisma.session.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() }
    });
    throw unauthorized("Session expired. Please sign in again.", "REFRESH_EXPIRED");
  }

  const next = await createSessionPair({
    userId: existing.user.id,
    role: existing.user.role,
    familyId: existing.familyId,
    userAgent: params.userAgent,
    ipAddress: params.ipAddress
  });

  await prisma.session.update({
    where: { id: existing.id },
    data: {
      revokedAt: new Date(),
      replacedByTokenHash: next.refreshTokenHash
    }
  });

  return {
    accessToken: next.accessToken,
    refreshToken: next.refreshToken,
    user: toSafeUserProfile(existing.user)
  };
}

export async function logoutSession(params: {
  refreshToken?: string;
  accessJti?: string;
  accessExp?: number;
  actorId?: string;
  ipAddress?: string | null;
}) {
  if (params.accessJti) {
    await blacklistAccessToken(params.accessJti, params.accessExp);
  }
  if (params.refreshToken) {
    const hash = sha256Hex(params.refreshToken);
    await prisma.session.updateMany({
      where: { refreshTokenHash: hash, revokedAt: null },
      data: { revokedAt: new Date() }
    });
  }
  if (params.actorId) {
    await recordAudit({
      actorId: params.actorId,
      action: "auth.logout",
      ipAddress: params.ipAddress
    });
  }
}

export async function logoutAllDevices(params: {
  userId: string;
  accessJti?: string;
  accessExp?: number;
  ipAddress?: string | null;
}) {
  if (params.accessJti) {
    await blacklistAccessToken(params.accessJti, params.accessExp);
  }
  await prisma.session.updateMany({
    where: { userId: params.userId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
  await recordAudit({
    actorId: params.userId,
    action: "auth.logout_all",
    targetType: "user",
    targetId: params.userId,
    ipAddress: params.ipAddress
  });
}

export async function requestPasswordReset(emailRaw: string, ipAddress?: string | null) {
  const email = emailRaw.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (user && user.isActive) {
    const rawToken = randomToken(32);
    await prisma.verificationToken.create({
      data: {
        userId: user.id,
        type: "password_reset",
        tokenHash: sha256Hex(rawToken),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000)
      }
    });
    await sendPasswordResetEmail(user.email, rawToken);
    await recordAudit({
      actorId: user.id,
      action: "auth.password_reset_requested",
      ipAddress
    });
  }

  return {
    message: "If an account exists for that email, a password reset link is on its way."
  };
}

export async function resetPassword(params: {
  token: string;
  newPassword: string;
  ipAddress?: string | null;
}) {
  const tokenHash = sha256Hex(params.token);
  const record = await prisma.verificationToken.findUnique({ where: { tokenHash } });

  if (!record || record.type !== "password_reset" || record.usedAt || record.expiresAt < new Date()) {
    throw badRequest("This reset link is invalid or expired.", "INVALID_RESET_TOKEN");
  }

  const newHash = await hashPassword(params.newPassword);

  await prisma.$transaction([
    prisma.verificationToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() }
    }),
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: newHash, failedLoginAttempts: 0, lockedUntil: null }
    }),
    // Force sign-in everywhere after a password reset
    prisma.session.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() }
    })
  ]);

  await recordAudit({
    actorId: record.userId,
    action: "auth.password_reset_completed",
    targetType: "user",
    targetId: record.userId,
    ipAddress: params.ipAddress
  });

  return { message: "Password updated. Please sign in with your new password." };
}

export async function beginTotpSetup(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw unauthorized();
  const enrollment = await generateTotpEnrollment(user.email);

  // Store encrypted secret pending confirmation before flipping totpEnabled=true
  await prisma.user.update({
    where: { id: userId },
    data: { totpSecretEnc: encryptWithMasterKey(enrollment.secret) }
  });

  return {
    qrDataUrl: enrollment.qrDataUrl,
    manualKey: enrollment.secret
  };
}

export async function confirmTotpSetup(userId: string, code: string, ipAddress?: string | null) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.totpSecretEnc) {
    throw badRequest("Start 2FA setup before verifying a code.");
  }
  const secret = decryptWithMasterKey(user.totpSecretEnc);
  if (!verifyTotpToken(secret, code)) {
    throw badRequest("That 6-digit code did not match. Please try again.", "INVALID_2FA");
  }

  await prisma.user.update({
    where: { id: userId },
    data: { totpEnabled: true }
  });

  await recordAudit({
    actorId: userId,
    action: "auth.2fa_enabled",
    targetType: "user",
    targetId: userId,
    ipAddress
  });

  return { message: "Two-factor authentication is now enabled." };
}

export async function disableTotp(params: {
  userId: string;
  password: string;
  code: string;
  ipAddress?: string | null;
}) {
  const user = await prisma.user.findUnique({ where: { id: params.userId } });
  if (!user || !user.totpEnabled || !user.totpSecretEnc) {
    throw badRequest("Two-factor authentication is not currently enabled.");
  }
  const validPass = await verifyPassword(user.passwordHash, params.password);
  if (!validPass) {
    throw unauthorized("Current password is incorrect.");
  }
  const secret = decryptWithMasterKey(user.totpSecretEnc);
  if (!verifyTotpToken(secret, params.code)) {
    throw unauthorized("Invalid 2FA code.");
  }

  await prisma.user.update({
    where: { id: params.userId },
    data: { totpEnabled: false, totpSecretEnc: null }
  });

  await recordAudit({
    actorId: params.userId,
    action: "auth.2fa_disabled",
    targetType: "user",
    targetId: params.userId,
    ipAddress: params.ipAddress
  });

  return { message: "Two-factor authentication has been turned off." };
}