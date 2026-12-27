import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import argon2 from "argon2";
import { PrismaClient, Role, Language, MoodType, ResourceType } from "@prisma/client";

// Load root .env when running from apps/api workspace
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to run dev seed script in production.");
  process.exit(1);
}

const prisma = new PrismaClient();

const MASTER_KEY_HEX =
  process.env.ENCRYPTION_MASTER_KEY ??
  "0000000000000000000000000000000000000000000000000000000000000000";

if (!/^[0-9a-fA-F]{64}$/.test(MASTER_KEY_HEX)) {
  console.error("ENCRYPTION_MASTER_KEY must be a 64-hex-character (32-byte) string.");
  process.exit(1);
}

const MASTER_KEY = Buffer.from(MASTER_KEY_HEX, "hex");

function aesEncrypt(key: Buffer, plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function createWrappedDataKey(): { dek: Buffer; wrapped: string } {
  const dek = crypto.randomBytes(32);
  const wrapped = aesEncrypt(MASTER_KEY, dek.toString("base64"));
  return { dek, wrapped };
}

function unwrapDataKey(wrapped: string): Buffer {
  const [ivB64, tagB64, dataB64] = wrapped.split(".");
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Invalid wrapped data key format");
  }
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    MASTER_KEY,
    Buffer.from(ivB64, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final()
  ]);
  return Buffer.from(decrypted.toString("utf8"), "base64");
}

async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1
  });
}

async function upsertUser(params: {
  email: string;
  password: string;
  role: Role;
  anonHandle: string;
  displayName: string;
  hostel?: string;
  academicYear?: number;
  branch?: string;
  interests?: string[];
  goals?: string[];
}) {
  const email = params.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return existing;
  }

  const passwordHash = await hashPassword(params.password);
  const { wrapped } = createWrappedDataKey();
  const now = new Date();

  return prisma.user.create({
    data: {
      email,
      passwordHash,
      role: params.role,
      emailVerifiedAt: now,
      onboardingComplete: true,
      anonHandle: params.anonHandle,
      displayName: params.displayName,
      hostel: params.hostel ?? null,
      academicYear: params.academicYear ?? null,
      branch: params.branch ?? null,
      preferredLanguage: Language.en,
      interests: params.interests ?? [],
      goals: params.goals ?? [],
      consentAcceptedAt: now,
      consentVersion: "2026-01",
      wrappedDataKey: wrapped,
      dataKeyVersion: process.env.ENCRYPTION_KEY_VERSION ?? "v1"
    }
  });
}

function daysFromNow(offset: number, hour = 10, minute = 0): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  d.setUTCHours(hour, minute, 0, 0);
  return d;
}

async function main() {
  console.log("Seeding Campus Companion local database...");

  const admin = await upsertUser({
    email: process.env.SEED_ADMIN_EMAIL ?? "admin@example.edu",
    password: process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe!DevAdmin123",
    role: Role.admin,
    anonHandle: "CampusGuide01",
    displayName: "Admin (Dev Account)"
  });

  const counselorUser = await upsertUser({
    email: process.env.SEED_COUNSELOR_EMAIL ?? "counselor@example.edu",
    password: process.env.SEED_COUNSELOR_PASSWORD ?? "ChangeMe!DevCounselor123",
    role: Role.counselor,
    anonHandle: "ListeningChair",
    displayName: "Counselor (Demo Account)"
  });

  const mentor = await upsertUser({
    email: process.env.SEED_MENTOR_EMAIL ?? "mentor@example.edu",
    password: process.env.SEED_MENTOR_PASSWORD ?? "ChangeMe!DevMentor123",
    role: Role.peer_mentor,
    anonHandle: "QuietBanyan07",
    displayName: "Senior Peer Mentor (Demo)",
    hostel: "North Block",
    academicYear: 3,
    branch: "Computer Science",
    interests: ["music", "exam-tips", "hostel-life"],
    goals: ["support-freshers"]
  });

  const student = await upsertUser({
    email: process.env.SEED_STUDENT_EMAIL ?? "student@example.edu",
    password: process.env.SEED_STUDENT_PASSWORD ?? "ChangeMe!DevStudent123",
    role: Role.student,
    anonHandle: "MorningLotus12",
    displayName: "First-Year Student (Demo)",
    hostel: "Block A",
    academicYear: 1,
    branch: "Electronics",
    interests: ["music", "reading", "exam-tips"],
    goals: ["manage-stress", "sleep-better"]
  });

  // Demo counselor profile intentionally leaves credentials/verification off
  // until an institution replaces it with real verified staff data.
  const counselorProfile = await prisma.counselorProfile.upsert({
    where: { userId: counselorUser.id },
    update: {},
    create: {
      userId: counselorUser.id,
      title: "Student Counselor (Demo Profile - replace before launch)",
      bio: "Placeholder profile for local testing. Replace with your verified campus counselor bio, qualifications, and real office hours before deployment.",
      languages: [Language.en, Language.hi],
      specialties: ["First-year adjustment", "Exam anxiety", "Homesickness"],
      officeLocation: "Configure real office location in Admin",
      isVerified: false,
      isAcceptingBookings: true
    }
  });

  const existingSlots = await prisma.counselorAvailability.count({
    where: { counselorId: counselorProfile.id }
  });
  if (existingSlots === 0) {
    // Monday (1) to Friday (5), 10:00 to 16:00, 45-minute slots
    await prisma.counselorAvailability.createMany({
      data: [1, 2, 3, 4, 5].map((dayOfWeek) => ({
        counselorId: counselorProfile.id,
        dayOfWeek,
        startTime: "10:00",
        endTime: "16:00",
        slotMinutes: 45,
        isActive: true
      }))
    });
  }

  // Peer circles
  const circles = [
    {
      slug: "homesickness",
      name: "Missing Home, Gently",
      description: "A calm corner for first-years adjusting to living away from family.",
      topic: "homesickness"
    },
    {
      slug: "exam-calm",
      name: "Exam Stress & Study Balance",
      description: "Share small study wins, breathing pauses, and prep support without comparison.",
      topic: "exams"
    },
    {
      slug: "hostel-life",
      name: "Hostel Life & Roommate Chats",
      description: "Talk through late nights, mess food, sleep schedules, and hostel routines.",
      topic: "hostel"
    },
    {
      slug: "making-friends",
      name: "Finding Your People",
      description: "Low-pressure chat for anyone feeling shy or still settling in socially.",
      topic: "social"
    }
  ];

  for (const circle of circles) {
    await prisma.peerCircle.upsert({
      where: { slug: circle.slug },
      update: {},
      create: circle
    });
  }

  // Community challenges (gentle, never guilt-inducing)
  const challengeCount = await prisma.communityChallenge.count();
  if (challengeCount === 0) {
    await prisma.communityChallenge.createMany({
      data: [
        {
          title: "7 Days of One Glass of Water on Waking",
          description: "Start small. Pause for one glass of water and one slow breath each morning.",
          durationDays: 7
        },
        {
          title: "5-Day Evening Screen Break",
          description: "Step away from screens for 15 minutes before sleep, even on busy nights.",
          durationDays: 5
        },
        {
          title: "Call or Text Someone Back Home",
          description: "Send one short voice note or photo to family or an old friend twice this week.",
          durationDays: 7
        }
      ]
    });
  }

  // Starter resource library
  const resources = [
    {
      slug: "first-month-homesickness",
      title: "When Hostel Nights Feel Quiet: A Gentle Guide to Homesickness",
      summary: "Small rituals that make a new hostel room feel familiar without rushing your feelings.",
      body: "Missing home in your first semester is a normal sign that you care deeply about where you came from.\n\nTry building one tiny bridge ritual: a photo on your desk, a Sunday tea-time call, or listening to a song that reminds you of home while unpacking slowly.\n\nWhen waves feel heavy, step outside for ten minutes of fresh air or drop into the Missing Home peer circle.",
      type: ResourceType.article,
      durationMinutes: 4,
      tags: ["homesickness", "hostel"],
      recommendedForMoods: [MoodType.down, MoodType.struggling]
    },
    {
      slug: "exam-panic-reset",
      title: "Three-Minute Exam Anxiety Reset",
      summary: "A quick grounding sequence you can use before entering an exam hall.",
      body: "Notice your feet flat on the floor. Exhale longer than you inhale: breathe in for 4 counts, out for 6 counts, five times.\n\nName one small question you know how to begin. You do not need to solve the whole paper in the first minute.",
      type: ResourceType.exercise,
      durationMinutes: 3,
      tags: ["exams", "grounding"],
      recommendedForMoods: [MoodType.down, MoodType.okay, MoodType.struggling]
    },
    {
      slug: "box-breathing-basics",
      title: "Box Breathing for Racing Thoughts",
      summary: "Use the 4-4-4-4 rhythm inside Guided Tools to settle your nervous system.",
      body: "Inhale for 4 seconds, hold softly for 4, exhale for 4, hold for 4. Repeat four rounds. If holding feels uncomfortable, shorten it to 3 seconds.",
      type: ResourceType.exercise,
      durationMinutes: 4,
      tags: ["breathing", "sleep"],
      recommendedForMoods: [MoodType.okay, MoodType.down]
    },
    {
      slug: "sleep-in-noisy-hostel",
      title: "Sleeping Better in a Shared Hostel Room",
      summary: "Practical ideas for winding down when corridors stay loud past midnight.",
      body: "Focus on what you can control: consistent wake times where possible, warm dim light 30 minutes before bed, earplugs or steady fan noise, and avoiding caffeine after late afternoon.\n\nOne short night does not ruin your week. Rest whenever you can.",
      type: ResourceType.article,
      durationMinutes: 5,
      tags: ["sleep", "hostel"],
      recommendedForMoods: [MoodType.okay, MoodType.down]
    },
    {
      slug: "making-friends-slowly",
      title: "It Is Okay If Your Circle Takes a Semester",
      summary: "Why quiet first-year friendships often grow stronger than instant groups.",
      body: "Many students feel like everyone else already found their best friends in week one. In reality, most first-year groups reshuffle several times during the first year.\n\nStart with small moments: asking someone about a lab sheet, joining one club session, or offering to grab tea after class.",
      type: ResourceType.article,
      durationMinutes: 4,
      tags: ["social", "adjustment"],
      recommendedForMoods: [MoodType.down, MoodType.okay]
    },
    {
      slug: "small-wins-celebration",
      title: "Noticing Small Wins on Ordinary Days",
      summary: "Attending one class, replying to a message, or eating lunch counts as progress.",
      body: "When college feels overwhelming, write down one tiny thing that went alright today. Over weeks, those quiet notes remind you that you are moving forward.",
      type: ResourceType.article,
      durationMinutes: 3,
      tags: ["gratitude", "resilience"],
      recommendedForMoods: [MoodType.good, MoodType.great, MoodType.okay]
    }
  ];

  for (const res of resources) {
    await prisma.resource.upsert({
      where: { slug: res.slug },
      update: {},
      create: {
        ...res,
        language: Language.en,
        isPublished: true,
        createdById: admin.id
      }
    });
  }

  // Sample upcoming campus events
  const eventCount = await prisma.campusEvent.count();
  if (eventCount === 0) {
    await prisma.campusEvent.createMany({
      data: [
        {
          title: "Unwind & Tea: First-Year Welcome Circle",
          description: "An informal, quiet gathering for tea, light games, and meeting fellow first-years.",
          location: "Student Activity Room (update venue in Admin)",
          startAt: daysFromNow(4, 11, 30),
          endAt: daysFromNow(4, 13, 0),
          capacity: 30,
          tags: ["social", "first-year"],
          createdById: admin.id
        },
        {
          title: "Calm Study Planning Before Mid-Sems",
          description: "Build a realistic revision plan with built-in rest breaks and sleep protection.",
          location: "Library Seminar Hall (update venue in Admin)",
          startAt: daysFromNow(8, 10, 0),
          endAt: daysFromNow(8, 11, 15),
          capacity: 50,
          tags: ["exams", "study-skills"],
          createdById: admin.id
        }
      ]
    });
  }

  // Sample mood history for the demo student (encrypted with the student's DEK)
  const moodCount = await prisma.moodEntry.count({ where: { userId: student.id } });
  if (moodCount === 0) {
    const studentDek = unwrapDataKey(student.wrappedDataKey);
    const sampleMoods: Array<{ offset: number; mood: MoodType; intensity: number; tags: string[]; note: string }> = [
      { offset: -4, mood: MoodType.okay, intensity: 3, tags: ["hostel"], note: "Settling into lab timings slowly." },
      { offset: -3, mood: MoodType.down, intensity: 2, tags: ["homesickness"], note: "Missed dinner at home tonight." },
      { offset: -2, mood: MoodType.good, intensity: 4, tags: ["friends", "music"], note: "Walked around campus with a classmate." },
      { offset: -1, mood: MoodType.okay, intensity: 3, tags: ["exams"], note: "Started organizing notes for quizzes." },
      { offset: 0, mood: MoodType.good, intensity: 4, tags: ["sleep", "call-home"], note: "Slept better and called home." }
    ];

    for (const item of sampleMoods) {
      await prisma.moodEntry.create({
        data: {
          userId: student.id,
          mood: item.mood,
          intensity: item.intensity,
          tags: item.tags,
          noteEnc: aesEncrypt(studentDek, item.note),
          checkInDate: daysFromNow(item.offset, 0, 0)
        }
      });
    }
  }

  // Sample anonymous Q&A entry
  const qaCount = await prisma.mentorQuestion.count();
  if (qaCount === 0) {
    const q = await prisma.mentorQuestion.create({
      data: {
        authorId: student.id,
        topic: "exams",
        question: "How did you stop panicking when you saw classmates revising way faster before first mid-sems?"
      }
    });
    await prisma.mentorAnswer.create({
      data: {
        questionId: q.id,
        mentorId: mentor.id,
        answer: "I muted study-stress group chats for a week and picked two topics per day from past papers. Most people look more confident than they feel, so moving at your own steady pace really works."
      }
    });
  }

  console.log("Seed completed.");
  console.log("Demo accounts (local dev only):");
  console.log(`  admin:     ${admin.email}`);
  console.log(`  counselor: ${counselorUser.email}`);
  console.log(`  mentor:    ${mentor.email}`);
  console.log(`  student:   ${student.email}`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });