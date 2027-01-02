import Anthropic from "@anthropic-ai/sdk";
import type {
  ChatMessageDto,
  ChatSessionDto,
  CompanionTone,
  CrisisResponsePayload
} from "@campus/shared";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { encryptForUser, tryDecryptForUser } from "../lib/crypto.js";
import { detectCrisis } from "../lib/crisis-detector.js";
import { forbidden, notFound } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { sanitizePlainText } from "../lib/sanitize.js";
import {
  buildCompanionSystemPrompt,
  COMPANION_PROMPT_VERSION
} from "../prompts/companion-v1.js";
import {
  createAnonymousCrisisFlag,
  getEmergencyConfigPayload
} from "./emergency.service.js";

const anthropic = env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })
  : null;

function buildCalmCrisisMessage(categories: string[]): string {
  if (categories.includes("panic")) {
    return "It sounds like things feel really intense right now, and you are safe to pause here. Try taking one slow breath in through your nose and a longer breath out. You do not have to ride this out alone. Real support is available right now below.";
  }
  return "I am really glad you spoke up. You do not have to carry this alone, and I want you to have real human support right now. Because I am an automated companion, I cannot provide crisis care. Please reach out to someone below or call 14416 (Tele-MANAS) or 112 right away.";
}

function buildOfflineFallbackReply(tone: CompanionTone): string {
  const base =
    "Thank you for sharing that here. I am currently running in local demo mode (no Anthropic API key is configured on this server), so I cannot generate a live tailored reply right now.";
  if (tone === "brief") {
    return `${base} Try a 1-minute breathing pause or reach out to a trusted friend or counselor.`;
  }
  return `${base} Even in demo mode, your message was saved safely and privately with encryption. You might try the 4-7-8 breathing orb, jot a few lines in your journal, or book a check-in with a real counselor anytime.`;
}

export async function listChatSessions(userId: string): Promise<ChatSessionDto[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const sessions = await prisma.chatSession.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 30
  });

  return sessions.map((s) => ({
    id: s.id,
    title: tryDecryptForUser(user.wrappedDataKey, s.titleEnc),
    tone: s.tone,
    promptVersion: s.promptVersion,
    handedOffToCounselor: s.handedOffToCounselor,
    updatedAt: s.updatedAt.toISOString()
  }));
}

export async function createChatSession(
  userId: string,
  tone: CompanionTone,
  title?: string
): Promise<ChatSessionDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const cleanTitle = title ? sanitizePlainText(title) : "Check-in chat";
  const created = await prisma.chatSession.create({
    data: {
      userId,
      tone,
      promptVersion: COMPANION_PROMPT_VERSION,
      titleEnc: encryptForUser(user.wrappedDataKey, cleanTitle)
    }
  });

  return {
    id: created.id,
    title: cleanTitle,
    tone: created.tone,
    promptVersion: created.promptVersion,
    handedOffToCounselor: created.handedOffToCounselor,
    updatedAt: created.updatedAt.toISOString()
  };
}

export async function getChatMessages(
  userId: string,
  sessionId: string
): Promise<ChatMessageDto[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { wrappedDataKey: true }
  });
  if (!user) throw notFound("Account not found.");

  const session = await prisma.chatSession.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true }
  });
  if (!session) throw notFound("Chat session not found.");
  if (session.userId !== userId) {
    throw forbidden("You can only view your own chat history.", "OWNERSHIP_DENIED");
  }

  const rows = await prisma.chatMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: "asc" }
  });

  return rows.map((m) => ({
    id: m.id,
    sessionId: m.sessionId,
    role: m.role,
    content: tryDecryptForUser(user.wrappedDataKey, m.contentEnc) ?? "",
    crisisTriggered: m.crisisTriggered,
    crisisCategories: m.crisisCategories,
    createdAt: m.createdAt.toISOString()
  }));
}

export async function deleteChatSession(userId: string, sessionId: string): Promise<void> {
  const session = await prisma.chatSession.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true }
  });
  if (!session) throw notFound("Chat session not found.");
  if (session.userId !== userId) {
    throw forbidden("You can only delete your own chats.", "OWNERSHIP_DENIED");
  }
  await prisma.chatSession.delete({ where: { id: sessionId } });
}

export async function markSessionHandedOff(userId: string, sessionId: string) {
  const session = await prisma.chatSession.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true }
  });
  if (!session) throw notFound("Chat session not found.");
  if (session.userId !== userId) {
    throw forbidden("You can only update your own chats.", "OWNERSHIP_DENIED");
  }
  await prisma.chatSession.update({
    where: { id: sessionId },
    data: { handedOffToCounselor: true }
  });
  return { ok: true };
}

export interface StreamCompanionParams {
  userId: string;
  sessionId?: string;
  tone: CompanionTone;
  message: string;
  onToken: (delta: string) => void;
}

export type CompanionTurnResult =
  | { type: "crisis"; sessionId: string; payload: CrisisResponsePayload }
  | { type: "reply"; sessionId: string; assistantMessage: ChatMessageDto };

export async function handleCompanionMessage(
  params: StreamCompanionParams
): Promise<CompanionTurnResult> {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      id: true,
      wrappedDataKey: true,
      crisisFlagOptIn: true,
      trustedContactOptIn: true,
      trustedContactEmail: true,
      trustedContactPhone: true
    }
  });
  if (!user) throw notFound("Account not found.");

  const cleanText = sanitizePlainText(params.message);

  let sessionId = params.sessionId;
  if (sessionId) {
    const existing = await prisma.chatSession.findUnique({
      where: { id: sessionId },
      select: { id: true, userId: true }
    });
    if (!existing) throw notFound("Chat session not found.");
    if (existing.userId !== user.id) {
      throw forbidden("You cannot post to another student's chat.", "OWNERSHIP_DENIED");
    }
  } else {
    const created = await prisma.chatSession.create({
      data: {
        userId: user.id,
        tone: params.tone,
        promptVersion: COMPANION_PROMPT_VERSION,
        titleEnc: encryptForUser(user.wrappedDataKey, cleanText.slice(0, 60) || "Check-in chat")
      }
    });
    sessionId = created.id;
  }

  // SAFETY GATE: always run the deterministic crisis detector BEFORE calling Claude
  const crisis = detectCrisis(cleanText);

  await prisma.chatMessage.create({
    data: {
      sessionId,
      userId: user.id,
      role: "user",
      contentEnc: encryptForUser(user.wrappedDataKey, cleanText),
      crisisTriggered: crisis.triggered,
      crisisCategories: crisis.categories
    }
  });

  if (crisis.triggered) {
    let anonymousFlagSent = false;
    if (user.crisisFlagOptIn) {
      await createAnonymousCrisisFlag({
        categories: crisis.categories,
        source: "chat"
      });
      anonymousFlagSent = true;
    }

    const crisisMessage = buildCalmCrisisMessage(crisis.categories);
    await prisma.chatMessage.create({
      data: {
        sessionId,
        userId: user.id,
        role: "assistant",
        contentEnc: encryptForUser(user.wrappedDataKey, crisisMessage),
        crisisTriggered: true,
        crisisCategories: crisis.categories
      }
    });

    await prisma.chatSession.update({
      where: { id: sessionId },
      data: { tone: params.tone, updatedAt: new Date() }
    });

    const emergencyConfig = getEmergencyConfigPayload();
    const canNotifyTrustedContact = Boolean(
      user.trustedContactOptIn && (user.trustedContactEmail || user.trustedContactPhone)
    );

    return {
      type: "crisis",
      sessionId,
      payload: {
        crisis: true,
        categories: crisis.categories,
        message: crisisMessage,
        helplines: emergencyConfig.helplines,
        canNotifyTrustedContact,
        anonymousFlagSent
      }
    };
  }

  // Load recent conversation context (decrypted strictly for this user)
  const historyRows = await prisma.chatMessage.findMany({
    where: { sessionId, role: { in: ["user", "assistant"] } },
    orderBy: { createdAt: "desc" },
    take: 12
  });
  const history = historyRows
    .reverse()
    .map((row) => ({
      role: row.role as "user" | "assistant",
      content: tryDecryptForUser(user.wrappedDataKey, row.contentEnc) ?? ""
    }))
    .filter((m) => m.content.trim().length > 0);

  let fullReply = "";

  if (!anthropic) {
    fullReply = buildOfflineFallbackReply(params.tone);
    params.onToken(fullReply);
  } else {
    try {
      const stream = anthropic.messages.stream({
        model: env.ANTHROPIC_MODEL,
        max_tokens: 450,
        system: buildCompanionSystemPrompt(params.tone),
        messages: history
      });

      stream.on("text", (textDelta) => {
        fullReply += textDelta;
        params.onToken(textDelta);
      });

      await stream.finalMessage();
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "Anthropic streaming failed; returning calm fallback message"
      );
      fullReply =
        "I had a small hiccup reaching the response service right now. You can try again in a moment, take a grounding breath, or talk to a real counselor from the Counseling Hub.";
      params.onToken(fullReply);
    }
  }

  const savedReply = await prisma.chatMessage.create({
    data: {
      sessionId,
      userId: user.id,
      role: "assistant",
      contentEnc: encryptForUser(user.wrappedDataKey, fullReply),
      crisisTriggered: false,
      crisisCategories: []
    }
  });

  await prisma.chatSession.update({
    where: { id: sessionId },
    data: { tone: params.tone, updatedAt: new Date() }
  });

  return {
    type: "reply",
    sessionId,
    assistantMessage: {
      id: savedReply.id,
      sessionId,
      role: "assistant",
      content: fullReply,
      crisisTriggered: false,
      crisisCategories: [],
      createdAt: savedReply.createdAt.toISOString()
    }
  };
}