import { MOOD_META, type AdminUpdateUserInput, type CrisisFlagStatus } from "@campus/shared";
import { env, getMissingCampusHelplineKeys } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { badRequest, notFound } from "../lib/errors.js";
import { recordAudit } from "./audit.service.js";

export async function listAdminUsers() {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      email: true,
      anonHandle: true,
      displayName: true,
      role: true,
      isActive: true,
      emailVerifiedAt: true,
      totpEnabled: true,
      academicYear: true,
      hostel: true,
      createdAt: true
    }
  });
  return users.map((u) => ({
    ...u,
    emailVerified: Boolean(u.emailVerifiedAt),
    createdAt: u.createdAt.toISOString()
  }));
}

export async function updateAdminUser(params: {
  adminId: string;
  targetUserId: string;
  input: AdminUpdateUserInput;
  ipAddress?: string | null;
}) {
  if (params.adminId === params.targetUserId && params.input.isActive === false) {
    throw badRequest("You cannot deactivate your own admin account.");
  }

  const existing = await prisma.user.findUnique({ where: { id: params.targetUserId } });
  if (!existing) throw notFound("User not found.");

  const updated = await prisma.user.update({
    where: { id: params.targetUserId },
    data: {
      ...(params.input.role !== undefined ? { role: params.input.role } : {}),
      ...(params.input.isActive !== undefined ? { isActive: params.input.isActive } : {})
    },
    select: {
      id: true,
      email: true,
      anonHandle: true,
      role: true,
      isActive: true
    }
  });

  await recordAudit({
    actorId: params.adminId,
    actorRole: "admin",
    action: "admin.user_updated",
    targetType: "user",
    targetId: updated.id,
    ipAddress: params.ipAddress,
    metadata: {
      previousRole: existing.role,
      newRole: updated.role,
      isActive: updated.isActive
    }
  });

  return updated;
}

export async function listAuditLogs(limit = 100) {
  const rows = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.min(limit, 250),
    include: {
      actor: { select: { email: true, anonHandle: true } }
    }
  });
  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    actorRole: row.actorRole,
    actorLabel: row.actor?.email || row.actor?.anonHandle || "system",
    targetType: row.targetType,
    targetId: row.targetId,
    metadata: row.metadata,
    ipAddress: row.ipAddress,
    createdAt: row.createdAt.toISOString()
  }));
}

// Privacy-preserving aggregate analytics (k-anonymity):
// Any group with fewer than MIN_ANALYTICS_GROUP_SIZE (default 10) is suppressed so
// no individual student's mood or activity can ever be inferred.
export async function getCampusAnalytics() {
  const minGroup = Math.max(10, env.MIN_ANALYTICS_GROUP_SIZE);
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 30);

  const [totalUsers, activeCheckInUsers, openReports, newCrisisFlags, recentMoods, byYear] =
    await Promise.all([
      prisma.user.count({ where: { isActive: true } }),
      prisma.moodEntry.findMany({
        where: { checkInDate: { gte: since } },
        distinct: ["userId"],
        select: { userId: true }
      }),
      prisma.report.count({ where: { status: "open" } }),
      prisma.crisisFlag.count({ where: { status: "new" } }),
      prisma.moodEntry.findMany({
        where: { checkInDate: { gte: since } },
        select: { mood: true }
      }),
      prisma.user.groupBy({
        by: ["academicYear"],
        where: { isActive: true, academicYear: { not: null } },
        _count: { id: true }
      })
    ]);

  const enoughStudentsForMoods = activeCheckInUsers.length >= minGroup;

  const moodDistribution = enoughStudentsForMoods
    ? Object.entries(
        recentMoods.reduce<Record<string, number>>((acc, entry) => {
          acc[entry.mood] = (acc[entry.mood] ?? 0) + 1;
          return acc;
        }, {})
      ).map(([mood, count]) => ({ mood, count }))
    : [];

  const averageMoodScore =
    enoughStudentsForMoods && recentMoods.length > 0
      ? Number(
          (
            recentMoods.reduce((sum, entry) => sum + MOOD_META[entry.mood].score, 0) /
            recentMoods.length
          ).toFixed(2)
        )
      : null;

  const cohortsByYear = byYear.map((row) => ({
    academicYear: row.academicYear,
    // Suppress exact count when cohort size is smaller than minGroup
    count: row._count.id >= minGroup ? row._count.id : null,
    suppressed: row._count.id < minGroup
  }));

  const missingCampusHelplines = getMissingCampusHelplineKeys();

  return {
    minGroupSize: minGroup,
    totalUsers,
    activeStudentsLast30Days:
      activeCheckInUsers.length >= minGroup ? activeCheckInUsers.length : null,
    moodStatsSuppressed: !enoughStudentsForMoods,
    averageMoodScore,
    moodDistribution,
    cohortsByYear,
    openReports,
    newCrisisFlags,
    missingCampusHelplines
  };
}

export async function updateCrisisFlagStatus(params: {
  actorId: string;
  actorRole: string;
  flagId: string;
  status: CrisisFlagStatus;
  resolutionNote?: string;
  ipAddress?: string | null;
}) {
  const existing = await prisma.crisisFlag.findUnique({ where: { id: params.flagId } });
  if (!existing) throw notFound("Crisis flag not found.");

  const updated = await prisma.crisisFlag.update({
    where: { id: params.flagId },
    data: {
      status: params.status,
      handledById: params.actorId,
      resolutionNote: params.resolutionNote ?? existing.resolutionNote
    }
  });

  await recordAudit({
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "crisis.flag_updated",
    targetType: "crisis_flag",
    targetId: updated.id,
    ipAddress: params.ipAddress,
    metadata: { status: params.status }
  });

  return updated;
}