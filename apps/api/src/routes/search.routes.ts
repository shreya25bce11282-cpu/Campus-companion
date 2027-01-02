import { Router } from "express";
import { globalSearchSchema } from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";
import { validate } from "../middleware/validate.js";
import { listJournalEntries } from "../services/journal.service.js";

export const searchRouter = Router();
searchRouter.use(requireAuth);

searchRouter.get(
  "/",
  validate(globalSearchSchema, "query"),
  asyncHandler(async (req, res) => {
    const q = String(req.query.q ?? "").trim();

    const [resources, circles, events, journals] = await Promise.all([
      prisma.resource.findMany({
        where: {
          isPublished: true,
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { summary: { contains: q, mode: "insensitive" } }
          ]
        },
        select: { id: true, title: true, type: true, summary: true },
        take: 5
      }),
      prisma.peerCircle.findMany({
        where: {
          isActive: true,
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { topic: { contains: q, mode: "insensitive" } }
          ]
        },
        select: { id: true, name: true, topic: true },
        take: 4
      }),
      prisma.campusEvent.findMany({
        where: {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } }
          ]
        },
        select: { id: true, title: true, startAt: true },
        take: 4
      }),
      listJournalEntries(req.auth!.userId, { q, limit: 4 })
    ]);

    res.json({
      resources,
      circles,
      events: events.map((e) => ({
        id: e.id,
        title: e.title,
        startAt: e.startAt.toISOString()
      })),
      journals: journals.map((j) => ({
        id: j.id,
        title: j.title || "Untitled entry",
        type: j.type
      }))
    });
  })
);