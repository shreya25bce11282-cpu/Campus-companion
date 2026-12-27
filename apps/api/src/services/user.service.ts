import type {
  OnboardingInput,
  PushSubscriptionInput,
  TrustedContactInput,
  UpdateProfileInput
} from "@campus/shared";
import { CONSENT_VERSION } from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { tryDecryptForUser, verifyPassword } from "../lib/crypto.js";
import { conflict, notFound, unauthorized } from "../lib/errors.js";
import { blacklistAccessToken } from "../lib/jwt.js";
import { recordAudit } from "./audit.service.js";
import { toSafeUserProfile } from "./auth.service.js";

export async function getMyProfile(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound("Account not found.");
  return toSafeUserProfile(user);
}

export async function completeOnboarding(
  userId: string,
  input: OnboardingInput,
  ipAddress?: string | null
) {
  const clash = await prisma.user.findFirst({
    where: { anonHandle: input.anonHandle, NOT: { id: userId } },
    select: { id: true }
  });
  if (clash) {
    throw conflict("That anonymous handle is already taken. Try adding a number.");
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      anonHandle: input.anonHandle,
      displayName: input.displayName ?? null,
      hostel: input.hostel ?? null,
      academicYear: input.academicYear ?? null,
      branch: input.branch ?? null,
      preferredLanguage: input.preferredLanguage,
      interests: input.interests,
      goals: input.goals,
      crisisFlagOptIn: input.crisisFlagOptIn,
      consentAcceptedAt: new Date(),
      consentVersion: CONSENT_VERSION,
      onboardingComplete: true
    }
  });

  await recordAudit({
    actorId: userId,
    actorRole: user.role,
    action: "user.onboarding_completed",
    targetType: "user",
    targetId: userId,
    ipAddress
  });

  return toSafeUserProfile(user);
}

export async function updateProfile(userId: string, input: UpdateProfileInput) {
  if (input.anonHandle) {
    const clash = await prisma.user.findFirst({
      where: { anonHandle: input.anonHandle, NOT: { id: userId } },
      select: { id: true }
    });
    if (clash) {
      throw conflict("That anonymous handle is already taken.");
    }
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.anonHandle !== undefined ? { anonHandle: input.anonHandle } : {}),
      ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
      ...(input.hostel !== undefined ? { hostel: input.hostel } : {}),
      ...(input.academicYear !== undefined ? { academicYear: input.academicYear } : {}),
      ...(input.branch !== undefined ? { branch: input.branch } : {}),
      ...(input.preferredLanguage !== undefined
        ? { preferredLanguage: input.preferredLanguage }
        : {}),
      ...(input.interests !== undefined ? { interests: input.interests } : {}),
      ...(input.goals !== undefined ? { goals: input.goals } : {}),
      ...(input.weeklyReportOptIn !== undefined
        ? { weeklyReportOptIn: input.weeklyReportOptIn }
        : {}),
      ...(input.crisisFlagOptIn !== undefined
        ? { crisisFlagOptIn: input.crisisFlagOptIn }
        : {}),
      ...(input.quietHoursStart !== undefined
        ? { quietHoursStart: input.quietHoursStart }
        : {}),
      ...(input.quietHoursEnd !== undefined ? { quietHoursEnd: input.quietHoursEnd } : {})
    }
  });

  return toSafeUserProfile(user);
}

export async function updateTrustedContact(
  userId: string,
  input: TrustedContactInput,
  ipAddress?: string | null
) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      trustedContactName: input.trustedContactName,
      trustedContactPhone: input.trustedContactPhone ?? null,
      trustedContactEmail: input.trustedContactEmail ?? null,
      trustedContactOptIn: input.trustedContactOptIn
    }
  });

  await recordAudit({
    actorId: userId,
    actorRole: user.role,
    action: "user.trusted_contact_updated",
    targetType: "user",
    targetId: userId,
    ipAddress,
    metadata: { optIn: input.trustedContactOptIn }
  });

  return toSafeUserProfile(user);
}

export async function savePushSubscription(userId: string, input: PushSubscriptionInput) {
  await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    update: {
      userId,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth
    },
    create: {
      userId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth
    }
  });
  return { ok: true };
}

// Gentle XP & badge reward helper (never subtracts points or punishes missed days)
export async function awardXpAndBadge(
  userId: string,
  xpDelta: number,
  badgeId?: string
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { xp: true, badges: true }
  });
  if (!user) return;

  const nextBadges =
    badgeId && !user.badges.includes(badgeId)
      ? [...user.badges, badgeId]
      : user.badges;

  await prisma.user.update({
    where: { id: userId },
    data: {
      xp: user.xp + xpDelta,
      badges: nextBadges
    }
  });
}

// DPDP Act 2023 one-click data export (decrypts only the owner's data; never exposes
// password hashes, wrapped keys, TOTP secrets, or counselor private notes).
export async function exportMyData(userId: string, ipAddress?: string | null) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      moodEntries: { orderBy: { createdAt: "desc" } },
      journalEntries: { orderBy: { createdAt: "desc" } },
      chatSessions: {
        include: { messages: { orderBy: { createdAt: "asc" } } },
        orderBy: { createdAt: "desc" }
      },
      studentAppointments: { orderBy: { startAt: "desc" } },
      habitLogs: { orderBy: { logDate: "desc" } },
      studyExams: { orderBy: { examDate: "asc" } },
      pomodoroSessions: { orderBy: { completedAt: "desc" } },
      futureLetters: { orderBy: { createdAt: "desc" } },
      weeklyReports: { orderBy: { weekStart: "desc" } },
      resourceProgress: true
    }
  });

  if (!user) throw notFound("Account not found.");

  await recordAudit({
    actorId: userId,
    actorRole: user.role,
    action: "user.data_exported",
    targetType: "user",
    targetId: userId,
    ipAddress
  });

  const dek = user.wrappedDataKey;

  return {
    exportedAt: new Date().toISOString(),
    profile: toSafeUserProfile(user),
    moodEntries: user.moodEntries.map((m) => ({
      id: m.id,
      mood: m.mood,
      intensity: m.intensity,
      tags: m.tags,
      note: tryDecryptForUser(dek, m.noteEnc),
      checkInDate: m.checkInDate.toISOString(),
      createdAt: m.createdAt.toISOString()
    })),
    journalEntries: user.journalEntries.map((j) => ({
      id: j.id,
      type: j.type,
      title: tryDecryptForUser(dek, j.titleEnc),
      content: tryDecryptForUser(dek, j.contentEnc),
      mood: j.mood,
      tags: j.tags,
      createdAt: j.createdAt.toISOString(),
      updatedAt: j.updatedAt.toISOString()
    })),
    chatSessions: user.chatSessions.map((s) => ({
      id: s.id,
      title: tryDecryptForUser(dek, s.titleEnc),
      tone: s.tone,
      promptVersion: s.promptVersion,
      createdAt: s.createdAt.toISOString(),
      messages: s.messages.map((msg) => ({
        role: msg.role,
        content: tryDecryptForUser(dek, msg.contentEnc),
        crisisTriggered: msg.crisisTriggered,
        createdAt: msg.createdAt.toISOString()
      }))
    })),
    appointments: user.studentAppointments.map((a) => ({
      id: a.id,
      startAt: a.startAt.toISOString(),
      endAt: a.endAt.toISOString(),
      status: a.status,
      mode: a.mode,
      studentNote: tryDecryptForUser(dek, a.studentNoteEnc),
      reflection: tryDecryptForUser(dek, a.reflectionEnc)
      // Counselor's private notes are strictly excluded
    })),
    habitLogs: user.habitLogs,
    studyExams: user.studyExams,
    pomodoroSessions: user.pomodoroSessions,
    futureLetters: user.futureLetters.map((l) => ({
      id: l.id,
      title: tryDecryptForUser(dek, l.titleEnc),
      content: tryDecryptForUser(dek, l.contentEnc),
      deliverAt: l.deliverAt.toISOString(),
      createdAt: l.createdAt.toISOString()
    })),
    weeklyReports: user.weeklyReports,
    resourceProgress: user.resourceProgress
  };
}

export async function deleteMyAccount(params: {
  userId: string;
  password: string;
  accessJti?: string;
  accessExp?: number;
  ipAddress?: string | null;
}) {
  const user = await prisma.user.findUnique({ where: { id: params.userId } });
  if (!user) throw notFound("Account not found.");

  const valid = await verifyPassword(user.passwordHash, params.password);
  if (!valid) {
    throw unauthorized("Password is incorrect. Account was not deleted.");
  }

  // Record audit before deleting user row (FK sets actorId to null afterwards, keeping no PII)
  await recordAudit({
    actorId: user.id,
    actorRole: user.role,
    action: "user.account_deleted",
    targetType: "user",
    targetId: user.id,
    ipAddress: params.ipAddress
  });

  if (params.accessJti) {
    await blacklistAccessToken(params.accessJti, params.accessExp);
  }

  await prisma.user.delete({ where: { id: user.id } });
  return { message: "Your account and personal wellness data have been permanently deleted." };
}