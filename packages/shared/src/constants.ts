export const ROLES = [
  "student",
  "peer_mentor",
  "counselor",
  "moderator",
  "admin"
] as const;
export type Role = (typeof ROLES)[number];

export const MOODS = ["great", "good", "okay", "down", "struggling"] as const;
export type MoodType = (typeof MOODS)[number];

export const LANGUAGES = ["en", "hi", "bn", "ta", "mr"] as const;
export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: "English",
  hi: "हिन्दी (Hindi)",
  bn: "বাংলা (Bengali)",
  ta: "தமிழ் (Tamil)",
  mr: "मराठी (Marathi)"
};

export const COMPANION_TONES = [
  "warm",
  "practical",
  "brief",
  "reflective"
] as const;
export type CompanionTone = (typeof COMPANION_TONES)[number];

export const JOURNAL_TYPES = [
  "freeform",
  "gratitude",
  "cbt_thought_record"
] as const;
export type JournalType = (typeof JOURNAL_TYPES)[number];

export const HABIT_TYPES = ["sleep", "water", "exercise", "call_home"] as const;
export type HabitType = (typeof HABIT_TYPES)[number];

export const APPOINTMENT_MODES = ["in_person", "video", "phone"] as const;
export type AppointmentMode = (typeof APPOINTMENT_MODES)[number];

export const APPOINTMENT_STATUSES = [
  "scheduled",
  "rescheduled",
  "completed",
  "cancelled",
  "no_show"
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const RESOURCE_TYPES = ["article", "audio", "video", "exercise"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const REPORT_TARGET_TYPES = [
  "peer_message",
  "win_post",
  "mentor_question",
  "mentor_answer",
  "user"
] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_STATUSES = [
  "open",
  "reviewing",
  "resolved",
  "dismissed"
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const CRISIS_FLAG_STATUSES = ["new", "acknowledged", "resolved"] as const;
export type CrisisFlagStatus = (typeof CRISIS_FLAG_STATUSES)[number];

export const CRISIS_CATEGORIES = [
  "self_harm",
  "suicide",
  "abuse",
  "panic"
] as const;
export type CrisisCategory = (typeof CRISIS_CATEGORIES)[number];

// Mood metadata pairs color tokens with emoji, icon name, and text label
// so color is never the only signal.
export const MOOD_META: Record<
  MoodType,
  {
    label: string;
    emoji: string;
    icon: "Sun" | "Smile" | "Meh" | "CloudRain" | "HeartHandshake";
    score: number;
    tokenClass: string;
  }
> = {
  great: {
    label: "Great",
    emoji: "😊",
    icon: "Sun",
    score: 5,
    tokenClass: "bg-mood-great text-on-mood"
  },
  good: {
    label: "Good",
    emoji: "🙂",
    icon: "Smile",
    score: 4,
    tokenClass: "bg-mood-good text-on-mood"
  },
  okay: {
    label: "Okay",
    emoji: "😐",
    icon: "Meh",
    score: 3,
    tokenClass: "bg-mood-okay text-on-mood"
  },
  down: {
    label: "Down",
    emoji: "😔",
    icon: "CloudRain",
    score: 2,
    tokenClass: "bg-mood-down text-on-mood"
  },
  struggling: {
    label: "Struggling",
    emoji: "🫂",
    icon: "HeartHandshake",
    score: 1,
    tokenClass: "bg-mood-struggling text-on-mood"
  }
};

export const CONSENT_VERSION = "2026-01";
export const PROMPT_VERSION = "companion-v1";
export const ALLOWED_REACTIONS = ["🤍", "🫂", "🌱", "✨", "👏"] as const;

export const LIMITS = {
  PASSWORD_MIN: 10,
  PASSWORD_MAX: 128,
  HANDLE_MIN: 3,
  HANDLE_MAX: 24,
  NOTE_MAX: 500,
  JOURNAL_MAX: 10000,
  CHAT_MESSAGE_MAX: 2000,
  PEER_MESSAGE_MAX: 1000,
  MIN_ANALYTICS_GROUP_SIZE: 10,
  MAX_TAGS: 8
} as const;

// Verified Indian national helplines used as safe offline defaults.
// Campus-specific contacts are NEVER hardcoded here; they come from env config.
export const VERIFIED_NATIONAL_HELPLINES = {
  teleManas: {
    name: "Tele-MANAS (National Mental Health Helpline)",
    number: "14416",
    note: "24x7 toll-free mental health support across India"
  },
  emergency: {
    name: "India Emergency Services",
    number: "112",
    note: "Immediate police, medical, or emergency assistance"
  }
} as const;

// Gentle badges rewarded for showing up, never taken away for taking a break
export const BADGE_DEFINITIONS = [
  { id: "first_checkin", title: "First Step", description: "Logged your first mood check-in." },
  { id: "streak_3", title: "Steady Start", description: "Checked in on 3 days in a row." },
  { id: "streak_7", title: "Gentle Week", description: "Checked in across 7 days." },
  { id: "first_journal", title: "Quiet Pages", description: "Wrote your first encrypted journal entry." },
  { id: "calm_breather", title: "Breath Anchor", description: "Completed a guided breathing exercise." },
  { id: "study_balanced", title: "Balanced Focus", description: "Finished a mood-linked Pomodoro session." },
  { id: "peer_kind", title: "Kind Presence", description: "Shared encouragement inside a peer circle." }
] as const;