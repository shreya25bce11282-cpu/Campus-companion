import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

// Load repo-root .env during local development (safe no-op if vars come from host)
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
dotenv.config();

const booleanFromEnv = z
  .string()
  .optional()
  .transform((val) => val === "true" || val === "1");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_NAME: z.string().min(1).default("Campus Companion"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  API_PUBLIC_URL: z.string().url().default("http://localhost:4000"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),

  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().optional(),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),

  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
  CSRF_SECRET: z.string().min(32, "CSRF_SECRET must be at least 32 characters"),

  ALLOWED_EMAIL_DOMAINS: z.string().default("example.edu"),
  COOKIE_SECURE: booleanFromEnv,
  COOKIE_DOMAIN: z.string().optional().default(""),

  LOCKOUT_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
  LOCKOUT_DURATION_MINUTES: z.coerce.number().int().min(5).max(120).default(15),

  ENCRYPTION_MASTER_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "ENCRYPTION_MASTER_KEY must be 64 hex chars (32 bytes)"),
  ENCRYPTION_KEY_VERSION: z.string().min(1).default("v1"),

  ANTHROPIC_API_KEY: z.string().optional().default(""),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-4-20250514"),

  EMAIL_FROM: z.string().default("no-reply@example.edu"),
  SMTP_HOST: z.string().optional().default(""),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: booleanFromEnv,
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),

  VAPID_PUBLIC_KEY: z.string().optional().default(""),
  VAPID_PRIVATE_KEY: z.string().optional().default(""),
  VAPID_SUBJECT: z.string().default("mailto:admin@example.edu"),

  NATIONAL_MENTAL_HEALTH_HELPLINE_NAME: z.string().default("Tele-MANAS"),
  NATIONAL_MENTAL_HEALTH_HELPLINE_NUMBER: z.string().default("14416"),
  NATIONAL_EMERGENCY_NUMBER: z.string().default("112"),

  CAMPUS_COUNSELOR_NAME: z.string().optional().default(""),
  CAMPUS_COUNSELOR_PHONE: z.string().optional().default(""),
  CAMPUS_COUNSELOR_EMAIL: z.string().optional().default(""),
  CAMPUS_COUNSELOR_LOCATION: z.string().optional().default(""),
  CAMPUS_COUNSELOR_HOURS: z.string().optional().default(""),
  CAMPUS_SECURITY_PHONE: z.string().optional().default(""),
  WARDEN_EMERGENCY_PHONE: z.string().optional().default(""),

  AUTO_HIDE_REPORT_THRESHOLD: z.coerce.number().int().min(1).max(20).default(3),
  MIN_ANALYTICS_GROUP_SIZE: z.coerce.number().int().min(10).max(100).default(10)
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

const raw = parsed.data;

// Refuse placeholder all-zero master key or insecure cookies in production
if (raw.NODE_ENV === "production") {
  if (/^0+$/.test(raw.ENCRYPTION_MASTER_KEY)) {
    console.error("Refusing to start in production with placeholder ENCRYPTION_MASTER_KEY.");
    process.exit(1);
  }
  if (!raw.COOKIE_SECURE) {
    console.error("COOKIE_SECURE must be true in production.");
    process.exit(1);
  }
  if (raw.JWT_ACCESS_SECRET === raw.JWT_REFRESH_SECRET) {
    console.error("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct values.");
    process.exit(1);
  }
}

export const allowedEmailDomains = raw.ALLOWED_EMAIL_DOMAINS.split(",")
  .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
  .filter(Boolean);

export const allowedOrigins = raw.WEB_ORIGIN.split(",")
  .map((o) => o.trim().replace(/\/$/, ""))
  .filter(Boolean);

// Returns list of campus crisis config keys that are still unset so admins see a warning
export function getMissingCampusHelplineKeys(): string[] {
  const requiredCampusKeys: Array<[string, string]> = [
    ["CAMPUS_COUNSELOR_NAME", raw.CAMPUS_COUNSELOR_NAME],
    ["CAMPUS_COUNSELOR_PHONE", raw.CAMPUS_COUNSELOR_PHONE],
    ["CAMPUS_COUNSELOR_LOCATION", raw.CAMPUS_COUNSELOR_LOCATION],
    ["CAMPUS_COUNSELOR_HOURS", raw.CAMPUS_COUNSELOR_HOURS],
    ["CAMPUS_SECURITY_PHONE", raw.CAMPUS_SECURITY_PHONE]
  ];
  return requiredCampusKeys.filter(([, value]) => !value.trim()).map(([key]) => key);
}

export const env = {
  ...raw,
  allowedEmailDomains,
  allowedOrigins,
  isProduction: raw.NODE_ENV === "production",
  isTest: raw.NODE_ENV === "test",
  cookieSecure: raw.COOKIE_SECURE || raw.NODE_ENV === "production",
  masterKeyBuffer: Buffer.from(raw.ENCRYPTION_MASTER_KEY, "hex")
} as const;