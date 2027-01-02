import { MOOD_META } from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { isRedisReady, redis } from "../config/redis.js";
import { logger } from "../lib/logger.js";
import {
  sendAppointmentReminderEmail,
  sendWeeklyWellnessEmail
} from "../services/email.service.js";
import { sendPushToUser } from "../services/push.service.js";

let intervalHandle: NodeJS.Timeout | null = null;

// Ensures only one server instance runs a scheduled batch when scaled horizontally
async function acquireJobLock(name: string, ttlSeconds: number): Promise<boolean> {
  if (!isRedisReady()) return true;
  try {
    const ok = await redis.set(`joblock:${name}`, "1", "EX", ttlSeconds, "NX");
    return ok === "OK";
  } catch {
    return false;
  }
}

async function processAppointmentReminders(): Promise<void> {
  const locked = await acquireJobLock("appointment_reminders", 300);
  if (!locked) return;

  const now = new Date();
  const next24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const due = await prisma.appointment.findMany({
    where: {
      status: { in: ["scheduled", "rescheduled"] },
      reminderSentAt: null,
      startAt: { gte: now, lte: next24h }
    },
    include: {
      student: { select: { id: true, email: true } }
    },
    take: 50
  });

  for (const appt of due) {
    await sendAppointmentReminderEmail({
      to: appt.student.email,
      startAtIso: appt.startAt.toISOString(),
      mode: appt.mode
    });
    await sendPushToUser(appt.student.id, {
      title: "Upcoming counseling check-in",
      body: "You have a counseling session coming up within 24 hours.",
      url: "/counseling"
    });
    await prisma.appointment.update({
      where: { id: appt.id },
      data: { reminderSentAt: new Date() }
    });
  }
}

async function processUnlockedFutureLetters(): Promise<void> {
  const locked = await acquireJobLock("future_letters", 300);
  if (!locked) return;

  const dueLetters = await prisma.futureLetter.findMany({
    where: {
      deliveredAt: null,
      deliverAt: { lte: new Date() }
    },
    select: { id: true, userId: true },
    take: 50
  });

  for (const letter of dueLetters) {
    await sendPushToUser(letter.userId, {
      title: "A letter from your past self is ready",
      body: "Open Community Extras to read the note you sealed earlier.",
      url: "/community"
    });
    await prisma.futureLetter.update({
      where: { id: letter.id },
      data: { deliveredAt: new Date() }
    });
  }
}

async function processWeeklyDigests(): Promise<void> {
  // Run only on Sundays (UTC day 0) once per 6-hour lock window
  const now = new Date();
  if (now.getUTCDay() !== 0) return;

  const locked = await acquireJobLock("weekly_digest", 6 * 60 * 60);
  if (!locked) return;

  const weekStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 7)
  );

  const optedInUsers = await prisma.user.findMany({
    where: { isActive: true, emailVerifiedAt: { not: null }, weeklyReportOptIn: true },
    select: { id: true, email: true },
    take: 200
  });

  for (const user of optedInUsers) {
    const alreadySent = await prisma.weeklyReport.findUnique({
      where: { userId_weekStart: { userId: user.id, weekStart } }
    });
    if (alreadySent) continue;

    const moods = await prisma.moodEntry.findMany({
      where: { userId: user.id, checkInDate: { gte: weekStart } },
      select: { mood: true }
    });

    const avgMood =
      moods.length > 0
        ? (
            moods.reduce((sum, m) => sum + MOOD_META[m.mood].score, 0) / moods.length
          ).toFixed(1)
        : null;

    const averageMoodText = avgMood
      ? `Your average mood across check-ins was ${avgMood}/5.`
      : "No check-ins were logged this week, and that is completely okay.";

    const gentleNote =
      "Pick up gently whenever you feel ready. Your calm space is always here.";

    const emailed = await sendWeeklyWellnessEmail({
      to: user.email,
      checkIns: moods.length,
      averageMoodText,
      gentleNote
    });

    await prisma.weeklyReport.create({
      data: {
        userId: user.id,
        weekStart,
        summaryJson: { checkIns: moods.length, averageMood: avgMood },
        emailedAt: emailed ? new Date() : null
      }
    });
  }
}

export function startBackgroundJobs(): void {
  if (intervalHandle) return;

  const tick = async () => {
    try {
      await processAppointmentReminders();
      await processUnlockedFutureLetters();
      await processWeeklyDigests();
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "Background job tick failed"
      );
    }
  };

  // Run every 15 minutes
  intervalHandle = setInterval(tick, 15 * 60 * 1000);
  // First gentle pass 20 seconds after startup
  setTimeout(tick, 20 * 1000);
}

export function stopBackgroundJobs(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}