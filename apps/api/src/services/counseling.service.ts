import { Prisma } from "@prisma/client";
import type {
  AnonymousFeedbackInput,
  AppointmentDto,
  AppointmentMode,
  AppointmentStatus,
  BookAppointmentInput,
  CounselorPublicDto,
  ReplaceAvailabilityInput
} from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { encryptForUser, tryDecryptForUser } from "../lib/crypto.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { sanitizePlainText } from "../lib/sanitize.js";
import { recordAudit } from "./audit.service.js";

export async function listCounselors(): Promise<CounselorPublicDto[]> {
  const rows = await prisma.counselorProfile.findMany({
    include: {
      user: { select: { displayName: true, anonHandle: true, isActive: true } },
      feedback: { select: { rating: true } }
    },
    orderBy: { createdAt: "asc" }
  });

  return rows
    .filter((r) => r.user.isActive)
    .map((r) => {
      const ratingCount = r.feedback.length;
      const averageRating =
        ratingCount > 0
          ? Number(
              (r.feedback.reduce((sum, f) => sum + f.rating, 0) / ratingCount).toFixed(1)
            )
          : null;

      return {
        id: r.id,
        name: r.user.displayName || r.user.anonHandle,
        title: r.title,
        bio: r.bio,
        languages: r.languages,
        specialties: r.specialties,
        officeLocation: r.officeLocation,
        isVerified: r.isVerified,
        isAcceptingBookings: r.isAcceptingBookings,
        averageRating,
        ratingCount
      };
    });
}

export async function getCounselorAvailableSlots(counselorId: string, daysAhead = 7) {
  const counselor = await prisma.counselorProfile.findUnique({
    where: { id: counselorId },
    include: { availability: { where: { isActive: true } } }
  });
  if (!counselor) throw notFound("Counselor profile not found.");
  if (!counselor.isAcceptingBookings) return [];

  const now = new Date();
  const rangeEnd = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const booked = await prisma.appointment.findMany({
    where: {
      counselorId,
      status: { in: ["scheduled", "rescheduled"] },
      startAt: { gte: now, lte: rangeEnd }
    },
    select: { startAt: true, endAt: true }
  });

  const slots: Array<{ startAt: string; endAt: string }> = [];

  for (let d = 0; d < daysAhead; d += 1) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d));
    const dayOfWeek = day.getUTCDay();
    const rules = counselor.availability.filter((a) => a.dayOfWeek === dayOfWeek);

    for (const rule of rules) {
      const [startH, startM] = rule.startTime.split(":").map(Number);
      const [endH, endM] = rule.endTime.split(":").map(Number);
      const startMinutes = (startH ?? 0) * 60 + (startM ?? 0);
      const endMinutes = (endH ?? 0) * 60 + (endM ?? 0);

      for (let m = startMinutes; m + rule.slotMinutes <= endMinutes; m += rule.slotMinutes) {
        const slotStart = new Date(day.getTime());
        slotStart.setUTCHours(Math.floor(m / 60), m % 60, 0, 0);
        const slotEnd = new Date(slotStart.getTime() + rule.slotMinutes * 60 * 1000);

        if (slotStart <= now) continue;

        const overlaps = booked.some(
          (b) => slotStart < b.endAt && slotEnd > b.startAt
        );
        if (!overlaps) {
          slots.push({
            startAt: slotStart.toISOString(),
            endAt: slotEnd.toISOString()
          });
        }
      }
    }
  }

  return slots;
}

export async function bookAppointment(params: {
  studentId: string;
  input: BookAppointmentInput;
  ipAddress?: string | null;
}): Promise<AppointmentDto> {
  const startAt = new Date(params.input.startAt);
  if (Number.isNaN(startAt.getTime()) || startAt <= new Date()) {
    throw badRequest("Please choose a future appointment time.");
  }
  const endAt = new Date(startAt.getTime() + 45 * 60 * 1000);

  const student = await prisma.user.findUnique({
    where: { id: params.studentId },
    select: { id: true, wrappedDataKey: true }
  });
  if (!student) throw notFound("Account not found.");

  const cleanNote = params.input.studentNote
    ? sanitizePlainText(params.input.studentNote)
    : null;
  const studentNoteEnc = cleanNote
    ? encryptForUser(student.wrappedDataKey, cleanNote)
    : null;

  // Serializable transaction guarantees two students clicking the same slot simultaneously
  // cannot double-book it.
  const created = await prisma.$transaction(
    async (tx) => {
      const counselor = await tx.counselorProfile.findUnique({
        where: { id: params.input.counselorId },
        include: { user: { select: { displayName: true, anonHandle: true } } }
      });
      if (!counselor || !counselor.isAcceptingBookings) {
        throw notFound("This counselor is not accepting bookings right now.");
      }

      const overlap = await tx.appointment.findFirst({
        where: {
          counselorId: counselor.id,
          status: { in: ["scheduled", "rescheduled"] },
          startAt: { lt: endAt },
          endAt: { gt: startAt }
        },
        select: { id: true }
      });

      if (overlap) {
        throw conflict(
          "Someone just reserved that time slot. Please pick another open slot.",
          "SLOT_UNAVAILABLE"
        );
      }

      return tx.appointment.create({
        data: {
          studentId: student.id,
          counselorId: counselor.id,
          startAt,
          endAt,
          mode: params.input.mode,
          status: "scheduled",
          studentNoteEnc
        },
        include: {
          counselor: {
            include: { user: { select: { displayName: true, anonHandle: true } } }
          }
        }
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  await recordAudit({
    actorId: student.id,
    action: "counseling.appointment_booked",
    targetType: "appointment",
    targetId: created.id,
    ipAddress: params.ipAddress
  });

  return {
    id: created.id,
    studentId: created.studentId,
    counselorId: created.counselorId,
    counselorName: created.counselor.user.displayName || created.counselor.user.anonHandle,
    startAt: created.startAt.toISOString(),
    endAt: created.endAt.toISOString(),
    status: created.status,
    mode: created.mode as AppointmentMode,
    studentNote: cleanNote,
    reflection: null,
    counselorNote: null
  };
}

export async function listStudentAppointments(studentId: string): Promise<AppointmentDto[]> {
  const student = await prisma.user.findUnique({
    where: { id: studentId },
    select: { wrappedDataKey: true }
  });
  if (!student) throw notFound("Account not found.");

  const rows = await prisma.appointment.findMany({
    where: { studentId },
    orderBy: { startAt: "desc" },
    include: {
      counselor: {
        include: { user: { select: { displayName: true, anonHandle: true } } }
      }
    }
  });

  return rows.map((row) => ({
    id: row.id,
    studentId: row.studentId,
    counselorId: row.counselorId,
    counselorName: row.counselor.user.displayName || row.counselor.user.anonHandle,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    status: row.status,
    mode: row.mode as AppointmentMode,
    studentNote: tryDecryptForUser(student.wrappedDataKey, row.studentNoteEnc),
    reflection: tryDecryptForUser(student.wrappedDataKey, row.reflectionEnc),
    // Counselor private notes are NEVER returned to students
    counselorNote: null
  }));
}

export async function rescheduleAppointment(params: {
  studentId: string;
  appointmentId: string;
  startAtIso: string;
  mode?: AppointmentMode;
}) {
  const nextStart = new Date(params.startAtIso);
  if (Number.isNaN(nextStart.getTime()) || nextStart <= new Date()) {
    throw badRequest("Please select a future time slot.");
  }
  const nextEnd = new Date(nextStart.getTime() + 45 * 60 * 1000);

  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.appointment.findUnique({
        where: { id: params.appointmentId }
      });
      if (!existing) throw notFound("Appointment not found.");
      if (existing.studentId !== params.studentId) {
        throw forbidden("You can only reschedule your own appointments.", "OWNERSHIP_DENIED");
      }
      if (existing.status === "cancelled" || existing.status === "completed") {
        throw badRequest("This appointment can no longer be rescheduled.");
      }

      const clash = await tx.appointment.findFirst({
        where: {
          id: { not: existing.id },
          counselorId: existing.counselorId,
          status: { in: ["scheduled", "rescheduled"] },
          startAt: { lt: nextEnd },
          endAt: { gt: nextStart }
        },
        select: { id: true }
      });
      if (clash) {
        throw conflict("That slot is already booked. Please choose another time.");
      }

      return tx.appointment.update({
        where: { id: existing.id },
        data: {
          startAt: nextStart,
          endAt: nextEnd,
          status: "rescheduled",
          ...(params.mode ? { mode: params.mode } : {})
        },
        select: {
          id: true,
          startAt: true,
          endAt: true,
          status: true,
          mode: true
        }
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}

export async function cancelAppointment(params: {
  userId: string;
  role: string;
  appointmentId: string;
  ipAddress?: string | null;
}) {
  const existing = await prisma.appointment.findUnique({
    where: { id: params.appointmentId },
    include: { counselor: { select: { userId: true } } }
  });
  if (!existing) throw notFound("Appointment not found.");

  const isStudentOwner = existing.studentId === params.userId;
  const isCounselorOwner = existing.counselor.userId === params.userId;
  if (!isStudentOwner && !isCounselorOwner && params.role !== "admin") {
    throw forbidden("You cannot cancel this appointment.", "OWNERSHIP_DENIED");
  }

  const updated = await prisma.appointment.update({
    where: { id: existing.id },
    data: { status: "cancelled" },
    select: { id: true, status: true }
  });

  await recordAudit({
    actorId: params.userId,
    actorRole: params.role,
    action: "counseling.appointment_cancelled",
    targetType: "appointment",
    targetId: existing.id,
    ipAddress: params.ipAddress
  });

  return updated;
}

export async function saveStudentReflection(params: {
  studentId: string;
  appointmentId: string;
  reflection: string;
}) {
  const student = await prisma.user.findUnique({
    where: { id: params.studentId },
    select: { wrappedDataKey: true }
  });
  if (!student) throw notFound("Account not found.");

  const existing = await prisma.appointment.findUnique({
    where: { id: params.appointmentId },
    select: { id: true, studentId: true }
  });
  if (!existing) throw notFound("Appointment not found.");
  if (existing.studentId !== params.studentId) {
    throw forbidden("You can only save reflections for your own sessions.", "OWNERSHIP_DENIED");
  }

  const cleaned = sanitizePlainText(params.reflection);
  await prisma.appointment.update({
    where: { id: existing.id },
    data: { reflectionEnc: encryptForUser(student.wrappedDataKey, cleaned) }
  });
  return { ok: true };
}

export async function submitAnonymousFeedback(input: AnonymousFeedbackInput) {
  const counselor = await prisma.counselorProfile.findUnique({
    where: { id: input.counselorId },
    select: { id: true }
  });
  if (!counselor) throw notFound("Counselor profile not found.");

  await prisma.counselingFeedback.create({
    data: {
      counselorId: counselor.id,
      rating: input.rating,
      comment: input.comment ? sanitizePlainText(input.comment) : null
    }
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Counselor-only dashboard operations
// ---------------------------------------------------------------------------

export async function listCounselorAppointments(
  counselorUserId: string,
  ipAddress?: string | null
): Promise<AppointmentDto[]> {
  const counselor = await prisma.counselorProfile.findUnique({
    where: { userId: counselorUserId },
    include: { user: { select: { wrappedDataKey: true } } }
  });
  if (!counselor) throw notFound("No counselor profile is linked to this account.");

  const rows = await prisma.appointment.findMany({
    where: { counselorId: counselor.id },
    orderBy: { startAt: "asc" },
    include: {
      student: { select: { displayName: true, anonHandle: true, wrappedDataKey: true } }
    }
  });

  await recordAudit({
    actorId: counselorUserId,
    actorRole: "counselor",
    action: "counselor.appointments_viewed",
    targetType: "counselor_profile",
    targetId: counselor.id,
    ipAddress
  });

  return rows.map((row) => ({
    id: row.id,
    studentId: row.studentId,
    counselorId: row.counselorId,
    studentName: row.student.displayName || row.student.anonHandle,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    status: row.status,
    mode: row.mode as AppointmentMode,
    studentNote: tryDecryptForUser(row.student.wrappedDataKey, row.studentNoteEnc),
    reflection: null, // Student's post-session private reflection stays private
    counselorNote: tryDecryptForUser(counselor.user.wrappedDataKey, row.counselorNoteEnc)
  }));
}

export async function saveCounselorNote(params: {
  counselorUserId: string;
  appointmentId: string;
  note: string;
  status?: AppointmentStatus;
  ipAddress?: string | null;
}) {
  const counselor = await prisma.counselorProfile.findUnique({
    where: { userId: params.counselorUserId },
    include: { user: { select: { wrappedDataKey: true } } }
  });
  if (!counselor) throw notFound("Counselor profile not found.");

  const existing = await prisma.appointment.findUnique({
    where: { id: params.appointmentId }
  });
  if (!existing) throw notFound("Appointment not found.");
  if (existing.counselorId !== counselor.id) {
    throw forbidden("Counselor notes are visible only to the assigned counselor.", "OWNERSHIP_DENIED");
  }

  const cleaned = sanitizePlainText(params.note);
  const updated = await prisma.appointment.update({
    where: { id: existing.id },
    data: {
      counselorNoteEnc: encryptForUser(counselor.user.wrappedDataKey, cleaned),
      ...(params.status ? { status: params.status } : {})
    },
    select: { id: true, status: true }
  });

  await recordAudit({
    actorId: params.counselorUserId,
    actorRole: "counselor",
    action: "counselor.appointment_note_saved",
    targetType: "appointment",
    targetId: existing.id,
    ipAddress: params.ipAddress
  });

  return updated;
}

export async function replaceCounselorAvailability(
  counselorUserId: string,
  input: ReplaceAvailabilityInput
) {
  const counselor = await prisma.counselorProfile.findUnique({
    where: { userId: counselorUserId },
    select: { id: true }
  });
  if (!counselor) throw notFound("Counselor profile not found.");

  await prisma.$transaction([
    prisma.counselorAvailability.deleteMany({ where: { counselorId: counselor.id } }),
    prisma.counselorAvailability.createMany({
      data: input.slots.map((s) => ({
        counselorId: counselor.id,
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        slotMinutes: s.slotMinutes,
        isActive: s.isActive
      }))
    })
  ]);

  return prisma.counselorAvailability.findMany({
    where: { counselorId: counselor.id },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }]
  });
}

export async function listOptInCrisisFlags() {
  return prisma.crisisFlag.findMany({
    orderBy: { createdAt: "desc" },
    take: 50
  });
}