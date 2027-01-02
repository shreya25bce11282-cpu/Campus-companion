import type { PeerMessageDto } from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { detectCrisis } from "../lib/crisis-detector.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { checkCommunityText, sanitizePlainText } from "../lib/sanitize.js";
import { awardXpAndBadge } from "./user.service.js";

export async function listPeerCircles() {
  const circles = await prisma.peerCircle.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: { messages: { where: { isHidden: false } } }
      }
    }
  });

  return circles.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description,
    topic: c.topic,
    messageCount: c._count.messages
  }));
}

async function getBlockedIdsForUser(userId: string): Promise<string[]> {
  const blocks = await prisma.userBlock.findMany({
    where: { blockerId: userId },
    select: { blockedId: true }
  });
  return blocks.map((b) => b.blockedId);
}

export async function listCircleMessages(params: {
  userId: string;
  circleId: string;
  limit?: number;
  before?: string;
}): Promise<PeerMessageDto[]> {
  const circle = await prisma.peerCircle.findUnique({
    where: { id: params.circleId },
    select: { id: true, isActive: true }
  });
  if (!circle || !circle.isActive) throw notFound("Peer circle not found.");

  const blockedIds = await getBlockedIdsForUser(params.userId);
  const rows = await prisma.peerMessage.findMany({
    where: {
      circleId: params.circleId,
      isHidden: false,
      ...(blockedIds.length > 0 ? { authorId: { notIn: blockedIds } } : {}),
      ...(params.before ? { createdAt: { lt: new Date(params.before) } } : {})
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(params.limit ?? 50, 100),
    include: {
      author: { select: { anonHandle: true } },
      reactions: true
    }
  });

  return rows.reverse().map((row) => {
    const grouped = new Map<string, { count: number; reactedByMe: boolean }>();
    for (const r of row.reactions) {
      const current = grouped.get(r.emoji) ?? { count: 0, reactedByMe: false };
      current.count += 1;
      if (r.userId === params.userId) current.reactedByMe = true;
      grouped.set(r.emoji, current);
    }

    return {
      id: row.id,
      circleId: row.circleId,
      // Peers NEVER see authorId, email, or displayName
      authorHandle: row.author.anonHandle,
      isOwnMessage: row.authorId === params.userId,
      content: row.content,
      reactions: Array.from(grouped.entries()).map(([emoji, info]) => ({
        emoji,
        count: info.count,
        reactedByMe: info.reactedByMe
      })),
      createdAt: row.createdAt.toISOString()
    };
  });
}

export async function createPeerMessage(params: {
  userId: string;
  circleId: string;
  content: string;
}) {
  const circle = await prisma.peerCircle.findUnique({
    where: { id: params.circleId },
    select: { id: true, isActive: true }
  });
  if (!circle || !circle.isActive) throw notFound("Peer circle not found.");

  const cleaned = sanitizePlainText(params.content);
  if (!cleaned) throw badRequest("Please write a supportive message first.");

  const safetyCheck = checkCommunityText(cleaned);
  if (safetyCheck.flagged) {
    throw badRequest(
      safetyCheck.reason ?? "Please keep peer circles respectful and safe.",
      "CONTENT_FLAGGED"
    );
  }

  const crisis = detectCrisis(cleaned);

  const created = await prisma.peerMessage.create({
    data: {
      circleId: params.circleId,
      authorId: params.userId,
      content: cleaned
    },
    include: {
      author: { select: { anonHandle: true } }
    }
  });

  await awardXpAndBadge(params.userId, 5, "peer_kind");

  return {
    message: {
      id: created.id,
      circleId: created.circleId,
      authorHandle: created.author.anonHandle,
      isOwnMessage: true,
      content: created.content,
      reactions: [],
      createdAt: created.createdAt.toISOString()
    } satisfies PeerMessageDto,
    crisisTriggered: crisis.triggered
  };
}

export async function togglePeerReaction(params: {
  userId: string;
  messageId: string;
  emoji: string;
}) {
  const message = await prisma.peerMessage.findUnique({
    where: { id: params.messageId },
    select: { id: true, circleId: true, isHidden: true }
  });
  if (!message || message.isHidden) throw notFound("Message not found.");

  const existing = await prisma.peerReaction.findUnique({
    where: {
      messageId_userId_emoji: {
        messageId: params.messageId,
        userId: params.userId,
        emoji: params.emoji
      }
    }
  });

  if (existing) {
    await prisma.peerReaction.delete({ where: { id: existing.id } });
    return { reacted: false, circleId: message.circleId };
  }

  await prisma.peerReaction.create({
    data: {
      messageId: params.messageId,
      userId: params.userId,
      emoji: params.emoji
    }
  });
  return { reacted: true, circleId: message.circleId };
}

export async function getBuddySuggestions(userId: string) {
  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, interests: true }
  });
  if (!me) throw notFound("Account not found.");

  const existingMatches = await prisma.buddyMatch.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    include: {
      userA: { select: { id: true, anonHandle: true, academicYear: true } },
      userB: { select: { id: true, anonHandle: true, academicYear: true } }
    },
    orderBy: { createdAt: "desc" }
  });

  const existingPairs = existingMatches.map((m) => {
    const partner = m.userAId === userId ? m.userB : m.userA;
    return {
      id: m.id,
      partnerHandle: partner.anonHandle,
      academicYear: partner.academicYear,
      sharedInterests: m.sharedInterests,
      status: m.status
    };
  });

  const matchedUserIds = new Set<string>([userId]);
  for (const m of existingMatches) {
    matchedUserIds.add(m.userAId);
    matchedUserIds.add(m.userBId);
  }

  const candidates = await prisma.user.findMany({
    where: {
      id: { notIn: Array.from(matchedUserIds) },
      isActive: true,
      onboardingComplete: true,
      role: { in: ["student", "peer_mentor"] }
    },
    select: {
      id: true,
      anonHandle: true,
      interests: true,
      academicYear: true
    },
    take: 50
  });

  const suggestions = candidates
    .map((c) => {
      const shared = c.interests.filter((i) => me.interests.includes(i));
      return {
        userId: c.id,
        partnerHandle: c.anonHandle,
        academicYear: c.academicYear,
        sharedInterests: shared
      };
    })
    .filter((s) => s.sharedInterests.length > 0 || me.interests.length === 0)
    .sort((a, b) => b.sharedInterests.length - a.sharedInterests.length)
    .slice(0, 5);

  return { matches: existingPairs, suggestions };
}

export async function createOrRespondBuddyMatch(params: {
  userId: string;
  targetUserId: string;
  status: "accepted" | "declined";
}) {
  if (params.userId === params.targetUserId) {
    throw badRequest("You cannot match with yourself.");
  }

  const [userAId, userBId] = [params.userId, params.targetUserId].sort() as [string, string];
  const [userA, userB] = await Promise.all([
    prisma.user.findUnique({ where: { id: userAId }, select: { interests: true } }),
    prisma.user.findUnique({ where: { id: userBId }, select: { interests: true } })
  ]);
  if (!userA || !userB) throw notFound("Buddy account not found.");

  const sharedInterests = userA.interests.filter((i) => userB.interests.includes(i));
  const match = await prisma.buddyMatch.upsert({
    where: { userAId_userBId: { userAId, userBId } },
    update: { status: params.status },
    create: { userAId, userBId, sharedInterests, status: params.status }
  });

  return { id: match.id, status: match.status, sharedInterests: match.sharedInterests };
}

export async function updateBuddyMatchStatus(params: {
  userId: string;
  matchId: string;
  status: "accepted" | "declined";
}) {
  const existing = await prisma.buddyMatch.findUnique({ where: { id: params.matchId } });
  if (!existing) throw notFound("Buddy match not found.");
  if (existing.userAId !== params.userId && existing.userBId !== params.userId) {
    throw forbidden("You cannot update another student's buddy match.", "OWNERSHIP_DENIED");
  }
  return prisma.buddyMatch.update({
    where: { id: params.matchId },
    data: { status: params.status },
    select: { id: true, status: true, sharedInterests: true }
  });
}

export async function listCommunityChallenges(userId: string) {
  const challenges = await prisma.communityChallenge.findMany({
    where: { isActive: true },
    include: {
      participants: { where: { userId } },
      _count: { select: { participants: true } }
    },
    orderBy: { createdAt: "asc" }
  });

  return challenges.map((ch) => ({
    id: ch.id,
    title: ch.title,
    description: ch.description,
    durationDays: ch.durationDays,
    participantCount: ch._count.participants,
    joined: ch.participants.length > 0,
    progressDays: ch.participants[0]?.progressDays ?? 0,
    lastCheckInAt: ch.participants[0]?.lastCheckInAt?.toISOString() ?? null
  }));
}

export async function checkInChallenge(userId: string, challengeId: string) {
  const challenge = await prisma.communityChallenge.findUnique({
    where: { id: challengeId },
    select: { id: true, durationDays: true, isActive: true }
  });
  if (!challenge || !challenge.isActive) throw notFound("Challenge not found.");

  const existing = await prisma.challengeParticipant.findUnique({
    where: { challengeId_userId: { challengeId, userId } }
  });

  const now = new Date();
  if (!existing) {
    return prisma.challengeParticipant.create({
      data: { challengeId, userId, progressDays: 1, lastCheckInAt: now }
    });
  }

  // Only increment once per UTC day
  const alreadyCheckedToday =
    existing.lastCheckInAt &&
    existing.lastCheckInAt.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);

  if (alreadyCheckedToday) {
    return existing;
  }

  return prisma.challengeParticipant.update({
    where: { id: existing.id },
    data: {
      progressDays: Math.min(challenge.durationDays, existing.progressDays + 1),
      lastCheckInAt: now
    }
  });
}