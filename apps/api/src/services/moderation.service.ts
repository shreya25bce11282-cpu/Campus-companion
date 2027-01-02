import type { CreateReportInput, ReportTargetType, UpdateReportInput } from "@campus/shared";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { badRequest, notFound } from "../lib/errors.js";
import { sanitizePlainText } from "../lib/sanitize.js";
import { recordAudit } from "./audit.service.js";

async function setTargetHidden(
  targetType: ReportTargetType,
  targetId: string,
  hidden: boolean,
  reportCount?: number
) {
  const data =
    reportCount !== undefined ? { isHidden: hidden, reportCount } : { isHidden: hidden };

  if (targetType === "peer_message") {
    await prisma.peerMessage.updateMany({ where: { id: targetId }, data });
  } else if (targetType === "win_post") {
    await prisma.winPost.updateMany({ where: { id: targetId }, data });
  } else if (targetType === "mentor_question") {
    await prisma.mentorQuestion.updateMany({ where: { id: targetId }, data });
  } else if (targetType === "mentor_answer") {
    await prisma.mentorAnswer.updateMany({ where: { id: targetId }, data });
  }
}

export async function createReport(params: {
  reporterId: string;
  input: CreateReportInput;
  ipAddress?: string | null;
}) {
  const { targetType, targetId, reason, details } = params.input;

  await prisma.report.upsert({
    where: {
      reporterId_targetType_targetId: {
        reporterId: params.reporterId,
        targetType,
        targetId
      }
    },
    update: {
      reason,
      details: details ? sanitizePlainText(details) : null
    },
    create: {
      reporterId: params.reporterId,
      targetType,
      targetId,
      reason,
      details: details ? sanitizePlainText(details) : null
    }
  });

  // Auto-hide once unique reporters meet the configured threshold
  const totalUniqueReports = await prisma.report.count({
    where: { targetType, targetId }
  });
  const autoHidden = totalUniqueReports >= env.AUTO_HIDE_REPORT_THRESHOLD;

  if (targetType !== "user") {
    await setTargetHidden(targetType, targetId, autoHidden, totalUniqueReports);
  }

  await recordAudit({
    actorId: params.reporterId,
    action: "moderation.report_created",
    targetType,
    targetId,
    ipAddress: params.ipAddress,
    metadata: { reason, totalUniqueReports, autoHidden }
  });

  return {
    submitted: true,
    autoHidden
  };
}

export async function blockUserByHandle(blockerId: string, anonHandle: string) {
  const target = await prisma.user.findUnique({
    where: { anonHandle },
    select: { id: true, anonHandle: true }
  });
  if (!target) throw notFound("No user found with that handle.");
  if (target.id === blockerId) throw badRequest("You cannot block yourself.");

  await prisma.userBlock.upsert({
    where: { blockerId_blockedId: { blockerId, blockedId: target.id } },
    update: {},
    create: { blockerId, blockedId: target.id }
  });
  return { blockedHandle: target.anonHandle };
}

export async function unblockUser(blockerId: string, blockedId: string) {
  await prisma.userBlock.deleteMany({ where: { blockerId, blockedId } });
  return { ok: true };
}

export async function listBlockedUsers(blockerId: string) {
  const rows = await prisma.userBlock.findMany({
    where: { blockerId },
    include: { blocked: { select: { id: true, anonHandle: true } } },
    orderBy: { createdAt: "desc" }
  });
  return rows.map((r) => ({ id: r.blocked.id, anonHandle: r.blocked.anonHandle }));
}

export async function listModerationQueue() {
  const reports = await prisma.report.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      reporter: { select: { anonHandle: true } }
    }
  });

  return reports.map((r) => ({
    id: r.id,
    targetType: r.targetType,
    targetId: r.targetId,
    reason: r.reason,
    details: r.details,
    status: r.status,
    reporterHandle: r.reporter.anonHandle,
    createdAt: r.createdAt.toISOString(),
    reviewedAt: r.reviewedAt?.toISOString() ?? null
  }));
}

export async function resolveReport(params: {
  moderatorId: string;
  moderatorRole: string;
  reportId: string;
  input: UpdateReportInput;
  ipAddress?: string | null;
}) {
  const existing = await prisma.report.findUnique({ where: { id: params.reportId } });
  if (!existing) throw notFound("Report not found.");

  const updated = await prisma.report.update({
    where: { id: existing.id },
    data: {
      status: params.input.status,
      reviewedById: params.moderatorId,
      reviewedAt: new Date()
    }
  });

  if (params.input.hideTarget !== undefined && existing.targetType !== "user") {
    await setTargetHidden(existing.targetType, existing.targetId, params.input.hideTarget);
  }

  await recordAudit({
    actorId: params.moderatorId,
    actorRole: params.moderatorRole,
    action: "moderation.report_updated",
    targetType: existing.targetType,
    targetId: existing.targetId,
    ipAddress: params.ipAddress,
    metadata: { status: params.input.status, hideTarget: params.input.hideTarget }
  });

  return updated;
}