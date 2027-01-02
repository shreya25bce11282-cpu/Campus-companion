import { Prisma } from "@prisma/client";
import type { CreateEventInput } from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { conflict, notFound } from "../lib/errors.js";
import { buildIcsCalendar } from "../lib/ics.js";
import { sanitizePlainText } from "../lib/sanitize.js";

export async function listEvents(userId?: string) {
  const rows = await prisma.campusEvent.findMany({
    orderBy: { startAt: "asc" },
    include: {
      _count: { select: { rsvps: true } },
      ...(userId ? { rsvps: { where: { userId }, select: { id: true } } } : {})
    }
  });

  return rows.map((ev) => ({
    id: ev.id,
    title: ev.title,
    description: ev.description,
    location: ev.location,
    startAt: ev.startAt.toISOString(),
    endAt: ev.endAt.toISOString(),
    capacity: ev.capacity,
    rsvpCount: ev._count.rsvps,
    spotsLeft: Math.max(0, ev.capacity - ev._count.rsvps),
    tags: ev.tags,
    isJoined: "rsvps" in ev && Array.isArray(ev.rsvps) ? ev.rsvps.length > 0 : false
  }));
}

export async function createEvent(adminId: string, input: CreateEventInput) {
  return prisma.campusEvent.create({
    data: {
      title: sanitizePlainText(input.title),
      description: sanitizePlainText(input.description),
      location: sanitizePlainText(input.location),
      startAt: new Date(input.startAt),
      endAt: new Date(input.endAt),
      capacity: input.capacity,
      tags: input.tags.map((t) => sanitizePlainText(t).toLowerCase()).filter(Boolean),
      createdById: adminId
    }
  });
}

export async function rsvpEvent(userId: string, eventId: string) {
  return prisma.$transaction(
    async (tx) => {
      const event = await tx.campusEvent.findUnique({
        where: { id: eventId },
        include: { _count: { select: { rsvps: true } } }
      });
      if (!event) throw notFound("Event not found.");

      const existing = await tx.eventRsvp.findUnique({
        where: { eventId_userId: { eventId, userId } }
      });
      if (existing) return { joined: true, spotsLeft: Math.max(0, event.capacity - event._count.rsvps) };

      if (event._count.rsvps >= event.capacity) {
        throw conflict("This workshop is currently full.", "EVENT_FULL");
      }

      await tx.eventRsvp.create({ data: { eventId, userId } });
      return {
        joined: true,
        spotsLeft: Math.max(0, event.capacity - (event._count.rsvps + 1))
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}

export async function cancelRsvp(userId: string, eventId: string) {
  await prisma.eventRsvp.deleteMany({ where: { eventId, userId } });
  return { joined: false };
}

export async function exportEventIcs(eventId: string) {
  const event = await prisma.campusEvent.findUnique({ where: { id: eventId } });
  if (!event) throw notFound("Event not found.");

  const ics = buildIcsCalendar({
    uid: event.id,
    title: event.title,
    description: event.description,
    location: event.location,
    startAt: event.startAt,
    endAt: event.endAt
  });

  return {
    filename: `campus-event-${event.id.slice(0, 8)}.ics`,
    ics
  };
}