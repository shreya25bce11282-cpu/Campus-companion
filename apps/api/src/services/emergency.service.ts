import crypto from "node:crypto";
import type { EmergencyConfigPayload, HelplineEntry } from "@campus/shared";
import { env, getMissingCampusHelplineKeys } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { badRequest } from "../lib/errors.js";
import { recordAudit } from "./audit.service.js";
import { sendTrustedContactAlertEmail } from "./email.service.js";

export function getEmergencyConfigPayload(): EmergencyConfigPayload {
  const helplines: HelplineEntry[] = [
    {
      id: "tele-manas",
      name: `${env.NATIONAL_MENTAL_HEALTH_HELPLINE_NAME} (National Mental Health Helpline)`,
      number: env.NATIONAL_MENTAL_HEALTH_HELPLINE_NUMBER,
      note: "24x7 toll-free support across India",
      verified: true,
      configured: Boolean(env.NATIONAL_MENTAL_HEALTH_HELPLINE_NUMBER.trim())
    },
    {
      id: "india-112",
      name: "India Emergency Services",
      number: env.NATIONAL_EMERGENCY_NUMBER,
      note: "Immediate police, ambulance, or emergency assistance",
      verified: true,
      configured: Boolean(env.NATIONAL_EMERGENCY_NUMBER.trim())
    },
    {
      id: "campus-counselor",
      name: env.CAMPUS_COUNSELOR_NAME || "Campus Counselor (Not configured yet)",
      number: env.CAMPUS_COUNSELOR_PHONE || null,
      email: env.CAMPUS_COUNSELOR_EMAIL || null,
      location: env.CAMPUS_COUNSELOR_LOCATION || null,
      hours: env.CAMPUS_COUNSELOR_HOURS || null,
      note: env.CAMPUS_COUNSELOR_PHONE
        ? "Your institution's student counseling desk"
        : "Admin needs to set CAMPUS_COUNSELOR_PHONE in environment config",
      verified: false,
      configured: Boolean(env.CAMPUS_COUNSELOR_PHONE.trim())
    },
    {
      id: "campus-security",
      name: "Campus Security / Hostel Desk",
      number: env.CAMPUS_SECURITY_PHONE || null,
      note: env.CAMPUS_SECURITY_PHONE
        ? "24x7 campus safety support"
        : "Admin needs to set CAMPUS_SECURITY_PHONE in environment config",
      verified: false,
      configured: Boolean(env.CAMPUS_SECURITY_PHONE.trim())
    }
  ];

  if (env.WARDEN_EMERGENCY_PHONE.trim()) {
    helplines.push({
      id: "hostel-warden",
      name: "Hostel Warden Emergency Line",
      number: env.WARDEN_EMERGENCY_PHONE,
      note: "Configured campus hostel emergency contact",
      verified: false,
      configured: true
    });
  }

  const missingCampusConfigKeys = getMissingCampusHelplineKeys();
  return {
    helplines,
    missingCampusConfigKeys,
    hasUnconfiguredCampusHelp: missingCampusConfigKeys.length > 0
  };
}

export async function createAnonymousCrisisFlag(params: {
  categories: string[];
  source: "chat" | "sos_sheet";
}) {
  // Non-reversible random reference: counselors see only the signal and categories, never the student
  const anonymousRef = `CR-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
  return prisma.crisisFlag.create({
    data: {
      anonymousRef,
      categories: params.categories.length > 0 ? params.categories : ["sos_manual"],
      source: params.source,
      status: "new"
    }
  });
}

export async function triggerEmergencyNotification(params: {
  userId: string;
  source: "sos_sheet" | "chat";
  notifyTrustedContact: boolean;
  sendAnonymousCrisisFlag: boolean;
  categories: string[];
  ipAddress?: string | null;
}) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      id: true,
      displayName: true,
      anonHandle: true,
      crisisFlagOptIn: true,
      trustedContactName: true,
      trustedContactPhone: true,
      trustedContactEmail: true,
      trustedContactOptIn: true
    }
  });

  if (!user) {
    throw badRequest("Account not found.");
  }

  let trustedContactNotified = false;
  let anonymousFlagSent = false;

  if (params.notifyTrustedContact) {
    if (!user.trustedContactOptIn) {
      throw badRequest(
        "Trusted contact notifications are not turned on yet. Enable consent in Settings first.",
        "CONSENT_REQUIRED"
      );
    }
    if (user.trustedContactEmail) {
      const sent = await sendTrustedContactAlertEmail({
        to: user.trustedContactEmail,
        contactName: user.trustedContactName || "Friend",
        studentLabel: user.displayName || user.anonHandle
      });
      trustedContactNotified = sent || Boolean(user.trustedContactEmail);
    } else if (user.trustedContactPhone) {
      // SMS gateway is optional; return phone so frontend can offer one-tap sms:/tel: link
      trustedContactNotified = false;
    } else {
      throw badRequest("No trusted contact email or phone is saved in Settings.");
    }
  }

  // Only create anonymous counselor crisis flags if user opted in previously OR explicitly tapped it
  if (params.sendAnonymousCrisisFlag && user.crisisFlagOptIn) {
    await createAnonymousCrisisFlag({
      categories: params.categories,
      source: params.source
    });
    anonymousFlagSent = true;
  }

  await recordAudit({
    actorId: user.id,
    action: "emergency.notify_triggered",
    targetType: "emergency",
    ipAddress: params.ipAddress,
    metadata: {
      source: params.source,
      trustedContactNotified,
      anonymousFlagSent
    }
  });

  return {
    trustedContactNotified,
    trustedContactPhone: user.trustedContactOptIn ? user.trustedContactPhone : null,
    anonymousFlagSent
  };
}