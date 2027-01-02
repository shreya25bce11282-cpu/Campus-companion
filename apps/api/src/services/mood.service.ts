import {
  MOOD_META,
  type CreateMoodEntryInput,
  type MoodEntryDto,
  type MoodSummaryDto,
  type MoodType
} from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { encryptForUser, tryDecryptForUser } from "../lib/crypto.js";
import { forbidden, notFound } from "../lib/errors.js";
import { sanitizePlainText } from "../lib/sanitize.js";
import { awardXpAndBadge } from "./user.service.js";

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function normalizeStartOfDayUtc(iso?: string): Date {
  const base = iso ? new Date(iso) : new Date();
  return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
}

function computeCurrentStreak(dateKeys: string[]): number {
  const unique = new Set(dateKeys);
  if (unique.size === 0) return 0;

  let cursor = new Date();
  cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate()));

  // Allow today or yesterday as the active end of a streak so students in the morning
  // do not see their streak drop to zero before checking in today.
  if (!unique.has(toUtcDateKey(cursor))) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    if (!unique.has(toUtcDateKey(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (unique.has(toUtcDateKey(cursor))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export async function createMoodEntry(
  userId: string,
  input: CreateMoodEntryInput
): Promise<MoodEntryDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const cleanedNote = input.note ? sanitizePlainText(input.note) : null;
  const noteEnc = cleanedNote ? encryptForUser(user.wrappedDataKey, cleanedNote) : null;
  const checkInDate = normalizeStartOfDayUtc(input.checkInDate);

  const entry = await prisma.moodEntry.create({
    data: {
      userId,
      mood: input.mood,
      intensity: input.intensity,
      tags: input.tags.map((t) => sanitizePlainText(t).toLowerCase()).filter(Boolean),
      noteEnc,
      checkInDate
    }
  });

  // Gentle rewards: celebrate showing up without ever penalizing breaks
  const allDates = await prisma.moodEntry.findMany({
    where: { userId },
    select: { checkInDate: true }
  });
  const streak = computeCurrentStreak(allDates.map((d) => toUtcDateKey(d.checkInDate)));
  await awardXpAndBadge(userId, 10, "first_checkin");
  if (streak >= 3) await awardXpAndBadge(userId, 0, "streak_3");
  if (streak >= 7) await awardXpAndBadge(userId, 0, "streak_7");

  return {
    id: entry.id,
    mood: entry.mood,
    intensity: entry.intensity,
    tags: entry.tags,
    note: cleanedNote,
    checkInDate: entry.checkInDate.toISOString(),
    createdAt: entry.createdAt.toISOString()
  };
}

export async function listMoodEntries(
  userId: string,
  days = 30
): Promise<MoodEntryDto[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const since = new Date();
  since.setUTCDate(since.getUTCDate() - days);

  const entries = await prisma.moodEntry.findMany({
    where: { userId, checkInDate: { gte: since } },
    orderBy: [{ checkInDate: "desc" }, { createdAt: "desc" }]
  });

  return entries.map((e) => ({
    id: e.id,
    mood: e.mood,
    intensity: e.intensity,
    tags: e.tags,
    note: tryDecryptForUser(user.wrappedDataKey, e.noteEnc),
    checkInDate: e.checkInDate.toISOString(),
    createdAt: e.createdAt.toISOString()
  }));
}

export async function getMoodSummary(
  userId: string,
  days = 90
): Promise<MoodSummaryDto> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - days);

  const [entries, totalCheckIns, allDates] = await Promise.all([
    prisma.moodEntry.findMany({
      where: { userId, checkInDate: { gte: since } },
      orderBy: [{ checkInDate: "asc" }, { createdAt: "asc" }]
    }),
    prisma.moodEntry.count({ where: { userId } }),
    prisma.moodEntry.findMany({
      where: { userId },
      select: { checkInDate: true }
    })
  ]);

  const currentStreak = computeCurrentStreak(allDates.map((d) => toUtcDateKey(d.checkInDate)));

  if (entries.length === 0) {
    return {
      currentStreak,
      totalCheckIns,
      averageScore: null,
      mostFrequentMood: null,
      topTags: [],
      insightText: "Whenever you feel ready, logging one quick mood check-in starts building your gentle history here.",
      heatmap: [],
      trend: []
    };
  }

  const moodCounts = new Map<MoodType, number>();
  const tagCounts = new Map<string, number>();
  const byDay = new Map<string, { mood: MoodType; score: number }>();

  let scoreSum = 0;
  for (const e of entries) {
    const score = MOOD_META[e.mood].score;
    scoreSum += score;
    moodCounts.set(e.mood, (moodCounts.get(e.mood) ?? 0) + 1);
    for (const tag of e.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
    byDay.set(toUtcDateKey(e.checkInDate), { mood: e.mood, score });
  }

  const averageScore = Number((scoreSum / entries.length).toFixed(2));
  const mostFrequentMood =
    Array.from(moodCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag, count]) => ({ tag, count }));

  const dailySeries = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, info]) => ({ date, mood: info.mood, score: info.score }));

  const last7 = dailySeries.slice(-7);
  const topTagText = topTags[0] ? ` "${topTags[0].tag}" came up most often (${topTags[0].count}x).` : "";
  const avgLast7 =
    last7.length > 0
      ? last7.reduce((sum, item) => sum + item.score, 0) / last7.length
      : averageScore;

  const insightText =
    avgLast7 >= 3.8
      ? `Your recent check-ins leaned steady and lighter (${avgLast7.toFixed(1)}/5).${topTagText} Notice what helped keep that balance.`
      : avgLast7 >= 2.8
        ? `Your week had a realistic mix of ups and quiet dips (${avgLast7.toFixed(1)}/5).${topTagText} Small pauses still count.`
        : `Things felt heavier over your recent check-ins (${avgLast7.toFixed(1)}/5).${topTagText} You do not have to carry it alone; consider reaching out to a friend, peer circle, or counselor.`;

  return {
    currentStreak,
    totalCheckIns,
    averageScore,
    mostFrequentMood,
    topTags,
    insightText,
    heatmap: dailySeries,
    trend: dailySeries.slice(-30)
  };
}

export async function deleteMoodEntry(userId: string, entryId: string): Promise<void> {
  const existing = await prisma.moodEntry.findUnique({
    where: { id: entryId },
    select: { id: true, userId: true }
  });
  if (!existing) throw notFound("Mood check-in not found.");
  if (existing.userId !== userId) {
    throw forbidden("You can only delete your own mood check-ins.", "OWNERSHIP_DENIED");
  }
  await prisma.moodEntry.delete({ where: { id: entryId } });
}