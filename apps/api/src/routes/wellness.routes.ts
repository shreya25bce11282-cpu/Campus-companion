import { Router } from "express";
import { z } from "zod";
import {
  createExamSchema,
  createFutureLetterSchema,
  createMentorAnswerSchema,
  createMentorQuestionSchema,
  createPomodoroSchema,
  createWinPostSchema,
  logHabitSchema
} from "@campus/shared";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { messagingLimiter } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import { awardXpAndBadge } from "../services/user.service.js";
import {
  answerMentorQuestion,
  askMentorQuestion,
  cheerWin,
  createExam,
  createFutureLetter,
  createWin,
  deleteExam,
  getHabitsOverview,
  getStudyOverview,
  getWeeklyRecap,
  listFutureLetters,
  listMentorQa,
  listWins,
  logHabit,
  logPomodoro
} from "../services/wellness.service.js";

const idParamSchema = z.object({ id: z.string().uuid() });

export const wellnessRouter = Router();
wellnessRouter.use(requireAuth);

// Study wellness
wellnessRouter.get(
  "/study",
  asyncHandler(async (req, res) => {
    res.json(await getStudyOverview(req.auth!.userId));
  })
);

wellnessRouter.post(
  "/study/exams",
  validate(createExamSchema),
  asyncHandler(async (req, res) => {
    const exam = await createExam(req.auth!.userId, req.body);
    res.status(201).json({ exam });
  })
);

wellnessRouter.delete(
  "/study/exams/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    res.json(await deleteExam(req.auth!.userId, req.params.id!));
  })
);

wellnessRouter.post(
  "/study/pomodoro",
  validate(createPomodoroSchema),
  asyncHandler(async (req, res) => {
    const session = await logPomodoro(req.auth!.userId, req.body);
    res.status(201).json({ session });
  })
);

// Guided breathing completion reward (gentle XP + badge)
wellnessRouter.post(
  "/guided-complete",
  asyncHandler(async (req, res) => {
    await awardXpAndBadge(req.auth!.userId, 5, "calm_breather");
    res.json({ ok: true });
  })
);

// Sleep & habits
wellnessRouter.get(
  "/habits",
  asyncHandler(async (req, res) => {
    res.json(await getHabitsOverview(req.auth!.userId));
  })
);

wellnessRouter.post(
  "/habits",
  validate(logHabitSchema),
  asyncHandler(async (req, res) => {
    const log = await logHabit(req.auth!.userId, req.body);
    res.status(201).json({ log });
  })
);

// Letter to future me
wellnessRouter.get(
  "/letters",
  asyncHandler(async (req, res) => {
    const letters = await listFutureLetters(req.auth!.userId);
    res.json({ letters });
  })
);

wellnessRouter.post(
  "/letters",
  validate(createFutureLetterSchema),
  asyncHandler(async (req, res) => {
    const letter = await createFutureLetter(req.auth!.userId, req.body);
    res.status(201).json({ letter });
  })
);

// Wins wall
wellnessRouter.get(
  "/wins",
  asyncHandler(async (_req, res) => {
    const wins = await listWins();
    res.json({ wins });
  })
);

wellnessRouter.post(
  "/wins",
  messagingLimiter,
  validate(createWinPostSchema),
  asyncHandler(async (req, res) => {
    const win = await createWin(req.auth!.userId, req.body.content);
    res.status(201).json({ win });
  })
);

wellnessRouter.post(
  "/wins/:id/cheer",
  messagingLimiter,
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const win = await cheerWin(req.params.id!);
    res.json({ win });
  })
);

// Anonymous Q&A with senior mentors
wellnessRouter.get(
  "/mentor-qa",
  asyncHandler(async (_req, res) => {
    const questions = await listMentorQa();
    res.json({ questions });
  })
);

wellnessRouter.post(
  "/mentor-qa",
  messagingLimiter,
  validate(createMentorQuestionSchema),
  asyncHandler(async (req, res) => {
    const question = await askMentorQuestion(
      req.auth!.userId,
      req.body.topic,
      req.body.question
    );
    res.status(201).json({ question });
  })
);

wellnessRouter.post(
  "/mentor-qa/:id/answers",
  requireRole("peer_mentor", "counselor", "admin"),
  messagingLimiter,
  validate(idParamSchema, "params"),
  validate(createMentorAnswerSchema),
  asyncHandler(async (req, res) => {
    const answer = await answerMentorQuestion(
      req.auth!.userId,
      req.params.id!,
      req.body.answer
    );
    res.status(201).json({ answer });
  })
);

// Weekly wellness recap
wellnessRouter.get(
  "/weekly-recap",
  asyncHandler(async (req, res) => {
    const recap = await getWeeklyRecap(req.auth!.userId);
    res.json({ recap });
  })
);