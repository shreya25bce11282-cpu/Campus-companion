import type { CreateResourceInput, ResourceDto } from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { notFound } from "../lib/errors.js";
import { sanitizePlainText } from "../lib/sanitize.js";

export async function listResources(params: {
  userId?: string;
  q?: string;
  type?: ResourceDto["type"];
  tag?: string;
  language?: ResourceDto["language"];
  bookmarkedOnly?: boolean;
  includeUnpublished?: boolean;
}): Promise<ResourceDto[]> {
  const rows = await prisma.resource.findMany({
    where: {
      ...(params.includeUnpublished ? {} : { isPublished: true }),
      ...(params.type ? { type: params.type } : {}),
      ...(params.language ? { language: params.language } : {}),
      ...(params.tag ? { tags: { has: params.tag.toLowerCase() } } : {}),
      ...(params.q
        ? {
            OR: [
              { title: { contains: params.q, mode: "insensitive" } },
              { summary: { contains: params.q, mode: "insensitive" } },
              { tags: { has: params.q.toLowerCase() } }
            ]
          }
        : {})
    },
    include: params.userId
      ? { progress: { where: { userId: params.userId } } }
      : undefined,
    orderBy: { createdAt: "desc" }
  });

  const mapped: ResourceDto[] = rows.map((row) => {
    const progress =
      "progress" in row && Array.isArray(row.progress) ? row.progress[0] : undefined;
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      body: row.body,
      type: row.type,
      mediaUrl: row.mediaUrl,
      durationMinutes: row.durationMinutes,
      tags: row.tags,
      recommendedForMoods: row.recommendedForMoods,
      language: row.language,
      bookmarked: progress?.bookmarked ?? false,
      progressPercent: progress?.progressPercent ?? 0,
      completedAt: progress?.completedAt?.toISOString() ?? null
    };
  });

  if (params.bookmarkedOnly) {
    return mapped.filter((r) => r.bookmarked);
  }
  return mapped;
}

export async function getRecommendedResources(userId: string): Promise<ResourceDto[]> {
  const latestMood = await prisma.moodEntry.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { mood: true }
  });

  const all = await listResources({ userId });
  if (!latestMood) return all.slice(0, 3);

  const matching = all.filter((r) => r.recommendedForMoods.includes(latestMood.mood));
  return (matching.length > 0 ? matching : all).slice(0, 4);
}

export async function updateResourceProgress(params: {
  userId: string;
  resourceId: string;
  bookmarked?: boolean;
  progressPercent?: number;
}) {
  const resource = await prisma.resource.findUnique({
    where: { id: params.resourceId },
    select: { id: true }
  });
  if (!resource) throw notFound("Resource not found.");

  const existing = await prisma.resourceProgress.findUnique({
    where: { userId_resourceId: { userId: params.userId, resourceId: params.resourceId } }
  });

  const nextPercent = params.progressPercent ?? existing?.progressPercent ?? 0;
  const completedAt =
    nextPercent >= 100
      ? existing?.completedAt ?? new Date()
      : existing?.completedAt ?? null;

  return prisma.resourceProgress.upsert({
    where: { userId_resourceId: { userId: params.userId, resourceId: params.resourceId } },
    update: {
      ...(params.bookmarked !== undefined ? { bookmarked: params.bookmarked } : {}),
      ...(params.progressPercent !== undefined
        ? { progressPercent: nextPercent, completedAt }
        : {})
    },
    create: {
      userId: params.userId,
      resourceId: params.resourceId,
      bookmarked: params.bookmarked ?? false,
      progressPercent: nextPercent,
      completedAt
    }
  });
}

export async function createResource(adminId: string, input: CreateResourceInput) {
  return prisma.resource.create({
    data: {
      slug: input.slug,
      title: sanitizePlainText(input.title),
      summary: sanitizePlainText(input.summary),
      body: sanitizePlainText(input.body),
      type: input.type,
      mediaUrl: input.mediaUrl ?? null,
      durationMinutes: input.durationMinutes ?? null,
      tags: input.tags.map((t) => sanitizePlainText(t).toLowerCase()).filter(Boolean),
      recommendedForMoods: input.recommendedForMoods,
      language: input.language,
      isPublished: input.isPublished,
      createdById: adminId
    }
  });
}

export async function deleteResource(resourceId: string) {
  await prisma.resource.delete({ where: { id: resourceId } });
  return { ok: true };
}