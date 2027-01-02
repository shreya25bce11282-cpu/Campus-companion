import {
  MOOD_META,
  type CreateExamInput,
  type CreateFutureLetterInput,
  type CreatePomodoroInput,
  type LogHabitInput
} from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { calculateBurnoutRisk } from "../lib/burnout.js";
import { encryptForUser, tryDecryptForUser } from "../lib/crypto.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { checkCommunityText, sanitizePlainText } from "../lib/sanitize.js";
import { awardXpAndBadge } from "./user.service.js";

function normalizeUtcDay(iso?: string): Date {
  const base = iso ? new Date(iso) : new Date();
  return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
}

// ---------------------------------------------------------------------------
// Study Wellness: Exams, Pomodoro & Transparent Burnout Score
// ---------------------------------------------------------------------------

export async function listExams(userId: string) {
  return prisma.studyExam.findMany({
    where: { userId },
    orderBy: { examDate: "asc" }
  });
}

export async function createExam(userId: string, input: CreateExamInput) {
  return prisma.studyExam.create({
    data: {
      userId,
      subject: sanitizePlainText(input.subject),
      examDate: new Date(input.examDate),
      stressLevel: input.stressLevel
    }
  });
}

export async function deleteExam(userId: string, examId: string) {
  const existing = await prisma.studyExam.findUnique({ where: { id: examId } });
  if (!existing) throw notFound("Exam not found.");
  if (existing.userId !== userId) throw forbidden("Ownership required.", "OWNERSHIP_DENIED");
  await prisma.studyExam.delete({ where: { id: examId } });
  return { ok: true };
}

export async function logPomodoro(userId: string, input: CreatePomodoroInput) {
  const session = await prisma.pomodoroSession.create({
    data: {
      userId,
      durationMinutes: input.durationMinutes,
      moodBefore: input.moodBefore ?? null,
      moodAfter: input.moodAfter ?? null
    }
  });
  await awardXpAndBadge(userId, 10, "study_balanced");
  return session;
}

export async function getStudyOverview(userId: string) {
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const fourteenDaysAhead = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

  const [exams, pomodoros, moods, sleepLogs] = await Promise.all([
    prisma.studyExam.findMany({ where: { userId }, orderBy: { examDate: "asc" } }),
    prisma.pomodoroSession.findMany({
      where: { userId, completedAt: { gte: sevenDaysAgo } },
      orderBy: { completedAt: "desc" }
    }),
    prisma.moodEntry.findMany({
      where: { userId, checkInDate: { gte: sevenDaysAgo } },
      select: { mood: true }
    }),
    prisma.habitLog.findMany({
      where: { userId, habit: "sleep", logDate: { gte: sevenDaysAgo } },
      select: { value: true }
    })
  ]);

  const soonExams = exams.filter((e) => e.examDate >= now && e.examDate <= fourteenDaysAhead);
  const maxExamStress =
    soonExams.length > 0 ? Math.max(...soonExams.map((e) => e.stressLevel)) : 0;
  const averageSleepHours =
    sleepLogs.length > 0
      ? sleepLogs.reduce((sum, s) => sum + s.value, 0) / sleepLogs.length
      : null;
  const pomodoroMinutesLast7Days = pomodoros.reduce(
    (sum, p) => sum + p.durationMinutes,
    0
  );

  const burnout = calculateBurnoutRisk({
    recentMoodScores: moods.map((m) => MOOD_META[m.mood].score),
    averageSleepHours,
    upcomingExamsIn14Days: soonExams.length,
    maxExamStress,
    pomodoroMinutesLast7Days
  });

  return {
    exams,
    recentPomodoros: pomodoros,
    pomodoroMinutesLast7Days,
    burnout
  };
}

// ---------------------------------------------------------------------------
// Sleep & Habits Tracker (gentle, never guilt-inducing)
// ---------------------------------------------------------------------------

export async function logHabit(userId: string, input: LogHabitInput) {
  const logDate = normalizeUtcDay(input.logDate);
  const saved = await prisma.habitLog.upsert({
    where: { userId_habit_logDate: { userId, habit: input.habit, logDate } },
    update: { value: input.value },
    create: { userId, habit: input.habit, value: input.value, logDate }
  });
  await awardXpAndBadge(userId, 5);
  return saved;
}

export async function getHabitsOverview(userId: string) {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 14);

  const logs = await prisma.habitLog.findMany({
    where: { userId, logDate: { gte: since } },
    orderBy: { logDate: "desc" }
  });

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { xp: true, badges: true }
  });

  return {
    logs,
    xp: user?.xp ?? 0,
    badges: user?.badges ?? []
  };
}

// ---------------------------------------------------------------------------
// Encrypted Letter to Future Me
// ---------------------------------------------------------------------------

export async function createFutureLetter(userId: string, input: CreateFutureLetterInput) {
  const deliverAt = new Date(input.deliverAt);
  if (Number.isNaN(deliverAt.getTime()) || deliverAt <= new Date()) {
    throw badRequest("Pick a future date for your letter to unlock.");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const created = await prisma.futureLetter.create({
    data: {
      userId,
      titleEnc: input.title
        ? encryptForUser(user.wrappedDataKey, sanitizePlainText(input.title))
        : null,
      contentEnc: encryptForUser(user.wrappedDataKey, sanitizePlainText(input.content)),
      deliverAt
    }
  });

  return {
    id: created.id,
    title: input.title ? sanitizePlainText(input.title) : null,
    deliverAt: created.deliverAt.toISOString(),
    unlocked: false,
    createdAt: created.createdAt.toISOString()
  };
}

export async function listFutureLetters(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const rows = await prisma.futureLetter.findMany({
    where: { userId },
    orderBy: { deliverAt: "asc" }
  });

  const now = new Date();
  return rows.map((row) => {
    const unlocked = row.deliverAt <= now;
    return {
      id: row.id,
      title: tryDecryptForUser(user.wrappedDataKey, row.titleEnc),
      // Keep sealed content hidden until its chosen delivery date
      content: unlocked ? tryDecryptForUser(user.wrappedDataKey, row.contentEnc) : null,
      deliverAt: row.deliverAt.toISOString(),
      unlocked,
      createdAt: row.createdAt.toISOString()
    };
  });
}

// ---------------------------------------------------------------------------
// Wins Wall (anonymous handle only, screened for harassment)
// ---------------------------------------------------------------------------

export async function listWins() {
  const rows = await prisma.winPost.findMany({
    where: { isHidden: false },
    orderBy: { createdAt: "desc" },
    take: 40,
    include: { author: { select: { anonHandle: true } } }
  });

  return rows.map((w) => ({
    id: w.id,
    authorHandle: w.author.anonHandle,
    content: w.content,
    cheers: w.cheers,
    createdAt: w.createdAt.toISOString()
  }));
}

export async function createWin(userId: string, rawContent: string) {
  const cleaned = sanitizePlainText(rawContent);
  const check = checkCommunityText(cleaned);
  if (check.flagged) throw badRequest(check.reason ?? "Please keep wins kind and respectful.");

  const created = await prisma.winPost.create({
    data: { authorId: userId, content: cleaned },
    include: { author: { select: { anonHandle: true } } }
  });

  await awardXpAndBadge(userId, 5);
  return {
    id: created.id,
    authorHandle: created.author.anonHandle,
    content: created.content,
    cheers: created.cheers,
    createdAt: created.createdAt.toISOString()
  };
}

export async function cheerWin(winId: string) {
  const updated = await prisma.winPost.update({
    where: { id: winId },
    data: { cheers: { increment: 1 } },
    select: { id: true, cheers: true }
  });
  return updated;
}

// ---------------------------------------------------------------------------
// Anonymous Q&A with Senior Mentors
// ---------------------------------------------------------------------------

export async function listMentorQa() {
  const rows = await prisma.mentorQuestion.findMany({
    where: { isHidden: false },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: {
      answers: {
        where: { isHidden: false },
        orderBy: { createdAt: "asc" },
        include: { mentor: { select: { anonHandle: true, role: true } } }
      }
    }
  });

  return rows.map((q) => ({
    id: q.id,
    topic: q.topic,
    question: q.question,
    createdAt: q.createdAt.toISOString(),
    answers: q.answers.map((a) => ({
      id: a.id,
      mentorHandle: a.mentor.anonHandle,
      mentorRole: a.mentor.role,
      answer: a.answer,
      createdAt: a.createdAt.toISOString()
    }))
  }));
}

export async function askMentorQuestion(
  userId: string,
  topic: string,
  rawQuestion: string
) {
  const cleaned = sanitizePlainText(rawQuestion);
  const check = checkCommunityText(cleaned);
  if (check.flagged) throw badRequest(check.reason ?? "Please keep questions respectful.");

  const created = await prisma.mentorQuestion.create({
    data: {
      authorId: userId,
      topic: sanitizePlainText(topic).toLowerCase(),
      question: cleaned
    }
  });
  return {
    id: created.id,
    topic: created.topic,
    question: created.question,
    createdAt: created.createdAt.toISOString(),
    answers: []
  };
}

export async function answerMentorQuestion(
  mentorId: string,
  questionId: string,
  rawAnswer: string
) {
  const question = await prisma.mentorQuestion.findUnique({ where: { id: questionId } });
  if (!question || question.isHidden) throw notFound("Question not found.");

  const cleaned = sanitizePlainText(rawAnswer);
  const check = checkCommunityText(cleaned);
  if (check.flagged) throw badRequest(check.reason ?? "Please keep answers respectful.");

  const created = await prisma.mentorAnswer.create({
    data: { questionId, mentorId, answer: cleaned },
    include: { mentor: { select: { anonHandle: true, role: true } } }
  });

  return {
    id: created.id,
    mentorHandle: created.mentor.anonHandle,
    mentorRole: created.mentor.role,
    answer: created.answer,
    createdAt: created.createdAt.toISOString()
  };
}

// ---------------------------------------------------------------------------
// Gentle Weekly Recap
// ---------------------------------------------------------------------------

export async function getWeeklyRecap(userId: string) {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 7);

  const [moods, journals, pomodoros, habits] = await Promise.all([
    prisma.moodEntry.findMany({ where: { userId, checkInDate: { gte: since } } }),
    prisma.journalEntry.count({ where: { userId, createdAt: { gte: since } } }),
    prisma.pomodoroSession.aggregate({
      where: { userId, completedAt: { gte: since } },
      _sum: { durationMinutes: true },
      _count: true
    }),
    prisma.habitLog.count({ where: { userId, logDate: { gte: since } } })
  ]);

  const avgMood =
    moods.length > 0
      ? Number(
          (
            moods.reduce((sum, m) => sum + MOOD_META[m.mood].score, 0) / moods.length
          ).toFixed(1)
        )
      : null;

  return {
    weekStart: since.toISOString(),
    checkIns: moods.length,
    averageMoodScore: avgMood,
    journalCount: journals,
    focusSessions: pomodoros._count,
    focusMinutes: pomodoros._sum.durationMinutes ?? 0,
    habitLogs: habits,
    gentleNote:
      moods.length === 0
        ? "Whenever you are ready, even a single check-in next week gives you a gentle anchor."
        : "Showing up for yourself in small ways adds up. Take next week one steady step at a time."
  };
}