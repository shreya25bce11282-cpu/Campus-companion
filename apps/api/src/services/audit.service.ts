import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { logger } from "../lib/logger.js";

export interface AuditEventInput {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}

const FORBIDDEN_KEYS = new Set([
  "password",
  "newPassword",
  "passwordHash",
  "token",
  "accessToken",
  "refreshToken",
  "secret",
  "totpSecret",
  "wrappedDataKey",
  "content",
  "note",
  "message",
  "reflection"
]);

function scrubMetadata(
  input?: Record<string, unknown>
): Prisma.InputJsonValue | undefined {
  if (!input) return undefined;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    cleaned[key] = value;
  }
  return cleaned as Prisma.InputJsonValue;
}

export async function recordAudit(event: AuditEventInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: event.actorId ?? null,
        actorRole: event.actorRole ?? null,
        action: event.action,
        targetType: event.targetType ?? null,
        targetId: event.targetId ?? null,
        ipAddress: event.ipAddress ?? null,
        metadata: scrubMetadata(event.metadata)
      }
    });
  } catch (err) {
    // Audit write hiccups should be logged without breaking a student's critical flow
    logger.warn(
      { action: event.action, err: err instanceof Error ? err.message : String(err) },
      "Failed to write audit log entry"
    );
  }
}