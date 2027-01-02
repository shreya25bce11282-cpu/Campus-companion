import type {
  CreateJournalEntryInput,
  JournalEntryDto,
  JournalSearchInput,
  UpdateJournalEntryInput
} from "@campus/shared";
import { prisma } from "../config/prisma.js";
import { encryptForUser, tryDecryptForUser } from "../lib/crypto.js";
import { forbidden, notFound } from "../lib/errors.js";
import { sanitizePlainText } from "../lib/sanitize.js";
import { awardXpAndBadge } from "./user.service.js";

function mapEntry(
  wrappedDek: string,
  row: {
    id: string;
    type: JournalEntryDto["type"];
    titleEnc: string | null;
    contentEnc: string;
    mood: JournalEntryDto["mood"];
    tags: string[];
    createdAt: Date;
    updatedAt: Date;
  }
): JournalEntryDto {
  return {
    id: row.id,
    type: row.type,
    title: tryDecryptForUser(wrappedDek, row.titleEnc),
    content: tryDecryptForUser(wrappedDek, row.contentEnc) ?? "",
    mood: row.mood,
    tags: row.tags,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export async function createJournalEntry(
  userId: string,
  input: CreateJournalEntryInput
): Promise<JournalEntryDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const cleanTitle = input.title ? sanitizePlainText(input.title) : null;
  const cleanContent = sanitizePlainText(input.content);

  const entry = await prisma.journalEntry.create({
    data: {
      userId,
      type: input.type,
      titleEnc: cleanTitle ? encryptForUser(user.wrappedDataKey, cleanTitle) : null,
      contentEnc: encryptForUser(user.wrappedDataKey, cleanContent),
      mood: input.mood ?? null,
      tags: input.tags.map((t) => sanitizePlainText(t).toLowerCase()).filter(Boolean)
    }
  });

  await awardXpAndBadge(userId, 15, "first_journal");
  return mapEntry(user.wrappedDataKey, entry);
}

export async function listJournalEntries(
  userId: string,
  query: JournalSearchInput
): Promise<JournalEntryDto[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const rows = await prisma.journalEntry.findMany({
    where: {
      userId,
      ...(query.type ? { type: query.type } : {})
    },
    orderBy: { createdAt: "desc" },
    take: query.q ? 200 : query.limit
  });

  const mapped = rows.map((row) => mapEntry(user.wrappedDataKey, row));
  if (!query.q) return mapped;

  // Search happens after decrypting ONLY this user's entries in memory, so plaintext
  // search indexes never leak into PostgreSQL.
  const needle = query.q.toLowerCase();
  return mapped
    .filter(
      (entry) =>
        (entry.title ?? "").toLowerCase().includes(needle) ||
        entry.content.toLowerCase().includes(needle) ||
        entry.tags.some((t) => t.toLowerCase().includes(needle))
    )
    .slice(0, query.limit);
}

export async function getJournalEntry(
  userId: string,
  entryId: string
): Promise<JournalEntryDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const row = await prisma.journalEntry.findUnique({ where: { id: entryId } });
  if (!row) throw notFound("Journal entry not found.");
  if (row.userId !== userId) {
    throw forbidden("You can only view your own journal entries.", "OWNERSHIP_DENIED");
  }

  return mapEntry(user.wrappedDataKey, row);
}

export async function updateJournalEntry(
  userId: string,
  entryId: string,
  input: UpdateJournalEntryInput
): Promise<JournalEntryDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const existing = await prisma.journalEntry.findUnique({ where: { id: entryId } });
  if (!existing) throw notFound("Journal entry not found.");
  if (existing.userId !== userId) {
    throw forbidden("You can only edit your own journal entries.", "OWNERSHIP_DENIED");
  }

  const updated = await prisma.journalEntry.update({
    where: { id: entryId },
    data: {
      ...(input.title !== undefined
        ? {
            titleEnc:
              input.title === null
                ? null
                : encryptForUser(user.wrappedDataKey, sanitizePlainText(input.title))
          }
        : {}),
      ...(input.content !== undefined
        ? { contentEnc: encryptForUser(user.wrappedDataKey, sanitizePlainText(input.content)) }
        : {}),
      ...(input.mood !== undefined ? { mood: input.mood } : {}),
      ...(input.tags !== undefined
        ? { tags: input.tags.map((t) => sanitizePlainText(t).toLowerCase()).filter(Boolean) }
        : {})
    }
  });

  return mapEntry(user.wrappedDataKey, updated);
}

export async function deleteJournalEntry(userId: string, entryId: string): Promise<void> {
  const existing = await prisma.journalEntry.findUnique({
    where: { id: entryId },
    select: { id: true, userId: true }
  });
  if (!existing) throw notFound("Journal entry not found.");
  if (existing.userId !== userId) {
    throw forbidden("You can only delete your own journal entries.", "OWNERSHIP_DENIED");
  }
  await prisma.journalEntry.delete({ where: { id: entryId } });
}