import type {
  AppointmentMode,
  AppointmentStatus,
  CompanionTone,
  CrisisCategory,
  JournalType,
  Language,
  MoodType,
  ResourceType,
  Role
} from "./constants.js";

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: unknown;
  };
}

export interface SafeUserProfile {
  id: string;
  email: string;
  role: Role;
  emailVerified: boolean;
  totpEnabled: boolean;
  onboardingComplete: boolean;
  anonHandle: string;
  displayName: string | null;
  hostel: string | null;
  academicYear: number | null;
  branch: string | null;
  preferredLanguage: Language;
  interests: string[];
  goals: string[];
  consentAcceptedAt: string | null;
  consentVersion: string | null;
  crisisFlagOptIn: boolean;
  trustedContactName: string | null;
  trustedContactPhone: string | null;
  trustedContactEmail: string | null;
  trustedContactOptIn: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  weeklyReportOptIn: boolean;
  xp: number;
  badges: string[];
  createdAt: string;
}

export interface HelplineEntry {
  id: string;
  name: string;
  number: string | null;
  email?: string | null;
  location?: string | null;
  hours?: string | null;
  note: string;
  verified: boolean;
  configured: boolean;
}

export interface EmergencyConfigPayload {
  helplines: HelplineEntry[];
  missingCampusConfigKeys: string[];
  hasUnconfiguredCampusHelp: boolean;
}

export interface CrisisResponsePayload {
  crisis: true;
  categories: CrisisCategory[];
  message: string;
  helplines: HelplineEntry[];
  canNotifyTrustedContact: boolean;
  anonymousFlagSent: boolean;
}

export interface MoodEntryDto {
  id: string;
  mood: MoodType;
  intensity: number;
  tags: string[];
  note: string | null;
  checkInDate: string;
  createdAt: string;
}

export interface MoodSummaryDto {
  currentStreak: number;
  totalCheckIns: number;
  averageScore: number | null;
  mostFrequentMood: MoodType | null;
  topTags: Array<{ tag: string; count: number }>;
  insightText: string;
  heatmap: Array<{ date: string; mood: MoodType; score: number }>;
  trend: Array<{ date: string; score: number; mood: MoodType }>;
}

export interface JournalEntryDto {
  id: string;
  type: JournalType;
  title: string | null;
  content: string;
  mood: MoodType | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ChatSessionDto {
  id: string;
  title: string | null;
  tone: CompanionTone;
  promptVersion: string;
  handedOffToCounselor: boolean;
  updatedAt: string;
}

export interface ChatMessageDto {
  id: string;
  sessionId: string;
  role: "user" | "assistant" | "system";
  content: string;
  crisisTriggered: boolean;
  crisisCategories: string[];
  createdAt: string;
}

export interface PeerMessageDto {
  id: string;
  circleId: string;
  authorHandle: string;
  isOwnMessage: boolean;
  content: string;
  reactions: Array<{ emoji: string; count: number; reactedByMe: boolean }>;
  createdAt: string;
}

export interface CounselorPublicDto {
  id: string;
  name: string;
  title: string;
  bio: string;
  languages: Language[];
  specialties: string[];
  officeLocation: string | null;
  isVerified: boolean;
  isAcceptingBookings: boolean;
  averageRating: number | null;
  ratingCount: number;
}

export interface AppointmentDto {
  id: string;
  studentId: string;
  counselorId: string;
  counselorName?: string;
  studentName?: string;
  startAt: string;
  endAt: string;
  status: AppointmentStatus;
  mode: AppointmentMode;
  studentNote: string | null;
  reflection: string | null;
  counselorNote: string | null;
}

export interface ResourceDto {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  type: ResourceType;
  mediaUrl: string | null;
  durationMinutes: number | null;
  tags: string[];
  recommendedForMoods: MoodType[];
  language: Language;
  bookmarked: boolean;
  progressPercent: number;
  completedAt: string | null;
}

export interface BurnoutAssessmentDto {
  score: number; // 0 to 100
  level: "low" | "moderate" | "elevated";
  factors: Array<{
    name: string;
    points: number;
    maxPoints: number;
    explanation: string;
  }>;
  suggestion: string;
}